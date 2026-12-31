/** Every renderer names an agent layer's source `agent-layer-<store id>`. */
export const AGENT_LAYER_SOURCE_PREFIX = 'agent-layer-';
export const AGENT_LABEL_SOURCE_PREFIX = 'agent-label-';
export const AGENT_RASTER_SOURCE_PREFIX = 'agent-raster-';
export const OGC_LAYER_SOURCE_PREFIX = 'ogc-layer-';

/** The store id behind a renderer's source name, or null for one nothing owns. */
export function agentLayerId(sourceName: string): string | null {
  return sourceName.startsWith(AGENT_LAYER_SOURCE_PREFIX)
    ? sourceName.slice(AGENT_LAYER_SOURCE_PREFIX.length)
    : null;
}

/** A result drawn again replaces its own earlier layer, so the id is the file alone. */
export const specLayerId = (file: string): string => `spec-${file}`;
