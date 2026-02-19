/**
 * Extract styles from Figma API (file-level styles list).
 * Optionally fetch TEXT style details (font, size, weight, etc.) for DTCG typography tokens.
 */

import type { ClientInterface } from "@design-sdk/figma-remote-api";
import type { DTCGTypographyValue } from "@/types/dtcg.js";
import { parseFileStylesMeta } from "@/validate/schemas.js";

/** Loose shape for GET styles/:key response; API may return style content beyond FullStyleMetadata. */
interface StyleDetailResponse {
  meta?: Record<string, unknown> & {
    style?: Record<string, unknown> & {
      fontFamily?: string;
      fontSize?: number;
      fontWeight?: number;
      letterSpacing?: number;
      lineHeight?: number | { value: number; unit: string };
    };
  };
}

export interface NormalizedStyle {
  key: string;
  name: string;
  description: string;
  styleType: string;
  /** Populated for TEXT styles when fetchTypographyDetails is true and API returns style content. */
  typography?: DTCGTypographyValue;
}

export interface NormalizedFileStyles {
  fileId: string;
  styles: NormalizedStyle[];
}

export interface ExtractFileStylesOptions {
  /** When true, fetch each TEXT style via GET styles/:key and populate typography when available. */
  fetchTypographyDetails?: boolean;
}

function parseTypographyFromStyleResponse(
  data: unknown,
): DTCGTypographyValue | undefined {
  const meta = (data as StyleDetailResponse)?.meta;
  const style = meta?.style;
  if (!style || typeof style !== "object") return undefined;
  const fontFamily = style.fontFamily ?? "sans-serif";
  const fontSize = style.fontSize;
  if (typeof fontSize !== "number" || fontSize <= 0) return undefined;
  const fontSizeDim = { value: fontSize, unit: "px" as const };
  const lineHeight = style.lineHeight;
  const lineHeightDim =
    typeof lineHeight === "number"
      ? { value: lineHeight, unit: "px" as const }
      : lineHeight && typeof lineHeight === "object" && "value" in lineHeight
        ? {
            value: Number((lineHeight as { value: number }).value),
            unit: "px" as const,
          }
        : undefined;
  const letterSpacing =
    typeof style.letterSpacing === "number"
      ? { value: style.letterSpacing, unit: "px" as const }
      : undefined;
  return {
    fontFamily,
    fontSize: fontSizeDim,
    fontWeight: style.fontWeight,
    letterSpacing,
    lineHeight:
      lineHeightDim ??
      (typeof lineHeight === "number"
        ? { value: lineHeight, unit: "px" }
        : undefined),
  };
}

export async function extractFileStyles(
  client: ClientInterface,
  fileId: string,
  options: ExtractFileStylesOptions = {},
): Promise<NormalizedFileStyles> {
  const { fetchTypographyDetails = false } = options;
  const response = await client.fileStyles(fileId);
  const data = parseFileStylesMeta(response.data);
  const list = data.meta?.styles ?? [];
  const styles: NormalizedStyle[] = [];

  for (const s of list) {
    const style: NormalizedStyle = {
      key: s.key,
      name: s.name,
      description: s.description ?? "",
      styleType: s.style_type,
    };
    if (fetchTypographyDetails && s.style_type === "TEXT") {
      try {
        const styleRes = await client.style(s.key);
        const typography = parseTypographyFromStyleResponse(styleRes.data);
        if (typography) style.typography = typography;
      } catch {
        // keep string token only
      }
    }
    styles.push(style);
  }

  return { fileId, styles };
}
