#!/usr/bin/env node
/**
 * GOV-04 — Prisma schema quality gate.
 *
 * Checks the schema against docs/engineering/prisma-standard.md:
 *   - every model has an id
 *   - money is never Float or an unconstrained String
 *   - tenant keys are present and indexed
 *   - foreign-key scalars have supporting indexes
 *   - naming conventions
 *
 * Existing violations are baselined (with owner/target) so the gate only fails
 * on new violations. `--check` is the CI mode; `--update-baseline` re-seeds.
 */
import path from "node:path";

import {
  formatTable,
  parseArgs,
  readJson,
  readText,
  resolveRoot,
  writeJson,
} from "./lib/governance.mjs";

const flags = parseArgs();
const root = resolveRoot(flags);
const schemaPath = path.join(root, "prisma/schema.prisma");
const baselinePath = path.join(root, "docs/engineering/prisma-lint-baseline.json");
const outputPath = path.join(root, "qa-report/governance/prisma-lint.json");

const TENANT_KEYS = ["organizationId", "engagementId", "tenantId", "workspaceId", "bookId"];
const MONEY_NAME =
  /(amount|price|total|balance|cost|salary|wage|tax|gst|fee|paid|revenue|mrr|arr|collection|invoicevalue|valuetion)/i;
// `price` alone is often a mode tag ("free" | "paid"); only unambiguous money
// names are held to the no-String rule.
const MONEY_STRING_NAME = /(amount|balance|total|cost|fee|salary|wage|revenue|mrr|arr)/i;
const schema = readText(schemaPath);

const modelRe = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
const models = [];
let match;
while ((match = modelRe.exec(schema)) !== null) {
  const name = match[1];
  const body = match[2];
  const fields = [];
  const indexes = [];
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("@@")) {
      indexes.push(line);
      continue;
    }
    const fieldMatch = /^(\w+)\s+([\w[\]]+)(\??)\s*(.*)$/.exec(line);
    if (!fieldMatch) continue;
    fields.push({
      name: fieldMatch[1],
      type: fieldMatch[2],
      optional: fieldMatch[3] === "?",
      attrs: fieldMatch[4] ?? "",
    });
  }
  models.push({ name, fields, indexes });
}

const violations = [];
function report(rule, severity, model, field, detail, owner = "data-platform", target = "2027-03-31") {
  violations.push({
    id: `${rule}:${model}:${field ?? "-"}`,
    rule,
    severity,
    model,
    field: field ?? null,
    detail,
    owner,
    target,
  });
}

for (const model of models) {
  const fieldNames = new Set(model.fields.map((field) => field.name));
  if (!model.fields.some((field) => field.attrs.includes("@id")) && !model.indexes.some((index) => index.startsWith("@@id"))) {
    report("missing-id", "high", model.name, null, "Model has no @id or @@id");
  }

  for (const field of model.fields) {
    if (field.type === "Float" && MONEY_NAME.test(field.name)) {
      report("money-float", "critical", model.name, field.name, "Money stored as Float; use Int minor units or Decimal");
    }
    if (MONEY_STRING_NAME.test(field.name) && field.type === "String" && !/currency|code|id$/i.test(field.name)) {
      report("money-string", "medium", model.name, field.name, "Money stored as an unconstrained String");
    }
    if (!/^(id|[a-z][A-Za-z0-9]*|[A-Z][A-Za-z0-9]*)$/.test(field.name)) {
      report("field-naming", "low", model.name, field.name, "Field is not camelCase");
    }
  }

  if (!/^[A-Z][A-Za-z0-9]*$/.test(model.name)) {
    report("model-naming", "low", model.name, null, "Model is not PascalCase");
  }

  const indexText = model.indexes.join("\n");
  for (const key of TENANT_KEYS) {
    const field = model.fields.find((candidate) => candidate.name === key);
    if (!field) continue;
    const indexed =
      field.attrs.includes("@unique") ||
      field.attrs.includes("@id") ||
      new RegExp(`@@(index|unique)\\(\\[[^\\]]*\\b${key}\\b`).test(indexText);
    if (!indexed) {
      report("tenant-key-unindexed", "high", model.name, key, `Tenant key ${key} has no index/unique`);
    }
    if (field.optional) {
      report("tenant-key-nullable", "medium", model.name, key, `Tenant key ${key} is optional`);
    }
  }

  for (const field of model.fields) {
    if (!field.name.endsWith("Id") || field.name === "id") continue;
    const indexed =
      field.attrs.includes("@unique") ||
      field.attrs.includes("@id") ||
      new RegExp(`@@(index|unique)\\(\\[[^\\]]*\\b${field.name}\\b`).test(indexText);
    if (!indexed) {
      report("fk-unindexed", "medium", model.name, field.name, `Foreign key ${field.name} has no supporting index`);
    }
  }
}

const byRule = {};
for (const violation of violations) byRule[violation.rule] = (byRule[violation.rule] ?? 0) + 1;

const current = {
  schemaVersion: 1,
  models: models.length,
  violationCount: violations.length,
  byRule,
  violations: violations.sort((a, b) => a.id.localeCompare(b.id)),
};
writeJson(outputPath, current);

if (flags["update-baseline"]) {
  writeJson(baselinePath, {
    schemaVersion: 1,
    note: "Ratchet baseline. Fix entries and remove them; new violations fail CI.",
    models: models.length,
    violationCount: violations.length,
    byRule,
    ids: violations.map((violation) => violation.id).sort(),
  });
  console.log(`Baseline written to ${path.relative(root, baselinePath)}`);
}

const baseline = readJson(baselinePath, { ids: null });
const known = new Set(baseline.ids ?? violations.map((violation) => violation.id));
const added = violations.filter((violation) => !known.has(violation.id));
const criticalUnowned = violations.filter(
  (violation) => violation.severity === "critical" && (!violation.owner || !violation.target),
);

console.log(
  formatTable(
    Object.entries(byRule).sort(([a], [b]) => a.localeCompare(b)),
    ["Rule", "Count"],
  ),
);
console.log(`\nModels ${models.length} · violations ${violations.length}`);
if (added.length > 0) {
  console.log(`New violations (${added.length}):`);
  for (const violation of added.slice(0, 15)) {
    console.log(`  ${violation.severity} ${violation.id} — ${violation.detail}`);
  }
}

const problems = [];
if (added.length > 0) problems.push(`${added.length} new schema violation(s)`);
if (criticalUnowned.length > 0) problems.push(`${criticalUnowned.length} critical violation(s) without owner/target`);
console.log(problems.length === 0 ? "PASS — schema within baseline" : `FAIL — ${problems.join("; ")}`);
process.exit(problems.length === 0 ? 0 : 1);
