/**
 * File-based cache for Figma API responses to reduce rate limit usage.
 * Keyed by fileId + request params (nodeId, version). Use --no-cache to bypass.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FigmaFileResponseWithVariables } from "@/types/figma.js";

const CACHE_DIR_DEFAULT = ".figma-cache";
const CACHE_VERSION = 1;

function sanitizeKeySegment(s: string): string {
  return s.replace(/[^a-zA-Z0-9-_]/g, "_");
}

function cacheKey(
  fileId: string,
  params?: { nodeId?: string; version?: string },
): string {
  const node = params?.nodeId ? sanitizeKeySegment(params.nodeId) : "";
  const ver = params?.version ? sanitizeKeySegment(params.version) : "";
  return (
    `${sanitizeKeySegment(fileId)}_${node}_${ver}`.replace(/_+/g, "_") || "file"
  );
}

export interface FileCacheOptions {
  cacheDir: string;
  enabled: boolean;
}

export interface FileCache {
  get(
    fileId: string,
    params?: { nodeId?: string; version?: string },
  ): Promise<FigmaFileResponseWithVariables | null>;
  set(
    fileId: string,
    params: { nodeId?: string; version?: string } | undefined,
    data: FigmaFileResponseWithVariables,
  ): Promise<void>;
}

export function createFileCache(options: FileCacheOptions): FileCache | null {
  if (!options.enabled || !options.cacheDir) return null;

  const dir = options.cacheDir;

  return {
    async get(fileId, params) {
      try {
        const key = cacheKey(fileId, params);
        const path = join(dir, `${key}.json`);
        const raw = await readFile(path, "utf-8");
        const parsed = JSON.parse(raw) as {
          v: number;
          data: FigmaFileResponseWithVariables;
        };
        if (parsed.v !== CACHE_VERSION) return null;
        return parsed.data;
      } catch {
        return null;
      }
    },

    async set(fileId, params, data) {
      try {
        await mkdir(dir, { recursive: true });
        const key = cacheKey(fileId, params);
        const path = join(dir, `${key}.json`);
        await writeFile(
          path,
          JSON.stringify({ v: CACHE_VERSION, data }),
          "utf-8",
        );
      } catch {
        // ignore write errors
      }
    },
  };
}

export { CACHE_DIR_DEFAULT };
