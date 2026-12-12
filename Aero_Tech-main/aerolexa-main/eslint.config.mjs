import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { FlatCompat } from "@eslint/eslintrc";

/**
 * Flat ESLint config (ESLint 8.57 flat-config mode).
 *
 * The installed `eslint-config-next` is 14.x and ships legacy (eslintrc)
 * presets. Loading them here does not work: they `require()` the rushstack
 * module-resolution patch, which aborts with "Failed to patch ESLint because
 * the calling module was not recognized" when loaded through FlatCompat under
 * pnpm. So this file reproduces what eslint-config-next@14 actually enables
 * (`plugin:react/recommended`, `plugin:react-hooks/recommended`, the Next
 * plugin's core-web-vitals rules, and its react/jsx-a11y overrides) using the
 * plugins already installed.
 *
 * Note: eslint-config-next does NOT extend `plugin:jsx-a11y/recommended`; it
 * only switches on `alt-text` and the aria-* checks, as warnings.
 */
const baseDirectory = path.dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory, resolvePluginsRelativeTo: baseDirectory });
const require = createRequire(import.meta.url);
// @next/eslint-plugin-next 16 ships native flat configs.
const nextPlugin = require("@next/eslint-plugin-next");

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
      // Temporary slice configs used to type-check this repo on low-memory
      // machines must not drag their neighbours into the lint graph.
      "tsconfig.check.json",
      "tsconfig.*.json",
    ],
  },
  ...compat.extends("plugin:react/recommended", "plugin:react-hooks/recommended", "plugin:@typescript-eslint/recommended"),
  nextPlugin.configs["core-web-vitals"],
  {
    // Flat config resolves rules from the plugins each config object declares.
    plugins: { "jsx-a11y": require("eslint-plugin-jsx-a11y") },
    settings: { react: { version: "detect" } },
    rules: {
      // react-three-fiber's JSX props (`position`, `args`, `material`, …) are
      // not DOM attributes; eslint-config-next switches this rule off for the
      // same reason.
      "react/no-unknown-property": "off",
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
      "react/jsx-no-target-blank": "off",
      "jsx-a11y/alt-text": ["warn", { elements: ["img"], img: ["Image"] }],
      "jsx-a11y/aria-props": "warn",
      "jsx-a11y/aria-proptypes": "warn",
      "jsx-a11y/aria-unsupported-elements": "warn",
      "jsx-a11y/role-has-required-aria-props": "warn",
      "jsx-a11y/role-supports-aria-props": "warn",
    },
  },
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
    // The React Compiler advisory rules (eslint-plugin-react-hooks v6+) flag
    // patterns this codebase uses on purpose — most notably `setState` after an
    // async fetch inside useEffect, which is how every client data surface
    // loads its data. Kept as warnings so the compiler migration stays visible
    // without failing `npm run lint` on ~170 intentional call sites.
    files: REACT_FILES,
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    // CommonJS test harnesses and build scripts legitimately use require().
    files: ["**/*.cjs", "scripts/**/*.{js,mjs,ts,mts}", "__tests__/**/*.cjs", "next-config.js", ".lighthouse-config.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];
