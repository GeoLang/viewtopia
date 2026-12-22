import { useState } from 'react';
import { Paper, Text, Stack, Button, Group, Badge, Select, Slider, Code, NumberInput, Alert, Checkbox, SegmentedControl, Switch } from '@mantine/core';
import { IconArrowBackUp, IconPencil } from '@tabler/icons-react';
import * as turf from '@turf/turf';
import type { PluginDefinition, PluginContext } from '../sdk';
import {
  useDrawStore,
  featuresToGeoJSON,
  type DrawnFeature,
  type SnapKinds,
  type SnapSettings,
} from '../../store/draw';
import {
  loadTopoi,
  topoiExtendLine,
  topoiOrthogonalize,
  topoiReshape,
  topoiTrimLine,
  type LineEnd,
} from '../../toolbox/topoi';

type SketchTool =
  | 'merge'
  | 'split'
  | 'offset'
  | 'smooth'
  | 'densify'
  | 'simplify'
  | 'reshape'
  | 'orthogonalize'
  | 'extend-trim'
  | 'snap';

/** GeoJSON for one drawn feature. The store's converter closes polygon rings. */
function drawnGeoJson(f: DrawnFeature) {
  return featuresToGeoJSON([f]).features[0];
}

function openCoords(geometry: GeoJSON.Geometry | null): [number, number][] {
  if (geometry?.type === 'LineString') return geometry.coordinates.map(([lng, lat]) => [lng, lat]);
  if (geometry?.type === 'Polygon') {
    return geometry.coordinates[0].slice(0, -1).map(([lng, lat]) => [lng, lat]);
  }
  throw new Error('the edited feature is neither a line nor a polygon');
}

const TOUCH_TOLERANCE_METERS = 0.01;

const EDIT_LABELS = {
  reshape: 'Reshaped',
  orthogonalize: 'Orthogonalized',
  extend: 'Extended',
  trim: 'Trimmed',
};

function editSummary(label: string, before: DrawnFeature, coords: [number, number][]): string {
  const vertexCounts = `✓ ${label}: ${before.coords.length} → ${coords.length} vertices`;
  if (before.type !== 'Polygon') return vertexCounts;
  const areaChange =
    turf.area(drawnGeoJson({ ...before, coords })) - turf.area(drawnGeoJson(before));
  return `${vertexCounts}, area ${areaChange < 0 ? '−' : '+'}${Math.abs(areaChange).toFixed(1)} m²`;
}

const SNAP_KIND_LABELS: Record<keyof SnapKinds, string> = {
  endpoint: 'Line endpoints',
  vertex: 'Vertices',
  intersection: 'Intersections',
  edge: 'Edges',
};

function saveSnapping(ctx: PluginContext, snapping: SnapSettings) {
  ctx.settings.set('snapping', snapping);
  useDrawStore.getState().setSnapping(snapping);
}

function SnapSettingsFields({ ctx }: { ctx: PluginContext }) {
  const snapping = useDrawStore((s) => s.snapping);
  const tooManySnapCandidates = useDrawStore((s) => s.tooManySnapCandidates);
  return (
    <>
      <Switch
        label="Snap while drawing"
        checked={snapping.enabled}
        onChange={(e) => saveSnapping(ctx, { ...snapping, enabled: e.currentTarget.checked })}
      />
      <NumberInput
        label="Tolerance (px)"
        defaultValue={snapping.tolerancePx}
        onChange={(v) => {
          // mantine passes '' while the field is empty
          if (typeof v === 'number') saveSnapping(ctx, { ...snapping, tolerancePx: v });
        }}
        min={1}
        max={100}
      />
      {(Object.keys(SNAP_KIND_LABELS) as (keyof SnapKinds)[]).map((kind) => (
        <Checkbox
          key={kind}
          label={SNAP_KIND_LABELS[kind]}
          checked={snapping.kinds[kind]}
          onChange={(e) =>
            saveSnapping(ctx, {
              ...snapping,
              kinds: { ...snapping.kinds, [kind]: e.currentTarget.checked },
            })
          }
        />
      ))}
      {tooManySnapCandidates && <Alert color="yellow" p="xs"><Text size="xs">Zoom in to snap</Text></Alert>}
    </>
  );
}

function pickerOptions(features: DrawnFeature[], type: DrawnFeature['type']) {
  return features
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => f.type === type)
    .map(({ f, i }) => ({ value: f.id, label: `#${i + 1} ${type} (${f.coords.length} pts)` }));
}

function AdvancedSketchingPanel({ ctx }: { ctx: PluginContext }) {
  const [tool, setTool] = useState<SketchTool>('merge');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [otherId, setOtherId] = useState<string | null>(null);
  const [offsetDist, setOffsetDist] = useState(10);
  const [densifyInterval, setDensifyInterval] = useState(10);
  const [smoothFactor, setSmoothFactor] = useState(0.5);
  const [simplifyTolerance, setSimplifyTolerance] = useState(20);
  const [angleThreshold, setAngleThreshold] = useState(15);
  const [extendOrTrim, setExtendOrTrim] = useState<'extend' | 'trim'>('extend');
  const [lineEnd, setLineEnd] = useState<LineEnd>('end');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const drawn = useDrawStore((s) => s.features);
  const undoEdit = useDrawStore((s) => s.undoEdit);
  const hasEditToUndo = useDrawStore((s) => s.editUndo.length > 0);
  const lines = pickerOptions(drawn, 'LineString');
  const polygons = drawn.filter((f) => f.type === 'Polygon');
  const target = drawn.find((f) => f.id === targetId) ?? null;
  const other = drawn.find((f) => f.id === otherId) ?? null;
  const linesAndPolygons = [...lines, ...pickerOptions(drawn, 'Polygon')];

  const needsLine = tool === 'offset' || tool === 'smooth' || tool === 'densify';
  const editsLine = needsLine || tool === 'extend-trim';
  const needsAnyFeature = tool === 'simplify' || tool === 'orthogonalize';
  const needsTwoLines = tool === 'split';

  const applyEdit = async (
    edit: keyof typeof EDIT_LABELS,
    edited: DrawnFeature,
    run: () => GeoJSON.FeatureCollection,
  ) => {
    try {
      await loadTopoi();
      const coords = openCoords(run().features[0].geometry);
      useDrawStore.getState().replaceFeature(edited.id, coords);
      setResult(editSummary(EDIT_LABELS[edit], edited, coords));
    } catch (thrown) {
      setError(thrown instanceof Error ? thrown.message : String(thrown));
    }
  };

  const handleApply = async () => {
    setResult(null);
    setError(null);

    if (tool === 'merge') {
      if (polygons.length < 2) {
        setError('Draw at least two polygons first.');
        return;
      }
      const polys = polygons.flatMap((f) => {
        const g = drawnGeoJson(f);
        return g.geometry.type === 'Polygon' ? [turf.polygon(g.geometry.coordinates)] : [];
      });
      const merged = turf.union(turf.featureCollection(polys));
      if (!merged) {
        setError('Union returned nothing.');
        return;
      }
      ctx.map.addGeoJsonLayer('sketch-merge', merged, { color: '#e67e22', filled: true, lineWidth: 2 });
      const parts = merged.geometry.type === 'MultiPolygon' ? merged.geometry.coordinates.length : 1;
      const km2 = turf.area(merged) / 1e6;
      setResult(
        `✓ Merged ${polygons.length} polygons → ${parts} part(s), ${km2.toFixed(3)} km²` +
          (parts > 1 ? '\n(the polygons do not all touch, so the union is a multi-polygon)' : ''),
      );
      return;
    }

    if (tool === 'split') {
      if (!target || !other) {
        setError('Pick a line to split and a line to split it with.');
        return;
      }
      if (target.id === other.id) {
        setError('Pick two different lines.');
        return;
      }
      if (target.type !== 'LineString' || other.type !== 'LineString') {
        setError('Split takes two drawn lines.');
        return;
      }
      const pieces = turf.lineSplit(
        turf.lineString(target.coords),
        turf.lineString(other.coords),
      );
      if (pieces.features.length < 2) {
        setError('The two lines do not cross, so there is nothing to split.');
        return;
      }
      ctx.map.addGeoJsonLayer('sketch-split', pieces, { color: '#e74c3c', lineWidth: 3, filled: false });
      const lengths = pieces.features.map((p) => turf.length(p, { units: 'meters' }).toFixed(1));
      setResult(`✓ Split into ${pieces.features.length} pieces: ${lengths.join(' m, ')} m`);
      return;
    }

    if (!target) {
      setError('Pick a drawn feature first.');
      return;
    }
    // the picker keeps its value across tool switches, so re-check the type
    if (editsLine && target.type !== 'LineString') {
      setError('This tool takes a drawn line.');
      return;
    }

    if (tool === 'orthogonalize') {
      await applyEdit('orthogonalize', target, () =>
        topoiOrthogonalize(featuresToGeoJSON([target]), angleThreshold),
      );
      return;
    }

    if (tool === 'reshape' || tool === 'extend-trim') {
      if (!other || other.id === target.id) {
        setError('Pick two different features.');
        return;
      }
      const targetCollection = featuresToGeoJSON([target]);
      const otherCollection = featuresToGeoJSON([other]);
      if (tool === 'reshape') {
        if (other.type !== 'LineString') {
          setError('Reshape takes a drawn line to reshape with.');
          return;
        }
        await applyEdit('reshape', target, () =>
          topoiReshape(targetCollection, otherCollection, TOUCH_TOLERANCE_METERS),
        );
        return;
      }
      const run = extendOrTrim === 'extend' ? topoiExtendLine : topoiTrimLine;
      await applyEdit(extendOrTrim, target, () =>
        run(targetCollection, lineEnd, otherCollection, TOUCH_TOLERANCE_METERS),
      );
      return;
    }

    switch (tool) {
      case 'offset': {
        const line = turf.lineString(target.coords);
        const offsetLine = turf.lineOffset(line, offsetDist, { units: 'meters' });
        ctx.map.addGeoJsonLayer('sketch-offset', offsetLine, { color: '#e74c3c', lineWidth: 2, filled: false });
        setResult(`✓ Parallel offset at ${offsetDist} m of the ${target.coords.length}-vertex line`);
        break;
      }
      case 'smooth': {
        // bezier spline through the drawn vertices
        const smoothed = turf.bezierSpline(turf.lineString(target.coords), {
          resolution: 10000,
          sharpness: smoothFactor,
        });
        ctx.map.addGeoJsonLayer('sketch-smooth', smoothed, { color: '#2ecc71', lineWidth: 2, filled: false });
        setResult(`✓ Smoothed with sharpness ${smoothFactor.toFixed(2)} → ${smoothed.geometry.coordinates.length} vertices`);
        break;
      }
      case 'densify': {
        const line = turf.lineString(target.coords);
        // add a vertex every N meters along the line, keeping the end point
        const length = turf.length(line, { units: 'meters' });
        const points: number[][] = [];
        for (let d = 0; d < length; d += densifyInterval) {
          points.push(turf.along(line, d, { units: 'meters' }).geometry.coordinates);
        }
        points.push(target.coords[target.coords.length - 1]);
        const densified = turf.lineString(points);
        ctx.map.addGeoJsonLayer('sketch-densify', densified, { color: '#9b59b6', lineWidth: 2, filled: false });
        setResult(`✓ Densified: ${target.coords.length} → ${points.length} vertices (every ${densifyInterval} m)`);
        break;
      }
      case 'simplify': {
        const feature = drawnGeoJson(target);
        if (feature.geometry.type === 'Point') {
          setError('Simplify needs a line or a polygon.');
          return;
        }
        // turf tolerance is in degrees, the input is meters
        const simplified = turf.simplify(feature, {
          tolerance: simplifyTolerance / 111_320,
          highQuality: true,
        });
        const before = target.coords.length;
        const geom = simplified.geometry;
        const after =
          geom.type === 'Polygon' ? geom.coordinates[0].length : geom.type === 'LineString' ? geom.coordinates.length : 0;
        ctx.map.addGeoJsonLayer('sketch-simplify', simplified, {
          color: '#f1c40f',
          lineWidth: 2,
          filled: geom.type === 'Polygon',
        });
        setResult(`✓ Simplified at ${simplifyTolerance} m: ${before} → ${after} vertices`);
        break;
      }
    }
  };

  return (
    <Paper p="md" withBorder style={{ width: 360 }}>
      <Stack gap="sm">
        <Group justify="space-between">
          <Text fw={600} size="lg">Advanced Sketching</Text>
          <Badge size="sm" color="pink">Edit</Badge>
        </Group>

        <Text size="xs" c="dimmed">
          Works on the features from the draw tool: {drawn.length} drawn ({polygons.length} polygons, {lines.length} lines).
        </Text>

        <Select
          label="Tool"
          data={[
            { group: 'Topology', items: [
              { value: 'merge', label: '🔗 Merge Polygons (union)' },
              { value: 'split', label: '✂️ Split Line by Line' },
              { value: 'reshape', label: '✏️ Reshape Boundary' },
              { value: 'extend-trim', label: '↔️ Extend / Trim' },
            ]},
            { group: 'Geometry', items: [
              { value: 'offset', label: '↕️ Parallel Offset' },
              { value: 'smooth', label: '〰️ Smooth (Bezier)' },
              { value: 'densify', label: '••• Densify Vertices' },
              { value: 'simplify', label: '📐 Simplify (Douglas-Peucker)' },
              { value: 'orthogonalize', label: '⊾ Orthogonalize (90°)' },
            ]},
            { group: 'Snapping', items: [
              { value: 'snap', label: '🧲 Configure Snapping' },
            ]},
          ]}
          value={tool}
          onChange={(v) => setTool((v || 'merge') as SketchTool)}
        />

        {tool === 'merge' && (
          <Text size="xs" c="dimmed">Unions all {polygons.length} drawn polygons.</Text>
        )}

        {(needsLine || needsTwoLines) && (
          <Select
            label={needsTwoLines ? 'Line to split' : 'Line'}
            data={lines}
            value={targetId}
            onChange={setTargetId}
            placeholder={lines.length ? 'Pick a drawn line' : 'Draw a line first'}
          />
        )}

        {needsTwoLines && (
          <Select
            label="Split with line"
            data={lines}
            value={otherId}
            onChange={setOtherId}
            placeholder={lines.length ? 'Pick a drawn line' : 'Draw a line first'}
          />
        )}

        {tool === 'reshape' && (
          <>
            <Select
              label="Feature to reshape"
              data={linesAndPolygons}
              value={targetId}
              onChange={setTargetId}
              placeholder={linesAndPolygons.length ? 'Pick a line or polygon' : 'Draw something first'}
            />
            <Select
              label="Reshape with line"
              data={lines}
              value={otherId}
              onChange={setOtherId}
              placeholder={lines.length ? 'Pick a drawn line' : 'Draw a line first'}
            />
          </>
        )}

        {tool === 'extend-trim' && (
          <>
            <Select
              label="Line to edit"
              data={lines}
              value={targetId}
              onChange={setTargetId}
              placeholder={lines.length ? 'Pick a drawn line' : 'Draw a line first'}
            />
            <Select
              label="Target"
              data={linesAndPolygons}
              value={otherId}
              onChange={setOtherId}
              placeholder={linesAndPolygons.length ? 'Pick a line or polygon' : 'Draw something first'}
            />
            <SegmentedControl
              aria-label="Extend or trim"
              data={[
                { value: 'extend', label: 'Extend' },
                { value: 'trim', label: 'Trim' },
              ]}
              value={extendOrTrim}
              onChange={(v) => setExtendOrTrim(v as 'extend' | 'trim')}
            />
            <SegmentedControl
              aria-label="Line end"
              data={[
                { value: 'start', label: 'Start' },
                { value: 'end', label: 'End' },
              ]}
              value={lineEnd}
              onChange={(v) => setLineEnd(v as LineEnd)}
            />
          </>
        )}

        {tool === 'snap' && <SnapSettingsFields ctx={ctx} />}

        {needsAnyFeature && (
          <Select
            label="Feature"
            data={linesAndPolygons}
            value={targetId}
            onChange={setTargetId}
            placeholder={drawn.length ? 'Pick a drawn feature' : 'Draw something first'}
          />
        )}

        {tool === 'offset' && (
          <NumberInput label="Offset Distance (m)" value={offsetDist} onChange={(v) => setOffsetDist(Number(v))} min={1} max={1000} />
        )}

        {tool === 'smooth' && (
          <>
            <Text size="xs" c="dimmed">Smoothness: {smoothFactor.toFixed(2)}</Text>
            <Slider value={smoothFactor} onChange={setSmoothFactor} min={0.1} max={1} step={0.05} />
          </>
        )}

        {tool === 'densify' && (
          <NumberInput label="Vertex Interval (m)" value={densifyInterval} onChange={(v) => setDensifyInterval(Number(v))} min={1} max={1000} />
        )}

        {tool === 'simplify' && (
          <NumberInput label="Tolerance (m)" value={simplifyTolerance} onChange={(v) => setSimplifyTolerance(Number(v))} min={1} max={10000} />
        )}

        {tool === 'orthogonalize' && (
          <NumberInput label="Angle threshold (°)" value={angleThreshold} onChange={(v) => setAngleThreshold(Number(v))} min={1} max={45} />
        )}

        {tool !== 'snap' && (
          <Button
            leftSection={<IconPencil size={14} />}
            onClick={() => void handleApply()}
            fullWidth
            color="pink"
          >
            Apply Tool
          </Button>
        )}

        {hasEditToUndo && (
          <Button
            leftSection={<IconArrowBackUp size={14} />}
            onClick={() => {
              undoEdit();
              setResult(null);
            }}
            variant="light"
            color="gray"
            fullWidth
          >
            Undo last edit
          </Button>
        )}

        {error && <Alert color="yellow" p="xs"><Text size="xs">{error}</Text></Alert>}
        {result && <Code block>{result}</Code>}
      </Stack>
    </Paper>
  );
}

const plugin: PluginDefinition = {
  id: 'sketching',
  name: 'Advanced Sketching',
  description:
    'Edits on drawn features: merge, split, reshape, extend/trim, offset, smooth, densify, simplify, orthogonalize, and snapping while drawing',
  version: '1.0.0',
  author: 'TileTopia-HQ',
  icon: <IconPencil size={14} />,
  Panel: AdvancedSketchingPanel,
};

export default plugin;
