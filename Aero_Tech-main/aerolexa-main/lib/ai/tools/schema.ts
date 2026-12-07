/**
 * Zod → JSON Schema projection for Anthropic tool definitions.
 *
 * The Zod schema remains the source of truth for runtime validation; this
 * projection only tells the model what to send. Zod 4 removed the `ZodEffects`
 * class the previous hand-written converter relied on, and ships its own
 * `toJSONSchema`, so the projection delegates to it instead of re-implementing
 * every schema kind. `io: "input"` keeps `.default()` values in the advertised
 * shape (the model may omit them) and keeps `.strict()` objects closed.
 */

import { z } from "zod";

type Json = Record<string, unknown>;

export function zodToJsonSchema(schema: z.ZodType): Json {
  // `$schema` is metadata for JSON-Schema tooling, not part of the tool input
  // contract, so it is stripped from what we advertise.
  const { $schema: _schema, ...json } = z.toJSONSchema(schema, { io: "input" }) as Json;
  return json;
}

export function objectSchema<T extends z.ZodRawShape>(shape: T): z.ZodObject<T> {
  return z.object(shape).strict();
}
