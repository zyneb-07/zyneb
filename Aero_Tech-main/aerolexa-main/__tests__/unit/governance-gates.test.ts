/**
 * GOV-02/GOV-03/GOV-07/GOV-10 — the gates must fail on seeded regressions.
 *
 * Each test builds a throwaway tree (the scripts accept `--root`), seeds one
 * violation, and asserts the process exit code. This proves the ratchets are
 * real gates rather than reports that always pass.
 */
import { describe, expect, it } from "@jest/globals";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO_ROOT = path.resolve(__dirname, "../..");

function fixtureTree(): string {
  return mkdtempSync(path.join(os.tmpdir(), "ledgerly-gov-"));
}

function write(root: string, file: string, content: string) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function run(script: string, root: string, extra: string[] = []) {
  return spawnSync(process.execPath, [path.join(REPO_ROOT, "scripts", script), "--root", root, ...extra], {
    encoding: "utf8",
  });
}

describe("governance gates reject seeded regressions", () => {
  it("fails when a new `any` appears in a high-risk directory", () => {
    const root = fixtureTree();
    try {
      write(root, "lib/server/risky.ts", "export const value: any = 1;\n");
      write(
        root,
        "docs/engineering/type-escape-baseline.json",
        JSON.stringify({ totals: { any: 0, tsIgnore: 0, tsExpectError: 0, asUnknownAs: 0, nonNullAssertion: 0 }, highRiskTotals: { "lib/server": 0 } }),
      );
      const result = run("type-escape-audit.mjs", root);
      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/unsafe escapes grew/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails on a seeded forbidden engine → server import", () => {
    const root = fixtureTree();
    try {
      write(root, "lib/engine/pure.ts", 'import { helper } from "@/lib/server/helper";\nexport const x = helper;\n');
      write(root, "lib/server/helper.ts", "export const helper = 1;\n");
      write(root, "docs/engineering/boundary-baseline.json", JSON.stringify({ exceptions: [] }));
      const result = run("boundary-check.mjs", root);
      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/new boundary violation/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails when compliance-path debt grows", () => {
    const root = fixtureTree();
    try {
      write(root, "lib/server/gst-filing-service.ts", "// TODO: GST filing compliance gap\nexport const x = 1;\n");
      write(
        root,
        "docs/engineering/technical-debt-baseline.json",
        JSON.stringify({ byCategory: { compliance: 0, security: 0 }, bySeverity: { critical: 0 } }),
      );
      const result = run("debt-counter.mjs", root);
      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/compliance markers grew/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("generates a byte-identical architecture graph on repeat runs", () => {
    const root = fixtureTree();
    try {
      for (const dir of ["app", "lib", "components", "prisma", "scripts", ".github/workflows"]) {
        mkdirSync(path.join(root, dir), { recursive: true });
      }
      write(root, "lib/a.ts", 'import { b } from "./b";\nexport const a = b;\n');
      write(root, "lib/b.ts", "export const b = 1;\n");
      write(root, "docs/architecture/ownership.json", JSON.stringify([{ pattern: "lib/**", owner: "engine-platform", context: "engine" }]));
      expect(run("architecture-map.mjs", root).status).toBe(0);
      const first = readFileSync(path.join(root, "docs/architecture/import-graph.json"), "utf8");
      expect(run("architecture-map.mjs", root).status).toBe(0);
      const second = readFileSync(path.join(root, "docs/architecture/import-graph.json"), "utf8");
      expect(second).toBe(first);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
