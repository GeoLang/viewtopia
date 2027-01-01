import initializeWasm, { sldToSymbology } from './sld-wasm/fenestra_sld_wasm';
import type { Symbology } from './symbology';

/** One thing in the SLD the symbology shape could not carry. */
export interface UnsupportedConstruct {
  /** The SLD element it came from, by local name. */
  construct: string;
  rule_index: number | null;
  rule_name: string | null;
  detail: string;
}

/** One thing a conversion could not carry, in either direction. */
export const unsupportedNote = (
  construct: string,
  detail: string,
  ruleIndex: number | null = null,
): UnsupportedConstruct => ({
  construct,
  rule_index: ruleIndex,
  rule_name: null,
  detail,
});

export interface SldConversion {
  layer: string;
  style: string | null;
  /** Null when nothing in the style classifies features by a property. */
  symbology: Symbology | null;
  unsupported: UnsupportedConstruct[];
}

export async function convertSld(xml: string): Promise<SldConversion> {
  await initializeWasm({
    module_or_path: new URL('./sld-wasm/fenestra_sld_wasm_bg.wasm', import.meta.url),
  });
  return JSON.parse(sldToSymbology(xml));
}

/** The layer and style the conversion came from, for labelling. */
export function conversionSource(conversion: SldConversion): string {
  return conversion.style ? `${conversion.layer} / ${conversion.style}` : conversion.layer;
}

/** Which rule an unsupported construct came from, where it came from one. */
export function unsupportedSource(entry: UnsupportedConstruct): string {
  const rule =
    entry.rule_name ?? (entry.rule_index === null ? null : `rule ${entry.rule_index + 1}`);
  return rule ? `${entry.construct} (${rule})` : entry.construct;
}
