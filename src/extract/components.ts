/**
 * Extract components from Figma API (file-level components list).
 */

import type { ClientInterface } from "@design-sdk/figma-remote-api";

interface FileComponentsMeta {
  meta?: {
    components?: ReadonlyArray<{
      readonly key: string;
      readonly name: string;
      readonly description?: string;
      readonly node_id: string;
    }>;
  };
}

export interface NormalizedComponent {
  key: string;
  name: string;
  description: string;
  nodeId: string;
}

export interface NormalizedFileComponents {
  fileId: string;
  components: NormalizedComponent[];
}

export async function extractFileComponents(
  client: ClientInterface,
  fileId: string,
): Promise<NormalizedFileComponents> {
  const response = await client.fileComponents(fileId);
  const data = response.data as FileComponentsMeta;
  const components: NormalizedComponent[] = (data.meta?.components ?? []).map(
    (c) => ({
      key: c.key,
      name: c.name,
      description: c.description ?? "",
      nodeId: c.node_id,
    }),
  );
  return { fileId, components };
}
