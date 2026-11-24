import rawRegistry from "@/docs/feature-registry.json";

import { generatedRegistrySchema, type GeneratedRegistry } from "./types";

let cached: GeneratedRegistry | null = null;

/**
 * The committed JSON is the runtime contract. Validate it once per server
 * process so a hand-edited or truncated artifact fails loudly instead of
 * serving plausible-looking capability claims.
 */
export function getFeatureRegistry(): GeneratedRegistry {
  if (!cached) cached = generatedRegistrySchema.parse(rawRegistry);
  return cached;
}
