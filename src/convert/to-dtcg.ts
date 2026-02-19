/**
 * Convert extracted Figma data to Design Tokens Community Group (DTCG) format 2025.10.
 * @see https://www.designtokens.org/TR/2025.10/format/
 */

import type { TokenDesignSpec } from "@/extract/index.js";
import type { NormalizedStyle } from "@/extract/styles.js";
import type {
  NormalizedVariable,
  NormalizedVariableCollection,
  NormalizedVariableValue,
} from "@/extract/variables.js";
import type { DTCGDocument, DTCGGroup, DTCGToken } from "@/types/dtcg.js";

export interface ToDTCGOptions {
  /** Include tokens for all modes (default: only explicit/default mode). */
  groupByCollection?: boolean;
  /** Output resolver structure for mode-based themes (e.g. light/dark). */
  includeResolver?: boolean;
  /** When includeResolver, $ref target for the token file (e.g. "tokens.json"). */
  resolverTokenFileRef?: string;
  /** Sanitize token names for valid DTCG keys (no . { }). */
  sanitizeNames?: boolean;
}

const DEFAULT_OPTIONS: Required<Omit<ToDTCGOptions, "resolverTokenFileRef">> & {
  resolverTokenFileRef: string;
} = {
  groupByCollection: true,
  includeResolver: false,
  resolverTokenFileRef: "tokens.json",
  sanitizeNames: true,
};

/** Resolver document (DTCG resolver spec) for theme/mode resolution. */
export interface DTCGResolverDocument {
  name: string;
  version: "2025.10";
  sets: {
    core: { sources: Array<{ $ref: string }> };
  };
  resolutionOrder: Array<{ $ref: string }>;
}

export type ToDTCGResult = {
  document: DTCGDocument;
  resolver?: DTCGResolverDocument;
};

/**
 * Resolve which mode ID to use for a collection. Prefer pre-resolved mode from extraction when present.
 */
function resolveModeId(
  collection: NormalizedVariableCollection,
  sourceFileKey: string,
  specs: TokenDesignSpec,
): string {
  const key = `${sourceFileKey}:${collection.id}`;
  if (specs.resolvedModes && key in specs.resolvedModes) {
    const modeId = specs.resolvedModes[key];
    if (modeId !== undefined) return modeId;
  }
  const explicitModes = specs.explicitVariableModes;
  const collectionRef = `VariableCollectionId:${collection.id}`;
  const isMainFile = sourceFileKey === specs.fileId;
  if (isMainFile) {
    const modeIds = explicitModes.collectionRefToModeIds[collectionRef];
    const first = modeIds?.[0];
    if (first !== undefined) return first;
  } else {
    const refWithCollection = `VariableCollectionId:${sourceFileKey}/${collection.id}`;
    const modeIds = explicitModes.collectionRefToModeIds[refWithCollection];
    const first = modeIds?.[0];
    if (first !== undefined) return first;
    const prefix = `VariableCollectionId:${sourceFileKey}/`;
    for (const [ref, modeIds] of Object.entries(
      explicitModes.collectionRefToModeIds,
    )) {
      const firstModeId = modeIds[0];
      if (
        ref.startsWith(prefix) &&
        modeIds.length > 0 &&
        firstModeId !== undefined
      )
        return firstModeId;
    }
  }
  return collection.defaultModeId;
}

/**
 * Convert design specs to a DTCG 2025.10 JSON object.
 */
export function toDTCG(
  specs: TokenDesignSpec,
  options?: ToDTCGOptions,
): DTCGDocument;
export function toDTCG(
  specs: TokenDesignSpec,
  options: ToDTCGOptions & { includeResolver: true },
): ToDTCGResult;
export function toDTCG(
  specs: TokenDesignSpec,
  options: ToDTCGOptions = {},
): DTCGDocument | ToDTCGResult {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const root: DTCGDocument = {};
  const mainFileId = specs.fileId;

  for (const source of specs.variableSources) {
    const isMainFile = source.fileKey === mainFileId;
    const sourcePrefix = isMainFile
      ? ""
      : `${sanitizeKey(source.fileKey.slice(0, 8), opts.sanitizeNames)}-`;

    for (const coll of source.variableCollections) {
      const modeId = resolveModeId(coll, source.fileKey, specs);
      const groupName =
        sourcePrefix + sanitizeKey(coll.name, opts.sanitizeNames);
      const group: DTCGGroup =
        root[groupName] &&
        typeof root[groupName] === "object" &&
        !("$value" in (root[groupName] as object))
          ? (root[groupName] as DTCGGroup)
          : {};
      if (!root[groupName]) root[groupName] = group;

      for (const v of coll.variables) {
        const tokenName = sanitizeKey(v.name, opts.sanitizeNames);
        const modeVal =
          v.valuesByMode.find((m) => m.modeId === modeId) ??
          v.valuesByMode.find((m) => m.modeId === coll.defaultModeId) ??
          v.valuesByMode[0];
        if (!modeVal) continue;
        const token = figmaVariableToToken(v, modeVal);
        if (token) group[tokenName] = token;
      }
    }
  }

  const stylesByType = new Map<string, NormalizedStyle[]>();
  for (const s of specs.styles.styles) {
    const t = s.styleType;
    if (!stylesByType.has(t)) stylesByType.set(t, []);
    const arr = stylesByType.get(t);
    if (arr) arr.push(s);
  }
  const styleGroupNames: Record<string, string> = {
    FILL: "color",
    TEXT: "typography",
    EFFECT: "effect",
    GRID: "grid",
  };
  for (const [styleType, list] of stylesByType) {
    const groupKey = styleGroupNames[styleType] ?? styleType.toLowerCase();
    const group: DTCGGroup =
      root[groupKey] &&
      typeof root[groupKey] === "object" &&
      !("$value" in (root[groupKey] as object))
        ? (root[groupKey] as DTCGGroup)
        : {};
    if (!root[groupKey]) root[groupKey] = group;
    for (const s of list) {
      const tokenName = sanitizeKey(s.name, opts.sanitizeNames);
      const styleToken: DTCGToken =
        styleType === "TEXT" && s.typography
          ? {
              $type: "typography",
              $value: s.typography,
              $description: s.description || `Figma style: ${s.name}`,
            }
          : {
              $type: "string",
              $value: s.key,
              $description: s.description || `Figma style: ${s.name}`,
            };
      group[tokenName] = styleToken;
    }
  }

  if (Object.keys(root).length === 0) {
    root.$description =
      "Design tokens from Figma (no variables or styles in scope for this node).";
  }

  if (opts.includeResolver) {
    const resolver: DTCGResolverDocument = {
      name: "figma-tokens",
      version: "2025.10",
      sets: {
        core: { sources: [{ $ref: opts.resolverTokenFileRef }] },
      },
      resolutionOrder: [{ $ref: "#/sets/core" }],
    };
    return { document: root, resolver };
  }
  return root;
}

/** DTCG 2025.10: sanitize group/token *key* names only; always lowercase. Never apply to $value (would strip alias refs like "{group.token}"). */
function sanitizeKey(name: string, sanitize: boolean): string {
  if (!sanitize) return name.toLowerCase();
  const out =
    name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/\./g, "-")
      .replace(/[{}]/g, "")
      .replace(/[^a-zA-Z0-9-_/]/g, "")
      .replace(/^-+|-+$/g, "")
      .replace(/\/+/g, "/") || "token";
  return out;
}

function isAliasRef(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 2 &&
    value.startsWith("{") &&
    value.endsWith("}")
  );
}

function figmaVariableToToken(
  v: NormalizedVariable,
  modeValue: NormalizedVariableValue,
): DTCGToken | null {
  const value = modeValue.value;
  if (isAliasRef(value)) {
    const typeMap = {
      COLOR: "color",
      FLOAT: "dimension",
      STRING: "string",
      BOOLEAN: "number",
    } as const;
    return { $type: typeMap[v.resolvedType] ?? "string", $value: value };
  }
  switch (v.resolvedType) {
    case "COLOR":
      return figmaColorToDTCG(value);
    case "FLOAT":
      return figmaFloatToDTCG(value);
    case "STRING":
      return {
        $type: "string",
        $value: typeof value === "string" ? value : String(value),
      };
    case "BOOLEAN":
      return { $type: "number", $value: value === true ? 1 : 0 };
    default:
      return { $type: "string", $value: String(value) };
  }
}

function figmaColorToDTCG(value: unknown): DTCGToken | null {
  if (value == null || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  if ("type" in o && o.type === "VARIABLE_ALIAS") return null;
  const r = Number(o.r);
  const g = Number(o.g);
  const b = Number(o.b);
  const a = o.a != null ? Number(o.a) : 1;
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a))
    return null;
  const hex = rgbToHex(r, g, b, a);
  const tokenValue =
    a < 1
      ? {
          colorSpace: "srgb" as const,
          components: [r, g, b, a] as [number, number, number, number],
          hex,
        }
      : {
          colorSpace: "srgb" as const,
          components: [r, g, b] as [number, number, number],
          hex,
        };
  return { $type: "color", $value: tokenValue };
}

function rgbToHex(r: number, g: number, b: number, a: number): string {
  const rr = Math.round(Math.max(0, Math.min(1, r)) * 255);
  const gg = Math.round(Math.max(0, Math.min(1, g)) * 255);
  const bb = Math.round(Math.max(0, Math.min(1, b)) * 255);
  const hex = [rr, gg, bb].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (a < 1) {
    const aa = Math.round(Math.max(0, Math.min(1, a)) * 255);
    return `#${hex}${aa.toString(16).padStart(2, "0")}`;
  }
  return `#${hex}`;
}

function figmaFloatToDTCG(value: unknown): DTCGToken | null {
  const n = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(n)) return null;
  return {
    $type: "dimension",
    $value: { value: n, unit: "px" },
  };
}
