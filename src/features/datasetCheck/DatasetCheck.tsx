import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  NumberInput,
  ScrollArea,
  Select,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { IconChecklist, IconTool } from '@tabler/icons-react';
import {
  MAX_BRANCH_FEATURES,
  branchFeatureCollection,
  type BranchFeature,
  type NamedRecord,
} from '../../lib/branchFeatures';
import { flyToBounds } from '../../lib/flyToBounds';
import { addGeoJsonLayer, removeGeoJsonLayer } from '../../lib/mapLayers';
import { runTool } from '../../toolbox/engine';
import { refreshDrawnBranch } from '../scenario/branchLayer';
import { DEFAULT_PARAMS } from '../../toolbox/catalog';
import { areasToLines } from '../../toolbox/multipart';
import { bboxOf } from '../../toolbox/projection';
import {
  DATASET_CHECKS,
  checksFor,
  computeColumns,
  fetchBatchRules,
  fetchQualityReport,
  findRuleErrors,
  repairBrokenShapes,
  runCheck,
  shapeFamily,
  utmCodeAround,
  type AttributeRule,
  type CheckId,
  type QualityReport,
} from './datasetChecks';
import { placesCollection, placesOf, type Findings, type Place } from './places';

const PANEL_COLOR = 'teal';
const PLACES_COLOR = '#ff6b6b';
const PLACES_LISTED = 100;
const DEFAULT_NARROWEST_METERS = 0.02;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function counted(count: number, noun: string): string {
  return `${count.toLocaleString('en')} ${noun}${count === 1 ? '' : 's'}`;
}

function placesLayerId(branchId: string): string {
  return `dataset-check-${branchId}`;
}

function zoomTo({ geometry }: Place): void {
  if (!geometry) return;
  const feature: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry };
  flyToBounds(bboxOf([{ type: 'FeatureCollection', features: [feature] }]));
}

function outlineOf(geometry: GeoJSON.Geometry): GeoJSON.Geometry {
  if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') return geometry;
  const area: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry };
  // maplibre draws nothing for a ring that crosses itself into two halves of the same size
  return areasToLines({ type: 'FeatureCollection', features: [area] }).features[0].geometry;
}

async function brokenShapes(features: BranchFeature[]): Promise<Place[]> {
  const drawn = features.filter((feature) => feature.geometry);
  if (drawn.length === 0) return [];
  const output = await runTool(
    'validate',
    { a: branchFeatureCollection(drawn), b: null },
    { ...DEFAULT_PARAMS, extent: null },
  );
  if (output.kind !== 'report') return [];
  const places = await placesOf(
    output.report.invalid.flatMap(({ feature, issues }) =>
      issues
        // PostGIS calls a repeated vertex valid
        .filter(({ kind }) => kind !== 'duplicate_vertices')
        .map(({ kind, message: problem }) => ({
          feature_id: drawn[feature].id,
          field: null,
          rule: kind,
          message: problem,
        })),
    ),
    features,
  );
  return places.map((place) => ({ ...place, geometry: place.geometry && outlineOf(place.geometry) }));
}

function FindingsList({ title, places }: Findings) {
  return (
    <Stack gap={2} data-testid="dataset-check-findings">
      <Text size="xs" fw={500} c={places.length > 0 ? 'orange' : PANEL_COLOR}>
        {title}: {places.length === 0 ? 'none' : places.length}
      </Text>
      {places.length > 0 && (
        <ScrollArea.Autosize mah={120}>
          {places.slice(0, PLACES_LISTED).map((place) => (
            <UnstyledButton
              key={place.id}
              display="block"
              disabled={!place.geometry}
              onClick={() => zoomTo(place)}
            >
              <Text size="xs" c="dimmed">
                {place.label}: {place.message}
              </Text>
            </UnstyledButton>
          ))}
          {places.length > PLACES_LISTED && (
            <Text size="xs" c="dimmed">
              and {places.length - PLACES_LISTED} more on the map
            </Text>
          )}
        </ScrollArea.Autosize>
      )}
    </Stack>
  );
}

interface DatasetCheckProps {
  dataset: NamedRecord;
  datasets: NamedRecord[];
  branchId: string;
  features: BranchFeature[];
  /** the branch has more features than the editor loads */
  isTruncated: boolean;
  hasUncommittedEdits: boolean;
  onBranchWritten: () => void;
}

export function DatasetCheck({
  dataset,
  datasets,
  branchId,
  features,
  isTruncated,
  hasUncommittedEdits,
  onBranchWritten,
}: DatasetCheckProps) {
  const family = shapeFamily(features);
  const offered = family ? checksFor(family) : [];
  const [picked, setPicked] = useState<CheckId[]>([]);
  const [coveringId, setCoveringId] = useState<string | null>(null);
  const [narrowest, setNarrowest] = useState(DEFAULT_NARROWEST_METERS);
  const [rules, setRules] = useState<AttributeRule[]>([]);
  const [findings, setFindings] = useState<Findings[]>([]);
  const [quality, setQuality] = useState<QualityReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    setPicked(family ? checksFor(family).filter((id) => !DATASET_CHECKS[id].covering) : []);
  }, [family]);

  useEffect(() => {
    setFindings([]);
    setQuality(null);
    setDone(null);
    setError(null);
    return () => removeGeoJsonLayer(placesLayerId(branchId));
  }, [branchId]);

  useEffect(() => {
    setRules([]);
    fetchBatchRules(dataset.id).then(setRules).catch((reason) => setError(message(reason)));
  }, [dataset.id]);

  const coveringLabel = picked.map((id) => DATASET_CHECKS[id].covering).find(Boolean);

  async function run(name: string, work: () => Promise<void>) {
    setBusy(name);
    setError(null);
    setDone(null);
    try {
      await work();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(null);
    }
  }

  function show(found: Findings[]) {
    setFindings(found);
    const collection = placesCollection(found);
    if (collection.features.length === 0) {
      removeGeoJsonLayer(placesLayerId(branchId));
      return;
    }
    addGeoJsonLayer(placesLayerId(branchId), collection, {
      name: `Problems in ${dataset.name}`,
      color: PLACES_COLOR,
      opacity: 0.6,
      lineWidth: 3,
      filled: true,
      stroked: true,
    });
  }

  async function check() {
    const covering = datasets.find(({ id }) => id === coveringId);
    if (coveringLabel && !covering) throw new Error(`Pick the ${coveringLabel.toLowerCase()} first.`);
    const srid = utmCodeAround(branchFeatureCollection(features));
    const report = await fetchQualityReport(branchId);
    setQuality(report);
    const found: Findings[] = [
      { title: 'Broken shapes', places: await brokenShapes(features) },
      { title: 'Values against the dataset’s rules', places: await placesOf(report.errors, features) },
    ];
    for (const id of picked) {
      const violations = await runCheck({
        check: id,
        datasetId: dataset.id,
        branchId,
        coveringDatasetId: coveringId,
        narrowest,
        srid,
      });
      const named = violations.map((violation) => ({
        ...violation,
        message: covering
          ? violation.message.replace(`dataset ${covering.id}`, covering.name)
          : violation.message,
      }));
      found.push({ title: DATASET_CHECKS[id].label, places: await placesOf(named, features) });
    }
    show(found);
  }

  async function repair() {
    const fixed = await repairBrokenShapes(branchId);
    setQuality(null);
    show([]);
    onBranchWritten();
    await refreshDrawnBranch(branchId);
    setDone(`${counted(fixed, 'broken shape')} repaired in ${dataset.name}.`);
  }

  async function ruleErrors() {
    const nameOf = new Map(rules.map(({ id, name }) => [id, name]));
    const errors = await findRuleErrors(branchId);
    const places = await placesOf(
      errors.map((found) => ({
        feature_id: found.feature_id,
        field: null,
        rule: found.rule_id,
        message: `${nameOf.get(found.rule_id) ?? 'rule'}: ${found.message}`,
      })),
      features,
    );
    show([{ title: 'Attribute rule errors', places }]);
  }

  async function compute() {
    if (isTruncated) {
      const most = MAX_BRANCH_FEATURES.toLocaleString('en');
      throw new Error(`Columns are computed for up to ${most} features. Split the dataset by area.`);
    }
    const { updated, errors } = await computeColumns(branchId);
    if (updated > 0) {
      onBranchWritten();
      await refreshDrawnBranch(branchId);
    }
    setDone(
      `${counted(updated, 'feature')} got new values.${errors > 0 ? ` ${counted(errors, 'rule run')} failed.` : ''}`,
    );
  }

  const brokenCount = quality?.statistics.invalid_geometry_count ?? 0;
  const has = (type: AttributeRule['rule_type']) => rules.some((rule) => rule.rule_type === type);
  const canWrite = !busy && !hasUncommittedEdits;

  return (
    <Stack gap="xs">
      {offered.map((id) => (
        <Checkbox
          key={id}
          size="xs"
          label={DATASET_CHECKS[id].label}
          checked={picked.includes(id)}
          onChange={(event) => {
            const isPicked = event.currentTarget.checked;
            setPicked((before) =>
              isPicked ? offered.filter((other) => other === id || before.includes(other)) : before.filter((other) => other !== id),
            );
          }}
        />
      ))}
      {coveringLabel && (
        <Select
          size="xs"
          label={coveringLabel}
          placeholder="Pick a dataset"
          data={datasets
            .filter(({ id }) => id !== dataset.id)
            .map(({ id, name }) => ({ value: id, label: name }))}
          value={coveringId}
          onChange={setCoveringId}
        />
      )}
      {offered.length > 0 && (
        <NumberInput
          size="xs"
          label="Ignore anything narrower than (m)"
          min={0}
          step={0.01}
          value={narrowest}
          onChange={(value) => setNarrowest(Number(value))}
        />
      )}

      <Button
        size="xs"
        color={PANEL_COLOR}
        data-testid="dataset-check-run"
        leftSection={<IconChecklist size={12} />}
        loading={busy === 'check'}
        disabled={busy !== null || features.length === 0}
        onClick={() => void run('check', check)}
      >
        Check
      </Button>
      <Text size="xs" c="dimmed">
        A check changes nothing. It needs write access to the dataset.
      </Text>

      {has('validation') && (
        <Button
          size="xs"
          variant="light"
          color={PANEL_COLOR}
          data-testid="dataset-check-rule-errors"
          loading={busy === 'rules'}
          disabled={busy !== null}
          onClick={() => void run('rules', ruleErrors)}
        >
          Find attribute rule errors
        </Button>
      )}
      {has('calculation') && (
        <Button
          size="xs"
          variant="light"
          color={PANEL_COLOR}
          data-testid="dataset-check-compute"
          loading={busy === 'compute'}
          disabled={!canWrite}
          onClick={() => void run('compute', compute)}
        >
          Compute columns and save
        </Button>
      )}

      {error && (
        <Alert color="red" variant="light" p="xs">
          <Text size="xs">{error}</Text>
        </Alert>
      )}
      {done && (
        <Text size="xs" c={PANEL_COLOR} data-testid="dataset-check-done">
          {done}
        </Text>
      )}

      {findings.map((group) => (
        <FindingsList key={group.title} {...group} />
      ))}

      {brokenCount > 0 && (
        <Group gap={4}>
          <Button
            size="xs"
            variant="light"
            color="orange"
            data-testid="dataset-check-repair"
            leftSection={<IconTool size={12} />}
            loading={busy === 'repair'}
            disabled={!canWrite}
            onClick={() => void run('repair', repair)}
          >
            Repair {counted(brokenCount, 'broken shape')} and save
          </Button>
        </Group>
      )}
      {hasUncommittedEdits && (
        <Text size="xs" c="yellow">
          Commit your edits first. The check and the repair read the saved dataset.
        </Text>
      )}
    </Stack>
  );
}
