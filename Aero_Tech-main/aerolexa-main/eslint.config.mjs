import importPlugin from "eslint-plugin-import";
import prettierConfig from "eslint-config-prettier";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import tsPlugin from "@typescript-eslint/eslint-plugin";

// ESLint flat config (ESLint 9 + eslint-config-next 16).
//
// This file replaces `.eslintrc.json`. eslint-config-next v16 only publishes
// flat configs: `next/core-web-vitals` is an array of config objects whose
// `plugins` hold live plugin objects. The legacy eslintrc loader treats a
// shareable config as plain JSON data, so `extends: ["next/core-web-vitals"]`
// made `@eslint/eslintrc` throw
// `TypeError: Converting circular structure to JSON` while validating the
// resolved config, and `eslint .` never reached a single file. ESLint 9 also
// ignores `.eslintrc.*` by default, so the lint stage could not start at all.
// The rule set below is the previous config, migrated one-for-one.

export default [
  {
    name: "ledgerly/ignores",
    ignores: [
      ".next/**",
      ".venv/**", // local Python toolchain (contains bundled JS) — never project source
      "generated/**", // Prisma-generated client
      "node_modules/**",
      "data/**",
      "test-results/**",
      "playwright-report/**",
      "coverage/**",
      "out/**",
      "public/duckdb/**", // DuckDB-wasm binaries copied from node_modules
      "public/vendor/**", // vendored third-party assets (Swagger UI bundles) — never linted
      "next-env.d.ts",
      "**/*.cjs",
      "**/*.mjs",
      "**/worker-bootstrap.js", // plain-JS worker entry: CJS require is intentional
      "prisma/migrations/**",
      "aerolexa-*.tar.gz",
      "aerolexa-*.zip",
      ".lighthouse-config.js", // CommonJS config loaded by Lighthouse, not app code
      "next-config.js", // legacy CommonJS config, superseded by next.config.mjs
    ],
  },

  // next/core-web-vitals: @next/next rules, react/react-hooks/import/jsx-a11y
  // plugins, the shared import resolver settings, and the JS/TS parsers.
  ...nextCoreWebVitals,

  // plugin:@typescript-eslint/recommended, as three flat blocks
  // (base parser wiring → eslint-recommended overrides → recommended rules).
  ...tsPlugin.configs["flat/recommended"],

  // Turns off every rule that would fight Prettier. Runs before the project
  // rules below, matching the old `extends` order.
  prettierConfig,

  {
    name: "ledgerly/rules",
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { import: importPlugin },
    rules: {
      // Import grouping + alphabetical ordering, enforced (autofixable).
      // Groups: external → @/ internal → parent/sibling → index. This keeps
      // every module's dependency graph readable at a glance.
      "import/order": [
        "error",
        {
          groups: [
            ["builtin", "external"],
            "internal",
            ["parent", "sibling", "index"],
          ],
          pathGroups: [{ pattern: "@/**", group: "internal", position: "before" }],
          pathGroupsExcludedImportTypes: ["builtin"],
          "newlines-between": "always",
          alphabetize: { order: "asc", caseInsensitive: true },
        },
      ],
      // TypeScript-aware unused checks (args/vars may be prefixed with _).
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // Deliberate `any` is rare in this codebase; flag but do not break the
      // build. GOV-03 ratchets the count per high-risk directory in CI.
      "@typescript-eslint/no-explicit-any": "warn",
      // GOV-03: @ts-ignore is forbidden; @ts-expect-error must carry a reason.
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-expect-error": "allow-with-description",
        },
      ],
      // GOV-08: an empty catch is a swallowed failure.
      "no-empty": ["error", { allowEmptyCatch: false }],
      // GOV-07: zero-tolerance boundaries (baselined edges are enforced by
      // scripts/boundary-check.mjs, which has an exception budget).
      "import/no-restricted-paths": [
        "error",
        {
          zones: [
            {
              target: "./lib/server",
              from: "./components",
              message: "Server modules must not import UI components (GOV-07).",
            },
          ],
        },
      ],
      // Server console output is a first-class transport (mail, env errors).
      "no-console": "off",
      // We run Prettier separately; base rule stays off to avoid duplication.
      "prettier/prettier": "off",
    },
  },

  {
    // eslint-config-next 16 enables the React Compiler lint rules that were
    // absent from the legacy next/core-web-vitals config. These diagnostics
    // predate this branch and are kept visible as warnings so the build keeps
    // the same gate as before; new violations can be ratcheted separately.
    name: "ledgerly/react-compiler-parity",
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },

  {
    // Tests may use focused/only assertions while debugging locally.
    name: "ledgerly/tests",
    files: ["**/__tests__/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "react/display-name": "off",
    },
  },
];
