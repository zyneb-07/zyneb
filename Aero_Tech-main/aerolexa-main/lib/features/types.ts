import { z } from "zod";

/**
 * Machine-readable product inventory.
 *
 * The registry is deliberately conservative: an unknown surface is `stub` or
 * `internal`, never `live`. A `live` claim needs a test, route and UI evidence
 * path that the CI gate can verify on disk.
 */
export const FEATURE_STATUSES = [
  "live",
  "beta",
  "simulation",
  "internal",
  "stub",
  "deprecated",
] as const;

export const FEATURE_SURFACES = ["page", "api", "engine", "job", "integration"] as const;

export type FeatureStatus = (typeof FEATURE_STATUSES)[number];
export type FeatureSurface = (typeof FEATURE_SURFACES)[number];

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use an ISO date (YYYY-MM-DD).");

export const featureEvidenceSchema = z
  .object({
    /** Focused Jest/Markdown evidence path, relative to the app root. */
    test: z.string().min(1).optional(),
    /** Route that exposes the capability. */
    route: z.string().min(1).optional(),
    /** Page or component a user actually reaches. */
    ui: z.string().min(1).optional(),
    /** Supporting architecture/decision document. */
    docs: z.string().min(1).optional(),
  })
  .strict();

export type FeatureEvidence = z.infer<typeof featureEvidenceSchema>;

export const featureEntrySchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase kebab-case id."),
    name: z.string().min(1),
    domain: z.string().min(1),
    surface: z.enum(FEATURE_SURFACES),
    path: z.string().min(1),
    status: z.enum(FEATURE_STATUSES),
    evidence: featureEvidenceSchema,
    /** Team/function, never a personal email address. */
    owner: z.string().min(1),
    since: isoDate,
    lastVerified: isoDate,
    notes: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (entry.status !== "live") return;
    for (const key of ["test", "route", "ui"] as const) {
      if (!entry.evidence[key]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["evidence", key],
          message: `live feature '${entry.id}' needs a ${key} evidence path.`,
        });
      }
    }
  });

export type FeatureEntry = z.infer<typeof featureEntrySchema>;

export const featureRegistrySchema = z
  .array(featureEntrySchema)
  .superRefine((entries, ctx) => {
    const seen = new Set<string>();
    for (const [index, entry] of entries.entries()) {
      if (seen.has(entry.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "id"],
          message: `duplicate feature id '${entry.id}'.`,
        });
      }
      seen.add(entry.id);
    }
  });

export const featureSurfaceRecordSchema = z
  .object({
    path: z.string().min(1),
    kind: z.enum(["page", "api"]),
    featureId: z.string().min(1),
    status: z.enum(FEATURE_STATUSES),
  })
  .strict();

export type FeatureSurfaceRecord = z.infer<typeof featureSurfaceRecordSchema>;

export const excludedSurfaceSchema = z
  .object({
    path: z.string().min(1),
    reason: z.string().min(1),
  })
  .strict();

export type ExcludedSurface = z.infer<typeof excludedSurfaceSchema>;

export const generatedRegistrySchema = z
  .object({
    schemaVersion: z.literal(1),
    generatedAt: z.string().min(1),
    source: z.string().min(1),
    features: featureRegistrySchema,
    surfaces: z.array(featureSurfaceRecordSchema),
    excluded: z.array(excludedSurfaceSchema),
    summary: z
      .object({
        features: z.number().int().nonnegative(),
        pages: z.number().int().nonnegative(),
        routes: z.number().int().nonnegative(),
        mapped: z.number().int().nonnegative(),
        excluded: z.number().int().nonnegative(),
        unmapped: z.number().int().nonnegative(),
        byStatus: z.record(z.enum(FEATURE_STATUSES), z.number().int().nonnegative()),
      })
      .strict(),
  })
  .strict();

export type GeneratedRegistry = z.infer<typeof generatedRegistrySchema>;

/** JSON Schema published at /api/features/schema (no generated dependency). */
export const FEATURE_REGISTRY_JSON_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ledgerly.app/schemas/feature-registry.schema.json",
  title: "Ledgerly feature registry",
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "generatedAt", "source", "features", "surfaces", "excluded", "summary"],
  properties: {
    schemaVersion: { const: 1 },
    generatedAt: { type: "string", format: "date-time" },
    source: { type: "string" },
    features: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "name",
          "domain",
          "surface",
          "path",
          "status",
          "evidence",
          "owner",
          "since",
          "lastVerified",
        ],
        properties: {
          id: { type: "string", pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" },
          name: { type: "string", minLength: 1 },
          domain: { type: "string", minLength: 1 },
          surface: { enum: [...FEATURE_SURFACES] },
          path: { type: "string", minLength: 1 },
          status: { enum: [...FEATURE_STATUSES] },
          evidence: {
            type: "object",
            additionalProperties: false,
            properties: {
              test: { type: "string", minLength: 1 },
              route: { type: "string", minLength: 1 },
              ui: { type: "string", minLength: 1 },
              docs: { type: "string", minLength: 1 },
            },
          },
          owner: { type: "string", minLength: 1 },
          since: { type: "string", format: "date" },
          lastVerified: { type: "string", format: "date" },
          notes: { type: "string", minLength: 1 },
        },
      },
    },
    surfaces: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["path", "kind", "featureId", "status"],
        properties: {
          path: { type: "string" },
          kind: { enum: ["page", "api"] },
          featureId: { type: "string" },
          status: { enum: [...FEATURE_STATUSES] },
        },
      },
    },
    excluded: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["path", "reason"],
        properties: { path: { type: "string" }, reason: { type: "string" } },
      },
    },
    summary: { type: "object" },
  },
} as const;
