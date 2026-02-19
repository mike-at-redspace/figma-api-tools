/**
 * Walk the file document tree and collect all explicitVariableModes.
 * Keys are either local (VariableCollectionId:id) or linked (VariableCollectionId:fileKey/nodeId).
 */

const PREFIX = "VariableCollectionId:";

export interface ExplicitModeBinding {
  collectionRef: string;
  modeId: string;
}

export interface CollectedExplicitModes {
  /** Map: collectionRef -> set of mode IDs used in the subtree */
  collectionRefToModeIds: Map<string, Set<string>>;
  /** Unique linked file keys parsed from collectionRefs (VariableCollectionId:fileKey/nodeId) */
  linkedFileKeys: Set<string>;
}

/**
 * Parse a key from explicitVariableModes.
 * Returns { linked: false, collectionId } for "VariableCollectionId:119:179"
 * or { linked: true, fileKey, nodeId } for "VariableCollectionId:fileKey/nodeId".
 */
export function parseCollectionRef(
  key: string,
):
  | { linked: false; collectionId: string }
  | { linked: true; fileKey: string; nodeId: string } {
  if (!key.startsWith(PREFIX)) {
    return { linked: false, collectionId: key };
  }
  const rest = key.slice(PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash === -1) {
    return { linked: false, collectionId: rest };
  }
  return {
    linked: true,
    fileKey: rest.slice(0, slash),
    nodeId: rest.slice(slash + 1),
  };
}

function walk(node: unknown, out: CollectedExplicitModes): void {
  if (node == null || typeof node !== "object") return;
  const obj = node as Record<string, unknown>;

  const explicit = obj.explicitVariableModes;
  if (
    explicit != null &&
    typeof explicit === "object" &&
    !Array.isArray(explicit)
  ) {
    const map = explicit as Record<string, string>;
    for (const [key, modeId] of Object.entries(map)) {
      if (typeof modeId !== "string") continue;
      let set = out.collectionRefToModeIds.get(key);
      if (!set) {
        set = new Set();
        out.collectionRefToModeIds.set(key, set);
      }
      set.add(modeId);
      const parsed = parseCollectionRef(key);
      if (parsed.linked) {
        out.linkedFileKeys.add(parsed.fileKey);
      }
    }
  }

  for (const value of Object.values(obj)) {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, out);
    } else if (value != null && typeof value === "object") {
      walk(value, out);
    }
  }
}

/**
 * Collect all explicitVariableModes from the document tree.
 * Returns a map of collectionRef -> modeIds and the set of linked file keys to fetch.
 */
export function collectExplicitVariableModes(
  document: unknown,
): CollectedExplicitModes {
  const out: CollectedExplicitModes = {
    collectionRefToModeIds: new Map(),
    linkedFileKeys: new Set(),
  };
  walk(document, out);
  return out;
}
