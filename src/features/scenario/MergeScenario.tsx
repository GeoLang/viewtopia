import { useEffect, useState } from 'react';
import { Alert, Button, ColorSwatch, Divider, Group, Select, Stack, Text } from '@mantine/core';
import { IconEye, IconGitMerge } from '@tabler/icons-react';
import type { NamedRecord } from '../../lib/branchFeatures';
import { flyToBounds } from '../../lib/flyToBounds';
import { bboxOf } from '../../toolbox/projection';
import { refreshDrawnBranch } from './branchLayer';
import { recomputeCompare, useScenarioCompareStore } from './compare';
import {
  PREVIEW_COLORS,
  clearMergePreview,
  conflictingValues,
  mergeScenario,
  previewMerge,
  type ConflictChoice,
  type MergeConflict,
  type MergePreview,
} from './mergePreview';

const PANEL_COLOR = 'grape';
const CONFLICTS_LISTED = 100;

const CONFLICT_TEXT: Record<MergeConflict['conflict_type'], string> = {
  delete_modify: 'deleted on one side, changed on the other',
  full_conflict: 'shape and values differ',
  geometry_conflict: 'shape differs',
  property_conflict: 'values differ',
};

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function conflictName({ feature_id: id, ours_properties, theirs_properties }: MergeConflict): string {
  const name = (theirs_properties ?? ours_properties)?.name;
  return typeof name === 'string' && name ? name : id.slice(0, 8);
}

function zoomTo({ ours_geometry, theirs_geometry }: MergeConflict): void {
  const features = [ours_geometry, theirs_geometry].flatMap((geometry) =>
    geometry ? [{ type: 'Feature' as const, properties: {}, geometry }] : [],
  );
  if (features.length > 0) flyToBounds(bboxOf([{ type: 'FeatureCollection', features }]));
}

interface ConflictProps {
  conflict: MergeConflict;
  baseName: string;
  choice: ConflictChoice | undefined;
  onChoose: (choice: ConflictChoice) => void;
}

function Conflict({ conflict, baseName, choice, onChoose }: ConflictProps) {
  const deleted = (properties: unknown) => (properties === null ? ' (deleted)' : '');
  const options = [
    { value: 'ours', label: `Keep ${baseName}${deleted(conflict.ours_properties)}` },
    { value: 'theirs', label: `Take the scenario${deleted(conflict.theirs_properties)}` },
    ...(conflict.conflict_type === 'property_conflict'
      ? [{ value: 'auto_merge', label: `Combine, ${baseName} where both changed a value` }]
      : []),
  ];
  return (
    <Stack gap={2} data-testid="scenario-merge-conflict">
      <Group gap={4} justify="space-between" wrap="nowrap">
        <Text size="xs">
          {conflictName(conflict)}: {CONFLICT_TEXT[conflict.conflict_type]}
        </Text>
        <Button size="compact-xs" variant="subtle" color="gray" onClick={() => zoomTo(conflict)}>
          Zoom
        </Button>
      </Group>
      {conflictingValues(conflict).map(({ name, base, scenario }) => (
        <Text key={name} size="xs" c="dimmed">
          {name}: {base} in {baseName}, {scenario} in the scenario
        </Text>
      ))}
      <Select
        size="xs"
        aria-label={`Choice for ${conflictName(conflict)}`}
        placeholder="Pick a side"
        data={options}
        value={choice ?? null}
        allowDeselect={false}
        onChange={(value) => value && onChoose(value as ConflictChoice)}
      />
    </Stack>
  );
}

function LegendEntry({ color, children }: { color: string; children: string }) {
  return (
    <Group gap={4} wrap="nowrap">
      <ColorSwatch size={10} color={color} />
      <Text size="xs">{children}</Text>
    </Group>
  );
}

interface MergeScenarioProps {
  base: NamedRecord;
  scenario: NamedRecord;
}

export function MergeScenario({ base, scenario }: MergeScenarioProps) {
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [choices, setChoices] = useState(new Map<string, ConflictChoice>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => () => clearMergePreview(scenario.id), [scenario.id]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await work();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  }

  async function show() {
    clearMergePreview(scenario.id);
    setPreview(null);
    setChoices(new Map());
    setPreview(await previewMerge(base.id, scenario.id));
  }

  async function merge() {
    if (!preview) return;
    await mergeScenario(preview, choices);
    clearMergePreview(scenario.id);
    setPreview(null);
    setDone(`${scenario.name} is merged into ${base.name}.`);
    if (useScenarioCompareStore.getState().compared) await recomputeCompare();
    else await refreshDrawnBranch(base.id);
  }

  const conflicts = preview?.conflicts ?? [];
  const counts = preview?.counts;
  const changeCount = counts ? counts.added + counts.changed + counts.deleted : 0;
  const chooseAll = (choice: ConflictChoice) =>
    setChoices(new Map(conflicts.map(({ feature_id }) => [feature_id, choice])));

  return (
    <Stack gap="xs">
      <Divider label="Merge" labelPosition="center" />
      <Button
        size="xs"
        variant="light"
        color={PANEL_COLOR}
        data-testid="scenario-merge-preview"
        leftSection={<IconEye size={12} />}
        disabled={busy}
        onClick={() => void run(show)}
      >
        Preview merge into {base.name}
      </Button>

      {counts && changeCount === 0 && (
        <Text size="xs" c="dimmed">
          {base.name} already has every change of {scenario.name}.
        </Text>
      )}
      {counts && changeCount > 0 && (
        <Stack gap={2} data-testid="scenario-merge-counts">
          <LegendEntry color={PREVIEW_COLORS.added}>{`${counts.added} added`}</LegendEntry>
          <LegendEntry color={PREVIEW_COLORS.changed}>{`${counts.changed} changed`}</LegendEntry>
          <LegendEntry color={PREVIEW_COLORS.deleted}>{`${counts.deleted} deleted`}</LegendEntry>
        </Stack>
      )}

      {conflicts.length > 0 && (
        <>
          <Text size="xs" c="orange">
            {conflicts.length} of them changed in {base.name} too. Pick a side for each.
          </Text>
          <LegendEntry color={PREVIEW_COLORS.base}>{`as in ${base.name}`}</LegendEntry>
          <LegendEntry color={PREVIEW_COLORS.scenario}>{`as in ${scenario.name}`}</LegendEntry>
          <Group gap={4} grow>
            <Button size="xs" variant="default" onClick={() => chooseAll('ours')}>
              All {base.name}
            </Button>
            <Button size="xs" variant="default" onClick={() => chooseAll('theirs')}>
              All scenario
            </Button>
          </Group>
          {conflicts.slice(0, CONFLICTS_LISTED).map((conflict) => (
            <Conflict
              key={conflict.feature_id}
              conflict={conflict}
              baseName={base.name}
              choice={choices.get(conflict.feature_id)}
              onChoose={(choice) =>
                setChoices((before) => new Map(before).set(conflict.feature_id, choice))
              }
            />
          ))}
          {conflicts.length > CONFLICTS_LISTED && (
            <Text size="xs" c="dimmed">
              The first {CONFLICTS_LISTED} are listed. Pick one side for all of them first, then
              change single ones here.
            </Text>
          )}
        </>
      )}

      {changeCount > 0 && (
        <Button
          size="xs"
          color={PANEL_COLOR}
          data-testid="scenario-merge"
          leftSection={<IconGitMerge size={12} />}
          disabled={busy || choices.size < conflicts.length}
          onClick={() => void run(merge)}
        >
          Merge into {base.name}
        </Button>
      )}

      {error && (
        <Alert color="red" variant="light" p="xs">
          <Text size="xs">{error}</Text>
        </Alert>
      )}
      {done && (
        <Text size="xs" c={PANEL_COLOR} data-testid="scenario-merge-done">
          {done}
        </Text>
      )}
    </Stack>
  );
}
