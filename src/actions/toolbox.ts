import { currentGeoJsonSources } from '../lib/geojsonSources';
import { randomUuid } from '../lib/randomUuid';
import { useAgentLayerStore } from '../store/agentLayers';
import { DEFAULT_PARAMS, RESULT_COLOR, TOOLS, type ToolId } from '../toolbox/catalog';
import { runTool } from '../toolbox/engine';
import { ActionError, registerAction } from './registry';
import { resolveOne } from './resolve';

const CHAT_TOOLS = [
  'points-along-lines',
  'split-lines',
  'parallel-lines',
  'lines-to-areas',
  'areas-to-lines',
  'symmetric-difference',
  'triangulation',
  'concave-hull',
] as const satisfies readonly ToolId[];

const needsDistance = (tool: ToolId) => TOOLS[tool].params.includes('distance');

const TOOL_GUIDE = CHAT_TOOLS.map((tool) => `${tool} is ${TOOLS[tool].label}`).join(', ');
const DISTANCE_GUIDE = CHAT_TOOLS.filter(needsDistance)
  .map((tool) => `${tool}: ${TOOLS[tool].distanceLabel ?? 'Distance (m)'}`)
  .join(', ');

registerAction({
  name: 'toolbox.run',
  description:
    'Run a Geoprocessing tool on a vector layer of the map and add the result as a new layer. Use it for points every so many metres along lines, cutting lines into pieces, parallel lines, lines to areas and back, the symmetric difference of two layers, triangles between points and a concave hull.',
  parameters: {
    tool: {
      type: 'string',
      description: `Which tool. ${TOOL_GUIDE}.`,
      enum: CHAT_TOOLS,
      required: true,
    },
    layer: { type: 'string', description: 'Id or name of the input layer.', required: true },
    second_layer: {
      type: 'string',
      description: 'Id or name of the second layer, for symmetric-difference only.',
    },
    distance: {
      type: 'number',
      description: `Metres on the ground, required by these tools. ${DISTANCE_GUIDE}. ${TOOLS['parallel-lines'].hint}`,
    },
    layer_name: { type: 'string', description: "Name for the new layer, the tool's name by default." },
  },
  run: async (args) => {
    const tool = args.tool as (typeof CHAT_TOOLS)[number];
    const spec = TOOLS[tool];
    if (needsDistance(tool) && args.distance === undefined) {
      throw new ActionError(`${tool} needs a distance in metres`);
    }
    if (spec.second && args.second_layer === undefined) {
      throw new ActionError(`${tool} needs a second_layer`);
    }
    const sources = currentGeoJsonSources();
    const input = resolveOne('layer', args.layer as string, sources);
    const second = spec.second ? resolveOne('layer', args.second_layer as string, sources) : null;
    if (input.geojson.features.length === 0) throw new ActionError(`${input.name} has no features`);

    const output = await runTool(
      tool,
      { a: input.geojson, b: second?.geojson ?? null },
      {
        ...DEFAULT_PARAMS,
        extent: null,
        distance: (args.distance as number | undefined) ?? DEFAULT_PARAMS.distance,
      },
    );
    if (output.kind !== 'features') throw new Error(`${tool} gave no features`);
    const { features } = output.geojson;
    const warning = output.warning ? ` ${output.warning}` : '';
    if (features.length === 0) {
      return { text: `${spec.label} of ${input.name} is empty, so no layer was added.${warning}` };
    }
    const name = (args.layer_name as string | undefined) ?? spec.label;
    useAgentLayerStore
      .getState()
      .addLayer({ id: randomUuid(), name, color: RESULT_COLOR, geojson: output.geojson });
    return {
      text: `${spec.label} of ${input.name}: added ${features.length} features as "${name}".${warning}`,
    };
  },
});
