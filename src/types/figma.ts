/**
 * Extended file response types for Figma API.
 * The published @design-sdk/figma-remote-types FileResponse does not include
 * variableCollections; we extend locally for type-safe access.
 */

export interface FigmaVariableMode {
  readonly modeId: string;
  readonly name: string;
}

export interface FigmaVariable {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  readonly variableCollectionId: string;
  readonly resolvedType: "BOOLEAN" | "FLOAT" | "STRING" | "COLOR";
  readonly valuesByMode: Record<string, unknown>;
  readonly description?: string;
}

export interface FigmaVariableCollection {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  readonly modes: ReadonlyArray<FigmaVariableMode>;
  readonly defaultModeId: string;
  readonly variableIds: ReadonlyArray<string>;
}

export interface FigmaFileResponseWithVariables {
  readonly document: unknown;
  readonly components: Record<string, unknown>;
  readonly styles: Record<string, unknown>;
  readonly lastModified: string;
  readonly name: string;
  readonly role: string;
  readonly schemaVersion: number;
  readonly thumbnailUrl?: string;
  readonly version: string;
  /** Variables and collections - present when file uses variables */
  readonly variableCollections?: ReadonlyArray<FigmaVariableCollection>;
  readonly variables?: ReadonlyArray<FigmaVariable>;
}

/** GET /v1/files/:key/variables/local response (variables API). */
export interface FigmaVariableCollectionMeta {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  readonly modes: ReadonlyArray<FigmaVariableMode>;
  readonly defaultModeId: string;
  readonly variableIds: ReadonlyArray<string>;
  readonly remote?: boolean;
}

export interface FigmaVariableMeta {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  readonly variableCollectionId: string;
  readonly resolvedType: FigmaVariable["resolvedType"];
  readonly valuesByMode: Record<string, unknown>;
  readonly description?: string;
  readonly remote?: boolean;
}

export interface FigmaVariablesApiResponse {
  readonly status: number;
  readonly error: boolean;
  readonly meta: {
    readonly variables?: Record<string, FigmaVariableMeta>;
    readonly variableCollections?: Record<string, FigmaVariableCollectionMeta>;
  };
}
