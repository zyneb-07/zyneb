import { createRequire } from "node:module";

/**
 * Flat ESLint config (ESLint 9).
 *
 * The repository previously had no config file at all, so `npm run lint` failed
 * with "ESLint couldn't find an eslint.config.(js|mjs|cjs) file". The installed
 * `eslint-config-next` (16.x) ships native flat-config arrays, so they are
 * imported directly — no FlatCompat shim and no eslintrc file.
 */
const require = createRequire(import.meta.url);
const nextCoreWebVitals = require("eslint-config-next/core-web-vitals");
const nextTypeScript = require("eslint-config-next/typescript");

const TS_AND_JS = ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts}"];
const REACT_FILES = ["**/*.{ts,tsx,jsx}"];

export default [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "generated/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      "qa-report/**",
      "public/**",
      "data/**",
      "mobile/**",
      "src-tauri/**",
      ".venv/**",
      "verification/**",
      "**/*.d.ts",
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypeScript,
  {
    files: TS_AND_JS,
    rules: {
      // TypeScript already enforces unused locals/parameters in the compiler
      // config; duplicating it here only produces noise in generated callbacks.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
      // The codebase uses `any` deliberately in a few adapter boundaries and
      // tracks them through the type-escape audit; keep it visible but not fatal.
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    // The React Compiler advisory rules (eslint-plugin-react-hooks v6) arrived
    // with eslint-config-next 16. They flag patterns this codebase uses on
    // purpose — most notably `setState` after an async fetch inside useEffect,
    // which is how every client data surface loads its data. Scoped to React
    // files (where the plugin is registered) and kept as warnings so the
    // compiler migration stays visible without failing `npm run lint` on ~170
    // intentional call sites.
    files: REACT_FILES,
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/purity": "warn",
    },
  },
  {
    // CommonJS test harnesses and build scripts legitimately use require().
    files: ["**/*.cjs", "scripts/**/*.{js,mjs,ts,mts}", "__tests__/**/*.cjs", "next-config.js", ".lighthouse-config.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];
