/**
 * ToolboxPanel — vector geoprocessing in the browser, computed by topoi over
 * wasm in a worker (engine.ts). The tool list, the inputs each tool reads and
 * the parameter fields it shows all come from catalog.ts, and every run goes
 * through runTool, so a single run and a batch step take the same path.
 *
 * Every distance, tolerance and cell size is meters: the ops run in a local
 * equirectangular frame centred on their inputs (projection.ts), and a result
 * whose frame is over 1% off comes with a warning.
 */
import { useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Divider,
  Group,
  MultiSelect,
  NumberInput,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconMap, IconPlayerPlay, IconVectorTriangle, IconX } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../components/PanelCard';
import {
  DEFAULT_PARAMS,
  RESULT_COLOR,
  TOOLS,
  TOOL_GROUPS,
  toolsInGroup,
  type ParamKey,
  type ToolId,
} from './catalog';
import { runTool, type ToolOutput, type ToolParams } from './engine';
import { shadeColumns } from './shadeColumns';
import { StatisticsFields } from './StatisticsFields';
import { StatisticsReportView } from './StatisticsReportView';
import { bboxOf, frameFor, projectBbox, type Bbox } from './projection';
import type { JoinPredicate } from './topoi';
import { applySymbology, columnSymbology } from '../features/symbology/symbology';
import { propertyKeys, useGeoJsonSources } from '../lib/geojsonSources';
import { useAgentLayerStore, type AgentLayer } from '../store/agentLayers';
import { useColumnLabels } from '../store/datasetSchemas';
import { getViewBounds } from '../lib/viewBounds';
import { randomUuid } from '../lib/randomUuid';

type Fc = GeoJSON.FeatureCollection;

/** the run parameters as the form holds them: an extent is typed as text */
interface RawParams extends Omit<ToolParams, 'extent'> {
  extentText: string;
}

interface Step {
  id: string;
  tool: ToolId;
  /** a source id, 'last', or 'step:<index>'; several only for a multi-input tool */
  from: string[];
  second: string | null;
  params: RawParams;
}

const MAX_GRID_CELLS = 200000;

const UNSHADED_COLOR = '#9ca3af';

function concat(fcs: Fc[]): Fc {
  return { type: 'FeatureCollection', features: fcs.flatMap((fc) => fc.features) };
}

function parseExtent(text: string): Bbox | null {
  const parts = text.split(',').map((v) => Number(v.trim()));
  if (parts.length !== 4 || !parts.every(Number.isFinite)) return null;
  return parts as Bbox;
}

function viewBbox(): Bbox {
  const b = getViewBounds();
  return [b.west, b.south, b.east, b.north];
}

// metre cells over a continent-wide view would run into the billions and hang
// the tab, so the count is checked before the worker ever sees it
function checkGrid(tool: ToolId, extent: Bbox, cellSize: number): void {
  if (tool !== 'grid-square' && tool !== 'grid-hex') return;
  if (cellSize <= 0) throw new Error('the cell size must be greater than zero');
  const [minX, minY, maxX, maxY] = projectBbox(extent, frameFor(extent));
  const cells = ((maxX - minX) / cellSize) * ((maxY - minY) / cellSize);
  if (cells > MAX_GRID_CELLS) {
    throw new Error(`that extent needs ${Math.round(cells)} cells, raise the cell size`);
  }
}

const message = (err: unknown) => (err instanceof Error ? err.message : 'the tool failed');

export function ToolboxPanel({ onClose }: { onClose: () => void }) {
  const [tool, setTool] = useState<ToolId>('buffer');
  const [from, setFrom] = useState<string[]>([]);
  const [second, setSecond] = useState<string | null>(null);
  const [params, setParams] = useState<RawParams>({ ...DEFAULT_PARAMS, extentText: '' });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ tool: ToolId; output: ToolOutput } | null>(null);
  const [shadeColumn, setShadeColumn] = useState<string | null>(null);
  /** what the last run read, so a validate report can be handed to make-valid */
  const [lastInput, setLastInput] = useState<Fc | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [outputs, setOutputs] = useState<ToolOutput[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  const sources = useGeoJsonSources();
  const addLayer = useAgentLayerStore((s) => s.addLayer);
  const { columnOptions } = useColumnLabels();

  const spec = TOOLS[tool];
  const has = (key: ParamKey) => spec.params.includes(key);
  const set = (patch: Partial<RawParams>) => setParams((p) => ({ ...p, ...patch }));

  /** sources plus the outputs of the steps before `upto` */
  const refOptions = (upto: number) => [
    ...sources.map((s) => ({ value: s.id, label: s.name })),
    ...steps.slice(0, upto).map((_, i) => ({ value: `step:${i}`, label: `Step ${i + 1} output` })),
  ];
  const inputData = [
    ...refOptions(steps.length),
    ...(result?.output.kind === 'features' ? [{ value: 'last', label: 'Last result' }] : []),
  ];

  function availableFc(ref: string | undefined): Fc | null {
    if (!ref) return null;
    const output = ref.startsWith('step:')
      ? outputs[Number(ref.slice('step:'.length))]
      : ref === 'last'
        ? result?.output
        : null;
    if (output) return output.kind === 'features' ? output.geojson : null;
    return sources.find((source) => source.id === ref)?.geojson ?? null;
  }

  function sourceFc(ref: string, prior: ToolOutput[]): Fc {
    if (ref.startsWith('step:')) {
      const i = Number(ref.slice('step:'.length));
      const out = prior[i];
      if (!out) throw new Error(`step ${i + 1} has not run yet`);
      if (out.kind !== 'features') throw new Error(`step ${i + 1} produced a report, not features`);
      return out.geojson;
    }
    if (ref === 'last') {
      if (result?.output.kind !== 'features') throw new Error('there is no last result to read');
      return result.output.geojson;
    }
    const source = sources.find((s) => s.id === ref);
    if (!source) throw new Error('that layer is no longer on the map');
    return source.geojson;
  }

  async function execute(
    step: Omit<Step, 'id'>,
    prior: ToolOutput[],
  ): Promise<{ a: Fc | null; output: ToolOutput }> {
    const s = TOOLS[step.tool];
    const a =
      s.noInput || step.from.length === 0
        ? null
        : concat(step.from.map((ref) => sourceFc(ref, prior)));
    if (a && a.features.length === 0) throw new Error('the input layer has no features');
    const b = step.second ? sourceFc(step.second, prior) : null;
    const extent = !s.params.includes('extent')
      ? null
      : (parseExtent(step.params.extentText) ??
        (s.extentFrom === 'input' && a ? bboxOf([a]) : viewBbox()));
    if (extent) checkGrid(step.tool, extent, step.params.cellSize);
    return { a, output: await runTool(step.tool, { a, b }, { ...step.params, extent }) };
  }

  async function handleRun() {
    setRunning(true);
    setError(null);
    try {
      const { a, output } = await execute({ tool, from, second, params }, outputs);
      setResult({ tool, output });
      setShadeColumn(shadeColumns(tool, output)[0] ?? null);
      setLastInput(a);
    } catch (err) {
      setError(message(err));
    } finally {
      setRunning(false);
    }
  }

  async function handleMakeValid() {
    if (!lastInput) return;
    setRunning(true);
    setError(null);
    try {
      const output = await runTool('make-valid', { a: lastInput, b: null }, { ...params, extent: null });
      setResult({ tool: 'make-valid', output });
      setShadeColumn(null);
    } catch (err) {
      setError(message(err));
    } finally {
      setRunning(false);
    }
  }

  async function runBatch() {
    setBatchRunning(true);
    setBatchError(null);
    setOutputs([]);
    const done: ToolOutput[] = [];
    for (const [i, step] of steps.entries()) {
      try {
        done.push((await execute(step, done)).output);
      } catch (err) {
        setBatchError(`step ${i + 1} (${TOOLS[step.tool].label}) failed: ${message(err)}`);
        break;
      }
    }
    setOutputs(done);
    setBatchRunning(false);
  }

  function addStep() {
    setSteps((prev) => [
      ...prev,
      {
        id: randomUuid(),
        tool,
        from: prev.length > 0 ? [`step:${prev.length - 1}`] : from,
        second,
        params,
      },
    ]);
  }

  function removeStep(index: number) {
    // the refs after the dropped step move down with it, so a step never
    // silently reads the output of a different one
    const shift = (ref: string): string | null => {
      if (!ref.startsWith('step:')) return ref;
      const j = Number(ref.slice('step:'.length));
      if (j === index) return null;
      return j > index ? `step:${j - 1}` : ref;
    };
    setSteps((prev) =>
      prev
        .filter((_, i) => i !== index)
        .map((step) => ({
          ...step,
          from: step.from.map(shift).filter((ref): ref is string => ref !== null),
          second: step.second ? shift(step.second) : null,
        })),
    );
    setOutputs([]);
    setBatchError(null);
  }

  function setStepFrom(index: number, next: string[]) {
    setSteps((prev) => prev.map((step, i) => (i === index ? { ...step, from: next } : step)));
  }

  function addAsLayer(id: ToolId, output: ToolOutput, column: string | null) {
    if (output.kind !== 'features') return;
    const layer: AgentLayer = {
      id: randomUuid(),
      name: TOOLS[id].label,
      color: column ? UNSHADED_COLOR : RESULT_COLOR,
      geojson: output.geojson,
    };
    const shading = column ? columnSymbology(layer, column) : null;
    addLayer(
      shading && 'symbology' in shading ? applySymbology(layer, shading.symbology) : layer,
    );
  }

  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)">
      <PanelHeader
        icon={<IconVectorTriangle size={16} />}
        title="Geoprocessing"
        onClose={onClose}
      />

      <Stack gap="xs" flex={1} style={{ overflowY: 'auto' }}>
        <Select
          label="Tool"
          size="xs"
          data={TOOL_GROUPS.map((group) => ({
            group,
            items: toolsInGroup(group).map(({ id, label }) => ({ value: id, label })),
          }))}
          value={tool}
          // the result outlives the switch: picking the next tool is how a run
          // gets chained onto the last one
          onChange={(v) => {
            setTool((v as ToolId) ?? 'buffer');
            setError(null);
          }}
        />

        {sources.length === 0 && (
          <Text size="xs" c="dimmed">
            Draw or load features first — there is nothing to process yet.
          </Text>
        )}

        {!spec.noInput &&
          (spec.multi ? (
            <MultiSelect
              label="Input layers"
              size="xs"
              data={inputData}
              value={from}
              onChange={setFrom}
              placeholder="pick the layers"
            />
          ) : (
            <Select
              label="Input layer"
              size="xs"
              data={inputData}
              value={from[0] ?? null}
              onChange={(v) => setFrom(v ? [v] : [])}
              placeholder="pick a layer"
            />
          ))}

        {spec.second && (
          <Select
            label={spec.second}
            size="xs"
            data={inputData}
            value={second}
            onChange={setSecond}
            placeholder="pick a layer"
            clearable={spec.isSecondOptional}
          />
        )}

        <Group gap={8}>
          {has('distance') && (
            <NumberInput
              label={spec.distanceLabel ?? 'Distance (m)'}
              size="xs"
              w={spec.distanceLabel ? 190 : 100}
              value={params.distance}
              onChange={(v) => set({ distance: Number(v) })}
            />
          )}
          {has('corners') && (
            <Select
              label="Corners"
              size="xs"
              w={100}
              data={[
                { value: 'round', label: 'Round' },
                { value: 'square', label: 'Square' },
              ]}
              value={params.corners}
              onChange={(corners) => set({ corners: corners as RawParams['corners'] })}
              allowDeselect={false}
            />
          )}
          {has('segments') && params.corners === 'round' && (
            <NumberInput
              label="Segments"
              size="xs"
              w={90}
              min={1}
              max={64}
              value={params.segments}
              onChange={(v) => set({ segments: Number(v) })}
            />
          )}
          {has('tolerance') && (
            <NumberInput
              label="Tolerance (m)"
              size="xs"
              w={110}
              min={0}
              value={params.tolerance}
              onChange={(v) => set({ tolerance: Number(v) })}
            />
          )}
          {has('cellSize') && (
            <NumberInput
              label="Cell size (m)"
              size="xs"
              w={110}
              min={1}
              value={params.cellSize}
              onChange={(v) => set({ cellSize: Number(v) })}
            />
          )}
          {has('snapDistance') && (
            <NumberInput
              label="Snap distance (m)"
              size="xs"
              w={130}
              min={0}
              value={params.snapDistance}
              onChange={(v) => set({ snapDistance: Number(v) })}
            />
          )}
          {has('looseEnd') && (
            <NumberInput
              label="Loose ends under (m)"
              size="xs"
              w={150}
              min={0}
              value={params.looseEnd}
              onChange={(v) => set({ looseEnd: Number(v) })}
            />
          )}
          {has('largestHole') && (
            <NumberInput
              label="Holes up to (m²)"
              size="xs"
              w={130}
              min={0}
              value={params.largestHole}
              onChange={(v) => set({ largestHole: Number(v) })}
            />
          )}
        </Group>

        {has('cutCrossings') && (
          <Checkbox
            label="Cut lines where they cross"
            size="xs"
            checked={params.cutCrossings}
            onChange={(event) => set({ cutCrossings: event.currentTarget.checked })}
          />
        )}

        {has('field') && (
          <Select
            label="Field"
            size="xs"
            data={columnOptions(propertyKeys(sources.find((s) => s.id === from[0])))}
            value={params.field || null}
            onChange={(v) => set({ field: v ?? '' })}
            placeholder="every feature into one"
            clearable
          />
        )}

        {has('predicate') && (
          <Select
            label="Predicate"
            size="xs"
            data={['intersects', 'within', 'nearest']}
            value={params.predicate}
            onChange={(v) => set({ predicate: (v as JoinPredicate) ?? 'intersects' })}
          />
        )}

        {has('prefix') && (
          <TextInput
            label="Property prefix"
            size="xs"
            value={params.prefix}
            onChange={(e) => set({ prefix: e.currentTarget.value })}
          />
        )}

        {spec.group === 'Statistics' && (
          <StatisticsFields
            input={availableFc(from[0])}
            shown={spec.params}
            params={params}
            onChange={set}
          />
        )}

        {has('extent') && (
          <Group gap={8} align="flex-end" wrap="nowrap">
            <TextInput
              label="Extent (w,s,e,n)"
              size="xs"
              style={{ flex: 1 }}
              placeholder={spec.extentFrom === 'input' ? 'the input bounds' : 'the current view'}
              value={params.extentText}
              onChange={(e) => set({ extentText: e.currentTarget.value })}
            />
            <Button
              size="xs"
              variant="default"
              onClick={() => set({ extentText: viewBbox().map((v) => v.toFixed(4)).join(',') })}
            >
              View
            </Button>
          </Group>
        )}

        {spec.hint && (
          <Text size="xs" c="dimmed">
            {spec.hint}
          </Text>
        )}

        <Group gap={8} wrap="nowrap">
          <Button
            size="xs"
            style={{ flex: 1 }}
            leftSection={<IconPlayerPlay size={14} />}
            onClick={handleRun}
            loading={running}
          >
            Run tool
          </Button>
          <Button size="xs" variant="default" onClick={addStep}>
            Add step
          </Button>
        </Group>

        {error && (
          <Alert color="red" variant="light" p="xs">
            <Text size="xs">{error}</Text>
          </Alert>
        )}

        {result?.output.kind === 'features' && (
          <Paper p="xs" withBorder bg="var(--mantine-color-dark-8)">
            <Text size="xs" fw={500} c="white">
              {TOOLS[result.tool].label}: {result.output.geojson.features.length} features
            </Text>
            {result.output.warning && (
              <Text size="xs" c="yellow">
                {result.output.warning}
              </Text>
            )}
            {result.output.repairs?.map(({ label, count }) => (
              <Text key={label} size="xs" c={count === 0 ? 'dimmed' : undefined}>
                {label}: {count}
              </Text>
            ))}
            {result.output.statistics && (
              <StatisticsReportView report={result.output.statistics.report} />
            )}
            {shadeColumn && (
              <Select
                label="Shade by"
                size="xs"
                data={shadeColumns(result.tool, result.output)}
                value={shadeColumn}
                onChange={setShadeColumn}
                allowDeselect={false}
              />
            )}
            <Button
              size="xs"
              mt={6}
              variant="light"
              color="violet"
              leftSection={<IconMap size={14} />}
              onClick={() => addAsLayer(result.tool, result.output, shadeColumn)}
            >
              Add as layer
            </Button>
          </Paper>
        )}

        {result?.output.kind === 'report' && (
          <Paper p="xs" withBorder bg="var(--mantine-color-dark-8)">
            {result.output.report.valid ? (
              <Text size="xs" c="teal">
                Every feature is valid.
              </Text>
            ) : (
              <>
                <Text size="xs" fw={500} c="white" mb={4}>
                  {result.output.report.invalid.length} invalid features
                </Text>
                <Stack gap={2}>
                  {result.output.report.invalid.map((row) => (
                    <Text key={row.feature} size="xs" c="dimmed">
                      Feature {row.feature + 1}: {row.issues.map((i) => i.message).join('; ')}
                    </Text>
                  ))}
                </Stack>
                <Button
                  size="xs"
                  mt={6}
                  variant="light"
                  color="orange"
                  onClick={handleMakeValid}
                  loading={running}
                >
                  Make valid
                </Button>
              </>
            )}
          </Paper>
        )}

        <Divider label="Batch" labelPosition="center" />

        {steps.length === 0 ? (
          <Text size="xs" c="dimmed">
            Add step queues the tool as configured, then each step can read the one before it.
          </Text>
        ) : (
          <>
            {steps.map((step, i) => {
              const out = outputs[i];
              return (
                <Paper key={step.id} p={6} withBorder bg="var(--mantine-color-dark-8)">
                  <Group justify="space-between" wrap="nowrap">
                    <Text size="xs" c="white">
                      {i + 1}. {TOOLS[step.tool].label}
                    </Text>
                    <ActionIcon
                      size="sm"
                      variant="subtle"
                      color="gray"
                      title={`Remove step ${i + 1}`} aria-label={`Remove step ${i + 1}`}
                      onClick={() => removeStep(i)}
                    >
                      <IconX size={12} />
                    </ActionIcon>
                  </Group>
                  {!TOOLS[step.tool].noInput &&
                    (TOOLS[step.tool].multi ? (
                      <MultiSelect
                        aria-label={`Step ${i + 1} input`}
                        size="xs"
                        data={refOptions(i)}
                        value={step.from}
                        onChange={(v) => setStepFrom(i, v)}
                      />
                    ) : (
                      <Select
                        aria-label={`Step ${i + 1} input`}
                        size="xs"
                        data={refOptions(i)}
                        value={step.from[0] ?? null}
                        onChange={(v) => setStepFrom(i, v ? [v] : [])}
                        placeholder="pick an input"
                      />
                    ))}
                  {out?.kind === 'features' && out.warning && (
                    <Text size="xs" c="yellow">
                      {out.warning}
                    </Text>
                  )}
                  {out && (
                    <Group gap={8} mt={4}>
                      <Badge size="xs" color="green">
                        {out.kind === 'features'
                          ? `${out.geojson.features.length} features`
                          : 'report'}
                      </Badge>
                      {out.kind === 'features' && (
                        <Button
                          size="xs"
                          variant="subtle"
                          aria-label={`Add step ${i + 1} as layer`}
                          onClick={() => addAsLayer(step.tool, out, shadeColumns(step.tool, out)[0] ?? null)}
                        >
                          Add as layer
                        </Button>
                      )}
                    </Group>
                  )}
                </Paper>
              );
            })}
            <Group gap={8}>
              <Button size="xs" onClick={runBatch} loading={batchRunning}>
                Run batch
              </Button>
              <Button
                size="xs"
                variant="default"
                onClick={() => {
                  setSteps([]);
                  setOutputs([]);
                  setBatchError(null);
                }}
              >
                Clear steps
              </Button>
            </Group>
            {batchError && (
              <Alert color="red" variant="light" p="xs">
                <Text size="xs">{batchError}</Text>
              </Alert>
            )}
          </>
        )}
      </Stack>
    </PanelCard>
  );
}
