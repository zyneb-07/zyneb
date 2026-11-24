#!/usr/bin/env node
/**
 * GOV-05 — behavioural parity between SQLite and PostgreSQL.
 *
 * Runs the same scenarios against an in-memory SQLite database and a real
 * PostgreSQL database, asserting both the documented dialect difference and the
 * portable workaround used by the application.
 *
 * Usage:
 *   DATABASE_URL=postgres://... node scripts/dialect-parity.mjs
 */
import Database from "better-sqlite3";
import pg from "pg";

const PG_URL =
  process.env.DATABASE_URL ??
  process.env.TEST_DATABASE_URL ??
  "postgres://test:test@127.0.0.1:55432/test?sslmode=disable";

const results = [];
function record(dialect, behaviour, passed, detail) {
  results.push({ dialect, behaviour, passed, detail });
}

function assert(dialect, behaviour, condition, detail) {
  record(dialect, behaviour, Boolean(condition), detail);
}

/** Minimal adapter so each behaviour is written once. */
function sqliteAdapter() {
  const db = new Database(":memory:");
  // The scenarios are written once with PostgreSQL's $n placeholders;
  // better-sqlite3 wants positional `?`.
  const q = (sql) => sql.replace(/\$\d+/g, "?");
  return {
    dialect: "sqlite",
    exec: (sql) => db.exec(q(sql)),
    all: (sql, params = []) => db.prepare(q(sql)).all(...params),
    run: (sql, params = []) => db.prepare(q(sql)).run(...params),
    close: () => db.close(),
  };
}

async function postgresAdapter() {
  const client = new pg.Client({ connectionString: PG_URL, connectionTimeoutMillis: 5000 });
  await client.connect();
  return {
    dialect: "postgres",
    exec: (sql) => client.query(sql),
    all: async (sql, params = []) => (await client.query(sql, params)).rows,
    run: async (sql, params = []) => (await client.query(sql, params)).rows,
    close: () => client.end(),
  };
}

const schema = (dialect) =>
  dialect === "sqlite"
    ? `CREATE TABLE parity_cases (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         name TEXT NOT NULL,
         amount_minor INTEGER,
         meta TEXT,
         state INTEGER NOT NULL DEFAULT 1
       );
       CREATE UNIQUE INDEX parity_cases_name ON parity_cases(name);`
    : `DROP TABLE IF EXISTS parity_cases;
       CREATE TABLE parity_cases (
         id SERIAL PRIMARY KEY,
         name TEXT NOT NULL,
         amount_minor INTEGER,
         meta JSONB,
         state BOOLEAN NOT NULL DEFAULT true
       );
       CREATE UNIQUE INDEX parity_cases_name ON parity_cases(name);`;

async function run(adapter) {
  const d = adapter.dialect;
  await adapter.exec(schema(d));

  // 1. Case-insensitive search: the portable form.
  await adapter.run(`INSERT INTO parity_cases (name, amount_minor, meta) VALUES ($1, $2, $3)`, [
    "Acme Traders",
    12345,
    JSON.stringify({ gstin: "27ABCDE1234F1Z5", tags: ["priority"] }),
  ]);
  await adapter.run(`INSERT INTO parity_cases (name, amount_minor, meta) VALUES ($1, $2, $3)`, [
    "Beta Works",
    null,
    JSON.stringify({ gstin: "29ABCDE1234F1Z1" }),
  ]);

  const lowerMatch = await adapter.all(
    `SELECT name FROM parity_cases WHERE LOWER(name) = LOWER($1)`,
    ["ACME TRADERS"],
  );
  assert(d, "case-insensitive search via LOWER()", lowerMatch.length === 1, "portable predicate");

  // 2. Bare LIKE: SQLite is ASCII case-insensitive, PostgreSQL is not.
  const likeMatch = await adapter.all(`SELECT name FROM parity_cases WHERE name LIKE $1`, ["%acme%"]);
  const expectedLike = d === "sqlite" ? 1 : 0;
  assert(
    d,
    "bare LIKE case sensitivity documented",
    likeMatch.length === expectedLike,
    `LIKE '%acme%' returned ${likeMatch.length}; documented ${expectedLike}`,
  );

  // 3. JSON extraction: dialect-specific syntax behind one shape.
  const jsonExpr = d === "sqlite" ? `json_extract(meta, '$.gstin')` : `meta->>'gstin'`;
  const jsonRows = await adapter.all(
    `SELECT ${jsonExpr} AS gstin FROM parity_cases WHERE name = $1`,
    ["Acme Traders"],
  );
  assert(d, "JSON field extraction", jsonRows[0]?.gstin === "27ABCDE1234F1Z5", `value=${jsonRows[0]?.gstin}`);

  // 4. Explicit NULL ordering: CASE expression, not NULLS LAST.
  const ordered = await adapter.all(
    `SELECT name FROM parity_cases ORDER BY CASE WHEN amount_minor IS NULL THEN 1 ELSE 0 END, amount_minor`,
  );
  assert(
    d,
    "nulls-last ordering via CASE",
    ordered.map((row) => row.name).join(",") === "Acme Traders,Beta Works",
    ordered.map((row) => row.name).join(","),
  );

  // 5. Transaction rollback.
  await adapter.exec("BEGIN");
  await adapter.run(`INSERT INTO parity_cases (name) VALUES ($1)`, ["Rolled Back"]);
  await adapter.exec("ROLLBACK");
  const rolledBack = await adapter.all(`SELECT COUNT(*) AS count FROM parity_cases`);
  assert(d, "transaction rollback", Number(rolledBack[0].count) === 2, `rows=${rolledBack[0].count}`);

  // 6. Unique constraint.
  let uniqueFailed = false;
  try {
    await adapter.run(`INSERT INTO parity_cases (name) VALUES ($1)`, ["Acme Traders"]);
  } catch {
    uniqueFailed = true;
  }
  assert(d, "unique constraint enforced", uniqueFailed, "duplicate insert rejected");

  // 7. Money as integer minor units (portable) and decimal rendering.
  const money = await adapter.all(`SELECT amount_minor FROM parity_cases WHERE name = $1`, ["Acme Traders"]);
  const minor = Number(money[0].amount_minor);
  assert(d, "money as integer minor units", minor === 12345 && (minor / 100).toFixed(2) === "123.45", `minor=${minor}`);

  // 8. Boolean normalisation: SQLite stores 0/1, PostgreSQL returns true.
  const state = await adapter.all(`SELECT state FROM parity_cases WHERE name = $1`, ["Acme Traders"]);
  const normalised = state[0].state === true || state[0].state === 1 || state[0].state === "1";
  assert(d, "boolean normalisation at the boundary", normalised, `raw=${String(state[0].state)}`);
}

const adapters = [sqliteAdapter()];
try {
  adapters.push(await postgresAdapter());
} catch (error) {
  console.error(`PostgreSQL unavailable at ${PG_URL.replace(/:[^:@/]+@/, ":***@")}: ${error.message}`);
  console.error("Start the scratch database or set DATABASE_URL, then re-run.");
  process.exit(1);
}

for (const adapter of adapters) {
  try {
    await run(adapter);
  } finally {
    await adapter.close();
  }
}

const behaviours = [...new Set(results.map((result) => result.behaviour))];
const dialects = [...new Set(results.map((result) => result.dialect))];
console.log(`\nDialect parity — ${behaviours.length} behaviours × ${dialects.length} providers`);
for (const behaviour of behaviours) {
  const row = dialects.map((dialect) => {
    const result = results.find((item) => item.behaviour === behaviour && item.dialect === dialect);
    return result?.passed ? "PASS" : "FAIL";
  });
  console.log(`  ${behaviour.padEnd(48)} ${row.join("  ")}`);
}
const failures = results.filter((result) => !result.passed);
for (const failure of failures) {
  console.log(`  FAIL [${failure.dialect}] ${failure.behaviour}: ${failure.detail}`);
}
console.log(failures.length === 0 ? "PASS — behavioural parity verified" : `FAIL — ${failures.length} parity check(s)`);
process.exit(failures.length === 0 ? 0 : 1);
