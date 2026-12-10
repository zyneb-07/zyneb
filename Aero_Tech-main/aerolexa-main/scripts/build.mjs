#!/usr/bin/env node
/**
 * Production build launcher.
 *
 * `next build` inherits Node's default ~2 GB old-space limit. On this 8 GB
 * build box a full production build needs more than that, so the build died
 * with "JavaScript heap out of memory" (or an OOM kill) before it reached the
 * bundle-budget gate. Raising the limit has to happen in the child process,
 * because NODE_OPTIONS cannot change the heap of an already-running Node.
 *
 * BUILD_HEAP_MB overrides the default so a smaller machine can still build.
 * The value is deliberately below the box's physical memory: with no swap, a
 * heap larger than free RAM trades an OOM for thrashing.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const heapMb = Number(process.env.BUILD_HEAP_MB ?? 4096);
const nextBin = require.resolve("next/dist/bin/next");

const nodeOptions = [process.env.NODE_OPTIONS, `--max-old-space-size=${heapMb}`]
  .filter(Boolean)
  .join(" ");

const child = spawn(process.execPath, [nextBin, "build"], {
  stdio: "inherit",
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});

child.on("error", (error) => {
  console.error(`Failed to start next build: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    console.error(`next build terminated by ${signal}`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});
