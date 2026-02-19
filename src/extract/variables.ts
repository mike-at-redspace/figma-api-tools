/**
 * Extract variables and variable collections from file response or Variables API.
 */

import type {
  FigmaFileResponseWithVariables,
  FigmaVariable,
  FigmaVariableCollection,
  FigmaVariableMode,
  FigmaVariablesApiResponse,
} from "@/types/figma.js";

/** DTCG alias reference string, e.g. "{collectionName.tokenName}". Used when preserveAliases is true. */
export type AliasRefValue = string;

export interface NormalizedVariableValue {
  modeId: string;
  modeName: string;
  /** Resolved primitive or, when preserveAliases, may be an alias ref string "{group.token}". */
  value: unknown;
}

export interface NormalizedVariable {
  id: string;
  name: string;
  key: string;
  collectionId: string;
  collectionName: string;
  resolvedType: FigmaVariable["resolvedType"];
  valuesByMode: NormalizedVariableValue[];
  description?: string;
}

export interface NormalizedVariableCollection {
  id: string;
  name: string;
  key: string;
  defaultModeId: string;
  modes: FigmaVariableMode[];
  variables: NormalizedVariable[];
}

/** Sanitize for use in DTCG alias ref (group.token); safe for keys. */
function refSegment(name: string): string {
  return (
    name
      .trim()
      .replace(/\s+/g, "-")
      .replace(/\./g, "-")
      .replace(/[{}]/g, "")
      .replace(/[^a-zA-Z0-9-_]/g, "")
      .replace(/^-+|-+$/g, "") || "token"
  );
}

export interface ExtractVariablesOptions {
  /** When false, preserve VARIABLE_ALIAS as DTCG ref strings "{collectionName.tokenName}". Default true = resolve to raw values. */
  resolveAliases?: boolean;
}

export function extractVariables(
  fileResponse: FigmaFileResponseWithVariables,
  options: ExtractVariablesOptions = {},
): NormalizedVariableCollection[] {
  const { resolveAliases = true } = options;
  const collections = fileResponse.variableCollections ?? [];
  const variablesList = fileResponse.variables ?? [];
  const variablesById = new Map<string, FigmaVariable>();
  for (const v of variablesList) {
    variablesById.set(v.id, v);
  }

  const variableIdToRef = new Map<string, string>();
  for (const coll of collections) {
    const collSegment = refSegment(coll.name);
    for (const id of coll.variableIds) {
      const v = variablesById.get(id);
      if (v) variableIdToRef.set(v.id, `${collSegment}.${refSegment(v.name)}`);
    }
  }

  return collections.map((coll) =>
    normalizeCollection(coll, variablesById, resolveAliases, variableIdToRef),
  );
}

/**
 * Normalize Variables API response (GET /files/:key/variables/local) into collections.
 */
export function normalizeVariablesFromApi(
  apiResponse: FigmaVariablesApiResponse,
  options: ExtractVariablesOptions = {},
): NormalizedVariableCollection[] {
  const { resolveAliases = true } = options;
  const meta = apiResponse.meta;
  if (!meta?.variableCollections) return [];

  const collections = Object.values(meta.variableCollections);
  const variablesRecord = meta.variables ?? {};
  const variablesById = new Map<string, FigmaVariable>();
  for (const v of Object.values(variablesRecord)) {
    variablesById.set(v.id, v as FigmaVariable);
  }

  const variableIdToRef = new Map<string, string>();
  for (const coll of collections) {
    const c = coll as FigmaVariableCollection;
    const collSegment = refSegment(c.name);
    for (const id of c.variableIds) {
      const v = variablesById.get(id);
      if (v) variableIdToRef.set(v.id, `${collSegment}.${refSegment(v.name)}`);
    }
  }

  return collections.map((coll) =>
    normalizeCollection(
      coll as FigmaVariableCollection,
      variablesById,
      resolveAliases,
      variableIdToRef,
    ),
  );
}

function isVariableAlias(
  value: unknown,
): value is { type: string; id: string } {
  return (
    value != null &&
    typeof value === "object" &&
    "type" in (value as object) &&
    (value as { type: string }).type === "VARIABLE_ALIAS" &&
    "id" in (value as object) &&
    typeof (value as { id: string }).id === "string"
  );
}

function resolveValue(
  value: unknown,
  modeId: string,
  variablesById: Map<string, FigmaVariable>,
  visited: Set<string>,
  resolveAliases: boolean,
  variableIdToRef: Map<string, string>,
): unknown {
  if (!isVariableAlias(value)) return value;
  const refId = value.id;
  const normalizedId = refId.replace(/^VariableID:/i, "");
  if (!resolveAliases) {
    const ref = variableIdToRef.get(refId) ?? variableIdToRef.get(normalizedId);
    return ref != null ? `{${ref}}` : value;
  }
  if (visited.has(refId)) return value;
  const refVar = variablesById.get(refId) ?? variablesById.get(normalizedId);
  if (!refVar) return value;
  visited.add(refId);
  const modeValue = refVar.valuesByMode[modeId];
  const resolved = resolveValue(
    modeValue,
    modeId,
    variablesById,
    visited,
    resolveAliases,
    variableIdToRef,
  );
  visited.delete(refId);
  return resolved;
}

function normalizeCollection(
  coll: FigmaVariableCollection,
  variablesById: Map<string, FigmaVariable>,
  resolveAliases: boolean,
  variableIdToRef: Map<string, string>,
): NormalizedVariableCollection {
  const variables: NormalizedVariable[] = coll.variableIds
    .map((id) => variablesById.get(id))
    .filter((v): v is FigmaVariable => v != null)
    .map((v) =>
      normalizeVariable(
        v,
        coll,
        variablesById,
        resolveAliases,
        variableIdToRef,
      ),
    );
  return {
    id: coll.id,
    name: coll.name,
    key: coll.key,
    defaultModeId: coll.defaultModeId,
    modes: [...coll.modes],
    variables,
  };
}

function normalizeVariable(
  v: FigmaVariable,
  coll: FigmaVariableCollection,
  variablesById: Map<string, FigmaVariable>,
  resolveAliases: boolean,
  variableIdToRef: Map<string, string>,
): NormalizedVariable {
  const modeIdToName = new Map(coll.modes.map((m) => [m.modeId, m.name]));
  const valuesByMode: NormalizedVariableValue[] = Object.entries(
    v.valuesByMode,
  ).map(([modeId, value]) => {
    const resolved = resolveValue(
      value,
      modeId,
      variablesById,
      new Set(),
      resolveAliases,
      variableIdToRef,
    );
    return {
      modeId,
      modeName: modeIdToName.get(modeId) ?? modeId,
      value: resolved,
    };
  });
  return {
    id: v.id,
    name: v.name,
    key: v.key,
    collectionId: v.variableCollectionId,
    collectionName: coll.name,
    resolvedType: v.resolvedType,
    valuesByMode,
    description: v.description,
  };
}
