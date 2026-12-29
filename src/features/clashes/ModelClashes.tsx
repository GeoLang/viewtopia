import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Checkbox, ColorSwatch, Group, ScrollArea, Select, Stack, Text, UnstyledButton } from '@mantine/core';
import type { Cesium3DTileset } from 'cesium';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { saveBcfTopic } from '../coordination/api';
import { newTopic, signedInAuthor } from '../coordination/newTopic';
import { captureViewpoint, componentsOf } from '../coordination/viewpoint';
import { ClashTestEditor, canBeEdited } from './ClashTestEditor';
import {
  clashKey,
  clashSizeText,
  deleteClashTest,
  elementName,
  listClashTests,
  listClashes,
  runClashTest,
  saveClashTest,
  setClashAccepted,
  type Clash,
  type ClashModel,
  type ClashTest,
  type ListedClashTest,
} from './clashTests';
import { FIRST_COLOR, SECOND_COLOR, useClashInScene } from './useClashInScene';

const RUN_POLL_MS = 2_000;
const CLASHES_PER_PAGE = 100;

function ClashRow({ clash, chosen, onChoose }: { clash: Clash; chosen: boolean; onChoose: () => void }) {
  return (
    <UnstyledButton
      data-testid={`clash-${clashKey(clash)}`}
      onClick={onChoose}
      style={{
        padding: '2px 4px',
        borderRadius: 4,
        background: chosen ? 'var(--mantine-color-violet-9)' : undefined,
      }}
    >
      <Group gap={4} wrap="nowrap" justify="space-between">
        <Stack gap={0} style={{ minWidth: 0 }}>
          {(
            [
              [clash.first, FIRST_COLOR],
              [clash.second, SECOND_COLOR],
            ] as const
          ).map(([element, color]) => (
            <Group key={color} gap={4} wrap="nowrap">
              <ColorSwatch size={8} color={color} withShadow={false} />
              <Text size="xs" lineClamp={1} title={element.id}>
                {elementName(element)}
              </Text>
            </Group>
          ))}
          <Text size="xs" c="dimmed">
            {[clashSizeText(clash), clash.first.storey].filter(Boolean).join(', ')}
          </Text>
        </Stack>
        {clash.accepted && (
          <Badge size="xs" variant="light" color="green">
            accepted
          </Badge>
        )}
      </Group>
    </UnstyledButton>
  );
}

function topicOfClash(clash: Clash, test: ClashTest, tileset: Cesium3DTileset | undefined) {
  const viewer = getActiveCesiumViewer();
  const viewpoint = viewer && tileset ? captureViewpoint({ viewer, tileset }) : null;
  const { first, second } = clash;
  return {
    ...newTopic(signedInAuthor(), new Date().toISOString()),
    title: `${elementName(first)} and ${elementName(second)}`,
    topicType: 'Clash',
    topicStatus: 'Open',
    description: `${first.class} ${first.id} and ${second.class} ${second.id}: ${clashSizeText(clash)}, found by the clash test ${test.name}.`,
    viewpoints: viewpoint ? [{ ...viewpoint, selection: componentsOf([first.id, second.id]) }] : [],
  };
}

function ClashList({
  models,
  test,
  canEdit,
  onError,
  clearError,
}: {
  models: ClashModel[];
  test: ListedClashTest;
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const [clashes, setClashes] = useState<Clash[] | null>(null);
  const [chosen, setChosen] = useState<Clash | null>(null);
  const [showAccepted, setShowAccepted] = useState(false);
  const [shownCount, setShownCount] = useState(CLASHES_PER_PAGE);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { firstAssetId } = test;
  const firstModel = models.find(({ assetId }) => assetId === firstAssetId);
  const { secondModelMissing } = useClashInScene({
    clash: chosen,
    firstAssetId,
    secondAssetId: test.run?.secondAssetId,
    otherAssetIds: models.map(({ assetId }) => assetId),
    canShowInScene: firstModel?.tileset !== undefined,
    onError,
  });

  const readClashes = useCallback(async () => {
    setClashes(await listClashes(firstAssetId, test.id));
  }, [firstAssetId, test.id]);

  useEffect(() => {
    readClashes().catch(onError);
  }, [readClashes, onError]);

  if (!clashes) return null;
  const openCount = clashes.filter(({ accepted }) => !accepted).length;
  const listed = showAccepted ? clashes : clashes.filter(({ accepted }) => !accepted);

  const change = (work: () => Promise<void>) => {
    clearError();
    setNotice(null);
    setSaving(true);
    work()
      .catch(onError)
      .finally(() => setSaving(false));
  };

  const toggleAccepted = (clash: Clash) =>
    change(async () => {
      await setClashAccepted(firstAssetId, test.id, clash, !clash.accepted);
      setChosen(null);
      await readClashes();
    });

  const createIssue = (clash: Clash) =>
    change(async () => {
      const saved = await saveBcfTopic(firstAssetId, topicOfClash(clash, test, firstModel?.tileset));
      setNotice(`Saved ${saved.title} in the Issues tab${models.length > 1 && firstModel ? ` of ${firstModel.name}` : ''}.`);
    });

  return (
    <Stack gap={4} data-testid="clash-list">
      <Group justify="space-between">
        <Text size="xs" c="dimmed" data-testid="clash-counts">
          {openCount.toLocaleString('en')} open, {(clashes.length - openCount).toLocaleString('en')} accepted
        </Text>
        <Checkbox
          size="xs"
          label="Show accepted"
          checked={showAccepted}
          onChange={(event) => setShowAccepted(event.currentTarget.checked)}
        />
      </Group>
      <ScrollArea.Autosize mah={280}>
        <Stack gap={2}>
          {listed.slice(0, shownCount).map((clash) => (
            <ClashRow
              key={clashKey(clash)}
              clash={clash}
              chosen={chosen !== null && clashKey(chosen) === clashKey(clash)}
              onChoose={() => {
                setNotice(null);
                setChosen(clash);
              }}
            />
          ))}
          {listed.length > shownCount && (
            <Button
              size="compact-xs"
              variant="subtle"
              color="gray"
              onClick={() => setShownCount((count) => count + CLASHES_PER_PAGE)}
            >
              More clashes
            </Button>
          )}
        </Stack>
      </ScrollArea.Autosize>
      {secondModelMissing && (
        <Text size="xs" c="yellow" data-testid="clash-second-model-missing">
          {test.secondModelName ?? 'The second model'} is not on the globe in the version that was tested, so only the
          first element is coloured.
        </Text>
      )}
      {chosen && canEdit && (
        <Group gap={4}>
          <Button size="compact-xs" variant="light" color="violet" disabled={saving} onClick={() => createIssue(chosen)}>
            Create issue
          </Button>
          <Button size="compact-xs" variant="light" color="violet" disabled={saving} onClick={() => toggleAccepted(chosen)}>
            {chosen.accepted ? 'Open again' : 'Accept'}
          </Button>
        </Group>
      )}
      {notice && (
        <Text size="xs" c="dimmed" data-testid="clash-notice">
          {notice}
        </Text>
      )}
    </Stack>
  );
}

export function ModelClashes({
  models,
  canEdit,
  onError,
  clearError,
}: {
  models: ClashModel[];
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const [tests, setTests] = useState<ListedClashTest[] | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [edited, setEdited] = useState<{ test: ListedClashTest | null } | null>(null);

  const chosen = tests?.find(({ id }) => id === chosenId) ?? tests?.[0] ?? null;
  const running = chosen?.run?.status === 'IN_PROGRESS';

  const joinedIds = models.map(({ assetId }) => assetId).join(' ');
  const readTests = useCallback(async () => {
    setTests((await Promise.all(joinedIds.split(' ').map(listClashTests))).flat());
  }, [joinedIds]);

  useEffect(() => {
    readTests().catch(onError);
  }, [readTests, onError]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void readTests().catch(onError), RUN_POLL_MS);
    return () => clearInterval(timer);
  }, [running, readTests, onError]);

  const save = async (firstAssetId: string, test: ClashTest) => {
    clearError();
    await saveClashTest(firstAssetId, test);
    setChosenId(test.id);
    setEdited(null);
    await readTests();
  };

  const change = (work: Promise<void>) => {
    clearError();
    work.then(readTests).catch(onError);
  };

  if (edited) {
    return (
      <ClashTestEditor
        models={models}
        test={edited.test}
        onSave={save}
        onCancel={() => setEdited(null)}
        onError={onError}
      />
    );
  }

  return (
    <Stack gap="xs" data-testid="model-clashes">
      {tests?.length === 0 && (
        <Text size="xs" c="dimmed">
          {canEdit
            ? 'Save a clash test to find elements that overlap or lie too close together.'
            : 'No clash tests are saved.'}
        </Text>
      )}
      {tests && chosen && (
        <Select
          size="xs"
          label="Clash test"
          allowDeselect={false}
          data={tests.map(({ id, name }) => ({ value: id, label: name }))}
          value={chosen.id}
          onChange={setChosenId}
        />
      )}
      {canEdit && tests && (
        <Group gap={4}>
          {chosen && (
            <Button
              size="compact-xs"
              color="violet"
              disabled={running}
              onClick={() => change(runClashTest(chosen.firstAssetId, chosen.id))}
            >
              Run
            </Button>
          )}
          <Button size="compact-xs" variant="light" color="violet" onClick={() => setEdited({ test: null })}>
            New clash test
          </Button>
          {chosen && canBeEdited(chosen) && (
            <Button size="compact-xs" variant="subtle" color="violet" onClick={() => setEdited({ test: chosen })}>
              Edit
            </Button>
          )}
          {chosen && (
            <Button
              size="compact-xs"
              variant="subtle"
              color="red"
              onClick={() => change(deleteClashTest(chosen.firstAssetId, chosen.id))}
            >
              Delete
            </Button>
          )}
        </Group>
      )}
      {chosen && chosen.run?.status !== 'COMPLETE' && (
        <Text size="xs" c={chosen.run?.error ? 'red' : 'dimmed'} data-testid="clash-run-status">
          {running
            ? 'Looking for clashes.'
            : chosen.run
              ? `The run failed: ${chosen.run.error}`
              : 'Not run on this version of the model yet.'}
        </Text>
      )}
      {chosen?.run?.status === 'COMPLETE' && (
        <ClashList
          key={`${chosen.id} ${chosen.run.createdAt}`}
          models={models}
          test={chosen}
          canEdit={canEdit}
          onError={onError}
          clearError={clearError}
        />
      )}
    </Stack>
  );
}
