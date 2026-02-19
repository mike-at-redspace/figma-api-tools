/**
 * Token-focused extraction: file + node scope, explicitVariableModes, linked files.
 * Output is a slim TokenDesignSpec for DTCG conversion (no full document/components).
 */

import type { ClientInterface } from "@design-sdk/figma-remote-api";
import pLimit from "p-limit";
import {
  type CollectedExplicitModes,
  collectExplicitVariableModes,
} from "@/extract/explicit-variable-modes.js";
import { extractFile } from "@/extract/file.js";
import { fetchFileVariables } from "@/extract/file-variables.js";
import {
  extractFileStyles,
  type NormalizedFileStyles,
} from "@/extract/styles.js";
import {
  extractVariables,
  type NormalizedVariableCollection,
} from "@/extract/variables.js";
import { CACHE_DIR_DEFAULT, createFileCache } from "@/network/cache.js";

const LINKED_FILES_CONCURRENCY = 3;

/** Single variable source (main file or a linked file). */
export interface VariableSource {
  fileKey: string;
  name?: string;
  variableCollections: NormalizedVariableCollection[];
}

/** Serializable form of explicit variable modes for JSON/cache. */
export interface ExplicitVariableModesSerialized {
  /** collectionRef -> array of mode IDs used in the subtree */
  collectionRefToModeIds: Record<string, string[]>;
  linkedFileKeys: string[];
}

/** Token-only design spec: variables (main + linked), styles, explicit modes, metadata. */
export interface TokenDesignSpec {
  fileId: string;
  fileName: string;
  lastModified: string;
  version: string;
  /** Main file first, then linked files. */
  variableSources: VariableSource[];
  styles: NormalizedFileStyles;
  /** Which mode(s) are explicit per collection in the requested node scope. */
  explicitVariableModes: ExplicitVariableModesSerialized;
  /** Pre-resolved mode ID per collection (key: `${sourceFileKey}:${collectionId}`). Set during extraction; may be missing when loading from older cache. */
  resolvedModes?: Record<string, string>;
}

export type FileDepth = 1 | 2 | 3 | 4 | 5 | 6 | 8 | 9 | 10;

export interface ExtractDesignSpecsParams {
  version?: string;
  depth?: FileDepth;
  /** Required to scope extraction and collect explicitVariableModes. */
  nodeId: string;
  /** Directory for API response cache (default .figma-cache). Omit or set noCache to disable. */
  cacheDir?: string;
  /** When true, do not read or write API cache. */
  noCache?: boolean;
  /** When true, keep variable aliases as DTCG ref strings "{group.token}" instead of resolving to raw values. */
  preserveVariableAliases?: boolean;
  /** When true, fetch TEXT style details (font, size, weight) for DTCG typography tokens. */
  fetchTypographyDetails?: boolean;
  /** Called when fetching linked files; (current, total) for progress bar. */
  onProgress?: (current: number, total: number) => void;
}

function serializeExplicitModes(
  collected: CollectedExplicitModes,
): ExplicitVariableModesSerialized {
  const collectionRefToModeIds: Record<string, string[]> = {};
  for (const [ref, set] of collected.collectionRefToModeIds) {
    collectionRefToModeIds[ref] = [...set];
  }
  return {
    collectionRefToModeIds,
    linkedFileKeys: [...collected.linkedFileKeys],
  };
}

function resolveModeIdForCollection(
  collectionId: string,
  sourceFileKey: string,
  isMainFile: boolean,
  explicitModes: ExplicitVariableModesSerialized,
  defaultModeId: string,
): string {
  const collectionRef = `VariableCollectionId:${collectionId}`;
  if (isMainFile) {
    const modeIds = explicitModes.collectionRefToModeIds[collectionRef];
    const first = modeIds?.[0];
    if (first !== undefined) return first;
  } else {
    const refWithCollection = `VariableCollectionId:${sourceFileKey}/${collectionId}`;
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
  return defaultModeId;
}

function buildResolvedModes(
  variableSources: VariableSource[],
  mainFileId: string,
  explicitModes: ExplicitVariableModesSerialized,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const source of variableSources) {
    const isMainFile = source.fileKey === mainFileId;
    for (const coll of source.variableCollections) {
      const key = `${source.fileKey}:${coll.id}`;
      out[key] = resolveModeIdForCollection(
        coll.id,
        source.fileKey,
        isMainFile,
        explicitModes,
        coll.defaultModeId,
      );
    }
  }
  return out;
}

export async function extractDesignSpecs(
  client: ClientInterface,
  fileId: string,
  params: ExtractDesignSpecsParams,
): Promise<TokenDesignSpec> {
  const { nodeId, version, depth, cacheDir, noCache, preserveVariableAliases } =
    params;
  const cache = createFileCache({
    cacheDir: cacheDir ?? CACHE_DIR_DEFAULT,
    enabled: !noCache,
  });
  const fileParams = { nodeId, version, depth, cache };
  const resolveAliases = !preserveVariableAliases;

  const [fileResponse, styles] = await Promise.all([
    extractFile(client, fileId, fileParams),
    extractFileStyles(client, fileId, {
      fetchTypographyDetails: params.fetchTypographyDetails,
    }),
  ]);

  const collected = collectExplicitVariableModes(fileResponse.document);
  let mainCollections = extractVariables(fileResponse, { resolveAliases });
  if (mainCollections.length === 0) {
    mainCollections = await fetchFileVariables(client, fileId, {
      resolveAliases,
    });
  }

  const variableSources: VariableSource[] = [
    {
      fileKey: fileId,
      name: fileResponse.name,
      variableCollections: mainCollections,
    },
  ];

  const linkedKeys = [...collected.linkedFileKeys].filter((k) => k !== fileId);
  const onProgress = params.onProgress;
  if (linkedKeys.length > 1 && onProgress) onProgress(0, linkedKeys.length);
  let completed = 0;
  const limit = pLimit(LINKED_FILES_CONCURRENCY);
  const linkedResults = await Promise.all(
    linkedKeys.map((linkedKey) =>
      limit(async (): Promise<VariableSource | null> => {
        try {
          const linkedResponse = await extractFile(client, linkedKey, {
            cache,
          });
          let linkedCollections = extractVariables(linkedResponse, {
            resolveAliases,
          });
          if (linkedCollections.length === 0) {
            linkedCollections = await fetchFileVariables(client, linkedKey, {
              resolveAliases,
            });
          }
          if (linkedCollections.length > 0) {
            return {
              fileKey: linkedKey,
              name: linkedResponse.name,
              variableCollections: linkedCollections,
            };
          }
        } catch (e) {
          console.warn(
            `Skipping linked file ${linkedKey}: ${e instanceof Error ? e.message : String(e)}`,
          );
        } finally {
          completed += 1;
          if (linkedKeys.length > 1 && onProgress)
            onProgress(completed, linkedKeys.length);
        }
        return null;
      }),
    ),
  );
  for (const source of linkedResults) {
    if (source) variableSources.push(source);
  }

  const explicitVariableModes = serializeExplicitModes(collected);
  const resolvedModes = buildResolvedModes(
    variableSources,
    fileId,
    explicitVariableModes,
  );

  return {
    fileId,
    fileName: fileResponse.name,
    lastModified: fileResponse.lastModified,
    version: fileResponse.version,
    variableSources,
    styles,
    explicitVariableModes,
    resolvedModes,
  };
}

export {
  collectExplicitVariableModes,
  parseCollectionRef,
} from "@/extract/explicit-variable-modes.js";
export { type ExtractFileParams, extractFile } from "@/extract/file.js";
export {
  extractFileStyles,
  type NormalizedFileStyles,
} from "@/extract/styles.js";
export {
  extractVariables,
  type NormalizedVariable,
  type NormalizedVariableCollection,
} from "@/extract/variables.js";
