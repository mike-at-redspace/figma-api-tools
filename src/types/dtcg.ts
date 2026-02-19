/**
 * Design Tokens Community Group (DTCG) format 2025.10 types.
 * @see https://www.designtokens.org/TR/2025.10/format/
 */

export type DTCGColorValue =
  | { colorSpace: string; components: [number, number, number]; hex?: string }
  | {
      colorSpace: string;
      components: [number, number, number, number];
      hex?: string;
    };

export type DTCGDimensionValue = { value: number; unit: string };

export type DTCGTokenValue =
  | DTCGColorValue
  | DTCGDimensionValue
  | number
  | string
  | string[]
  | DTCGTypographyValue;

export interface DTCGTypographyValue {
  fontFamily: string | string[];
  fontSize: DTCGDimensionValue;
  fontWeight?: number | string;
  letterSpacing?: DTCGDimensionValue | number;
  lineHeight?: number | DTCGDimensionValue;
}

export interface DTCGToken {
  $type?: string;
  $value: DTCGTokenValue;
  $description?: string;
  $extends?: string;
}

export interface DTCGGroup {
  $type?: string;
  $description?: string;
  [key: string]: DTCGToken | DTCGGroup | DTCGTokenValue | string | undefined;
}

export type DTCGDocument = DTCGGroup;
