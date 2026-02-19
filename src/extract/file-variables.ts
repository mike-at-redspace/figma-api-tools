/**
 * Fetch variables from Figma Variables API (GET /v1/files/:key/variables/local).
 * Use when the file response does not include variableCollections/variables.
 * Requires file_variables:read scope (and Enterprise for some orgs).
 */

import type { ClientInterface } from "@design-sdk/figma-remote-api";
import {
  type ExtractVariablesOptions,
  type NormalizedVariableCollection,
  normalizeVariablesFromApi,
} from "@/extract/variables.js";
import type { FigmaVariablesApiResponse } from "@/types/figma.js";
import { parseVariablesApiResponse } from "@/validate/schemas.js";

export async function fetchFileVariables(
  client: ClientInterface,
  fileId: string,
  options: ExtractVariablesOptions = {},
): Promise<NormalizedVariableCollection[]> {
  try {
    const response = await client.client.get<FigmaVariablesApiResponse>(
      `files/${fileId}/variables/local`,
    );
    const data = parseVariablesApiResponse(response.data);
    if (data.error || !data.meta) return [];
    return normalizeVariablesFromApi(
      data as FigmaVariablesApiResponse,
      options,
    );
  } catch {
    return [];
  }
}
