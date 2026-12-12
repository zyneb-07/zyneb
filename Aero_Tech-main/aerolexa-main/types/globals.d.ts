/**
 * Ambient declarations for non-code imports.
 *
 * TypeScript 6 type-checks side-effect imports (`import "./x.css"`), which
 * previously passed silently. The bundler (Next.js/Turbopack/webpack) resolves
 * and emits these stylesheets, so the type system only needs to know the
 * module exists. Keep this file committed: `next-env.d.ts` is generated and
 * git-ignored, so it is not a durable place for project declarations.
 */
declare module "*.css";
declare module "*.scss";

// duckdb-wasm's Node entry point is a CJS bundle with no declaration file; the
// only importer (`lib/engine/duckdb/server.ts`) casts it to the typed surface.
declare module "@duckdb/duckdb-wasm/dist/duckdb-node.cjs";
