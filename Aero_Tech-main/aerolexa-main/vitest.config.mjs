/** @type {import('vitest').Config} */
export default {
  testEnvironment: "node",
  roots: ["<rootDir>/__tests__"],
  testMatch: ["**/*.test.ts", "**/*.test.tsx"],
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
  // Allow Prisma 7 ESM runtime files and three.js examples to pass through
  // to Node.js without SWC transformation, similar to jest's transformIgnorePatterns
  optimizeDeps: {
    include: [
      "@prisma/client/runtime",
      "three/examples/jsm",
    ],
  },
  resolve: {
    alias: {
      "@": "<rootDir>",
    },
  },
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
  // Prisma 7 client loads its query compiler from an ESM runtime file.
  // three/examples/jsm ships its addons as untranspiled ESM .js.
  // These need to be resolved as CJS for Node.js compatibility.
  // @see: jest.config.cjs transformIgnorePatterns
  testTimeout: 20000,
  maxWorkers: 1,
};