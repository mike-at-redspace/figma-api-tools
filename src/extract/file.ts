/**
 * Fetch full file from Figma API (document, styles, components, variables).
 * When nodeId is provided, requests only that node subtree via ids param.
 * Optional file cache reduces rate limit usage when enabled.
 */

import type { ClientInterface } from "@design-sdk/figma-remote-api";
import type { FileCache } from "@/network/cache.js";
import type { FigmaFileResponseWithVariables } from "@/types/figma.js";
import { parseFileResponse } from "@/validate/schemas.js";

export type FileDepth = 1 | 2 | 3 | 4 | 5 | 6 | 8 | 9 | 10;

export interface ExtractFileParams {
  version?: string;
  depth?: FileDepth;
  /** When set, GET file is called with ids=[nodeId] to return only that node subtree and dependencies */
  nodeId?: string;
  /** When set, use cache for get/set; bypasses API on hit */
  cache?: FileCache | null;
}

function isAxiosError(err: unknown): err is { response?: { status?: number } } {
  return typeof err === "object" && err !== null && "response" in err;
}

export async function extractFile(
  client: ClientInterface,
  fileId: string,
  params?: ExtractFileParams,
): Promise<FigmaFileResponseWithVariables> {
  const cacheParams = params?.cache
    ? { nodeId: params?.nodeId, version: params?.version }
    : undefined;
  if (params?.cache && cacheParams !== undefined) {
    const cached = await params.cache.get(fileId, cacheParams);
    if (cached) return cached;
  }
  const requestParams = {
    version: params?.version,
    depth: params?.depth,
    ...(params?.nodeId
      ? ({ ids: [params.nodeId] } as { ids: readonly string[] })
      : {}),
  };
  try {
    const response = await client.file(fileId, requestParams);
    const data = parseFileResponse(
      response.data,
    ) as FigmaFileResponseWithVariables;
    if (params?.cache) {
      await params.cache.set(fileId, cacheParams ?? {}, data);
    }
    return data;
  } catch (err: unknown) {
    if (isAxiosError(err) && err.response?.status === 404 && params?.nodeId) {
      throw new Error(
        `Node ${params.nodeId} was not found in file ${fileId}, or the file is inaccessible. Check the node ID and permissions.`,
      );
    }
    throw err;
  }
}
