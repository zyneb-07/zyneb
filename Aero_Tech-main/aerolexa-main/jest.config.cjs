/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  roots: ["<rootDir>/__tests__"],
  testMatch: ["**/*.test.ts", "**/*.test.tsx"],
  // Playwright owns the e2e journey; Jest covers unit, component and API tests.
  testPathIgnorePatterns: ["/node_modules/", "/__tests__/e2e/"],
  transform: {
    "^.+\\.(t|j)sx?$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", tsx: true },
          transform: {
            react: { runtime: "automatic" },
          },
          target: "es2021",
        },
      },
    ],
    // Prisma 7 ships its query compiler as ESM (.mjs). The default pattern
    // above does not match ".mjs" (the dot must precede t|j), so these files
    // would reach node as raw ESM and blow up every DB-backed suite.
    "^.+\\.mjs$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "ecmascript" },
          target: "es2021",
        },
        module: { type: "commonjs" },
      },
    ],
  },
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
  // The generated Prisma 7 client loads its query compiler from an ESM
  // runtime file (query_compiler_*.sqlite.mjs / postgres.mjs). SWC must
  // transform those to CJS or every DB-backed unit suite dies with
  // "Unexpected token 'export'" the moment the client boots.
  // three/examples/jsm is the same story: three ships its addons as untranspiled
  // ESM .js, so anything importing RGBELoader (the HDRI ladder) needs it run
  // through the transform above rather than handed to node raw.
  // pnpm nests the real package under node_modules/.pnpm/<pkg>/node_modules/,
  // so the negative lookahead must scan the whole path, not just the segment
  // that follows the first node_modules/.
  transformIgnorePatterns: ["/node_modules/(?!.*(?:@prisma\\/client\\/runtime|three\\/examples))"],
  // Run before the framework and before any app module: supplies AUTH_SECRET /
  // DATABASE_URL from the tracked .env.test so suites do not depend on the
  // developer's shell (see __tests__/env.ts).
  setupFiles: ["<rootDir>/__tests__/env.ts"],
  setupFilesAfterEnv: ["<rootDir>/__tests__/setup.ts"],
  globalSetup: "<rootDir>/__tests__/api/global-setup.cjs",
  globalTeardown: "<rootDir>/__tests__/api/global-teardown.cjs",
  testTimeout: 20000,
  // One pass through a scratch database — no parallelism needed.
  maxWorkers: 1,
  clearMocks: true,
  // Coverage collection
  collectCoverage: true,
  collectCoverageFrom: [
    "lib/**/*.ts",
    "!lib/**/*.d.ts",
    "!**/node_modules/**",
    "!**/.next/**",
  ],
  coverageProvider: "v8",
  // Coverage reporters belong under coverageReporters; `reporter` is not a
  // Jest option and was silently ignored (with a validation warning).
  coverageReporters: ["json", "text", "html"],
  coverageThreshold: {
    global: {
      branches: 50,
      functions: 50,
      lines: 50,
      statements: 50,
    },
    // Per-module thresholds - compliance critical modules require more
    "lib/server/gst-reconciliation-service.ts": {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
    "lib/engine/dsc*": {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
    "lib/engine/payroll*": {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
    "lib/engine/acc*": {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
    "lib/engine/tal*": {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
    "lib/engine/mobile*": {
      branches: 60,
      functions: 60,
      lines: 60,
      statements: 60,
    },
    "lib/engine/ocr*": {
      branches: 65,
      functions: 65,
      lines: 65,
      statements: 65,
    },
    "lib/server/sec*": {
      branches: 75,
      functions: 75,
      lines: 75,
      statements: 75,
    },
    "lib/server/rel*": {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
  },
};