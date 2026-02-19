/**
 * Zod schemas for Figma API responses. Validate at runtime to avoid silent type lies.
 */

import { z } from "zod";

const variableModeSchema = z.object({
  modeId: z.string(),
  name: z.string(),
});

const variableSchema = z.object({
  id: z.string(),
  name: z.string(),
  key: z.string(),
  variableCollectionId: z.string(),
  resolvedType: z.enum(["BOOLEAN", "FLOAT", "STRING", "COLOR"]),
  valuesByMode: z.record(z.string(), z.unknown()),
  description: z.string().optional(),
});

const variableCollectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  key: z.string(),
  modes: z.array(variableModeSchema),
  defaultModeId: z.string(),
  variableIds: z.array(z.string()),
});

/** GET /v1/files/:key response (critical fields for token extraction). */
export const figmaFileResponseSchema = z.object({
  document: z.unknown(),
  name: z.string(),
  lastModified: z.string(),
  version: z.string(),
  variableCollections: z.array(variableCollectionSchema).optional(),
  variables: z.array(variableSchema).optional(),
});

/** GET /v1/files/:key/variables/local response. */
export const figmaVariablesApiResponseSchema = z.object({
  status: z.number(),
  error: z.boolean(),
  meta: z
    .object({
      variables: z.record(z.string(), variableSchema).optional(),
      variableCollections: z
        .record(z.string(), variableCollectionSchema)
        .optional(),
    })
    .optional(),
});

const styleMetaItemSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string().optional(),
  style_type: z.string(),
});

/** GET /v1/files/:key/styles response. */
export const fileStylesMetaSchema = z.object({
  meta: z
    .object({
      styles: z.array(styleMetaItemSchema).optional(),
    })
    .optional(),
});

export type FigmaFileResponseParsed = z.infer<typeof figmaFileResponseSchema>;
export type FigmaVariablesApiResponseParsed = z.infer<
  typeof figmaVariablesApiResponseSchema
>;
export type FileStylesMetaParsed = z.infer<typeof fileStylesMetaSchema>;

export function parseFileResponse(data: unknown): FigmaFileResponseParsed {
  const result = figmaFileResponseSchema.safeParse(data);
  if (!result.success) {
    const msg = result.error.issues
      .map((e) => `${e.path.map(String).join(".")}: ${e.message}`)
      .join("; ");
    throw new Error(`Unexpected Figma file API response shape: ${msg}`);
  }
  return result.data;
}

export function parseVariablesApiResponse(
  data: unknown,
): FigmaVariablesApiResponseParsed {
  const result = figmaVariablesApiResponseSchema.safeParse(data);
  if (!result.success) {
    const msg = result.error.issues
      .map((e) => `${e.path.map(String).join(".")}: ${e.message}`)
      .join("; ");
    throw new Error(`Unexpected Figma variables API response shape: ${msg}`);
  }
  return result.data;
}

export function parseFileStylesMeta(data: unknown): FileStylesMetaParsed {
  const result = fileStylesMetaSchema.safeParse(data);
  if (!result.success) {
    const msg = result.error.issues
      .map((e) => `${e.path.map(String).join(".")}: ${e.message}`)
      .join("; ");
    throw new Error(`Unexpected Figma file styles API response shape: ${msg}`);
  }
  return result.data;
}
