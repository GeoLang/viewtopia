import { useEffect, useRef, useState } from 'react';
import {
  Badge,
  Button,
  ColorSwatch,
  Divider,
  FileButton,
  Group,
  NumberInput,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  UnstyledButton,
} from '@mantine/core';
import type { Cesium3DTileset } from 'cesium';
import { CHANGE_GROUPS, CHANGE_GROUP_ORDER } from '../elements/changeColors';
import {
  compareVersions,
  exportDxf,
  exportSectionDxf,
  listElementChanges,
  listModelVersions,
  pollChangeReport,
  saveDownloadedFile,
  uploadModelVersion,
  type ChangeKind,
  type ChangeReport,
  type ElementChange,
  type ModelVersion,
  type SectionAxis,
} from './api';
import { failureText, useShowElementInScene } from './showElementInScene';
import { changeGroupOf, comparedVersions, useChangesInScene } from './useChangesInScene';

const MODEL_FILES = '.ifc,.ifczip,.rvt';
const ALL_KINDS = 'all';

function isOpenVersion(version: ModelVersion, assetId: string): boolean {
  return version.id === assetId || String(version.assetId) === assetId;
}

function versionLabel(version: ModelVersion): string {
  return `Version ${version.versionNumber}, ${version.name}`;
}

function changeText(change: ElementChange): string {
  const parts = [...change.changedKeys];
  if (change.geometryChanged) parts.push('geometry');
  if (change.locationChanged) parts.push('location');
  return parts.join(', ');
}

function ChangeList({
  report,
  assetId,
  openVersionId,
  tileset,
}: {
  report: ChangeReport;
  assetId: string;
  openVersionId: string | undefined;
  tileset: Cesium3DTileset | undefined;
}) {
  const canShowInScene = tileset !== undefined;
  const { showElement, flyToElementOfVersion, showNote, showError } = useShowElementInScene(assetId);
  const [coloring, setColoring] = useState(true);
  const versions = comparedVersions(report, openVersionId);
  const inScene = useChangesInScene({ reportId: report.id, versions, openTileset: coloring ? tileset : undefined });
  const [kind, setKind] = useState<ChangeKind | typeof ALL_KINDS>(ALL_KINDS);
  const [changes, setChanges] = useState<ElementChange[]>([]);
  const [nextPage, setNextPage] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const kindFilter = kind === ALL_KINDS ? undefined : kind;
  const shownError = showError ?? error ?? (inScene.kind === 'failed' ? inScene.message : null);

  const showChange = (change: ElementChange) => {
    const name = change.label ?? change.id;
    const texts = {
      name,
      notInModelNote:
        change.kind === 'removed'
          ? `${name} was removed, so the open version of the model does not have it.`
          : `${name} is not in the open version of the model. Open the version that holds it to see it.`,
    };
    if (versions && inScene.kind === 'shown' && change.kind === versions.kindMissingFromOpen) {
      return flyToElementOfVersion(versions.otherId, change.id, texts);
    }
    return showElement(change.id, texts);
  };

  useEffect(() => {
    let cancelled = false;
    setError(null);
    listElementChanges(report.id, { kind: kindFilter })
      .then((page) => {
        if (cancelled) return;
        setChanges(page.items);
        setNextPage(page.continuationToken);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failureText(failure));
      });
    return () => {
      cancelled = true;
    };
  }, [report.id, kindFilter]);

  const readMore = () => {
    listElementChanges(report.id, { kind: kindFilter, continuationToken: nextPage })
      .then((page) => {
        setChanges((known) => [...known, ...page.items]);
        setNextPage(page.continuationToken);
      })
      .catch((failure: unknown) => setError(failureText(failure)));
  };

  const { added, removed, changed, unchanged } = report.summary;
  return (
    <Stack gap={4} data-testid="change-report">
      <Text size="xs" data-testid="change-summary">
        {added} added, {removed} removed, {changed} changed, {unchanged} unchanged.
      </Text>
      <SegmentedControl
        size="xs"
        fullWidth
        value={kind}
        onChange={(value) => setKind(value as ChangeKind | typeof ALL_KINDS)}
        data={[
          { value: ALL_KINDS, label: 'All' },
          { value: 'added', label: 'Added' },
          { value: 'removed', label: 'Removed' },
          { value: 'changed', label: 'Changed' },
        ]}
      />
      {canShowInScene && versions && (
        <Switch
          size="xs"
          label="Colour the changes in the model"
          checked={coloring}
          onChange={(event) => setColoring(event.currentTarget.checked)}
        />
      )}
      {(inScene.kind === 'loading' || inScene.kind === 'shown') && (
        <Group gap={8} data-testid="change-colors" data-state={inScene.kind}>
          {CHANGE_GROUP_ORDER.map((group) => (
            <Group key={group} gap={4} wrap="nowrap">
              <ColorSwatch color={CHANGE_GROUPS[group].color} size={8} />
              <Text size="xs" c="dimmed">
                {CHANGE_GROUPS[group].label}
              </Text>
            </Group>
          ))}
        </Group>
      )}
      {canShowInScene && !versions && (
        <Text size="xs" c="dimmed" data-testid="change-colors-note">
          The model is coloured when one of the two compared versions is the open one.
        </Text>
      )}
      {canShowInScene ? (
        <Text size="xs" c="dimmed">
          Click a change to select its element in the open version and fly to it.
        </Text>
      ) : (
        <Text size="xs" c="dimmed" data-testid="change-show-note">
          Changes show in the scene once the open version has loaded on the Cesium globe with element ids.
        </Text>
      )}
      {shownError && (
        <Text size="xs" c="red" data-testid="change-list-error">
          {shownError}
        </Text>
      )}
      {showNote && (
        <Text size="xs" c="yellow" data-testid="change-show-result">
          {showNote}
        </Text>
      )}
      <ScrollArea.Autosize mah={220}>
        <Stack gap={2} data-testid="change-rows">
          {changes.map((change) => (
            <UnstyledButton
              key={`${change.kind}-${change.id}`}
              data-testid={`change-${change.id}`}
              disabled={!canShowInScene}
              onClick={() => void showChange(change)}
              style={{ padding: '2px 4px', borderRadius: 4 }}
            >
              <Group gap={4} wrap="nowrap">
                <Badge size="xs" variant="light" color={CHANGE_GROUPS[changeGroupOf(change)].color}>
                  {change.kind}
                </Badge>
                <Text size="xs" lineClamp={1}>
                  {change.label ?? change.id} ({change.ifcClass})
                </Text>
              </Group>
              {change.kind === 'changed' && (
                <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                  {changeText(change)}
                </Text>
              )}
            </UnstyledButton>
          ))}
          {nextPage !== undefined && (
            <Button size="compact-xs" variant="subtle" color="gray" onClick={readMore}>
              More changes
            </Button>
          )}
        </Stack>
      </ScrollArea.Autosize>
    </Stack>
  );
}

function DxfExport({ assetId }: { assetId: string }) {
  const [cutHeight, setCutHeight] = useState<string | number>('');
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>('z');
  const [sectionPosition, setSectionPosition] = useState<string | number>('');
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportFile = async () => {
    setError(null);
    setExporting(true);
    try {
      const position = typeof sectionPosition === 'number' ? sectionPosition : undefined;
      const file =
        position === undefined
          ? await exportDxf(assetId, typeof cutHeight === 'number' ? cutHeight : undefined)
          : await exportSectionDxf(assetId, { axis: sectionAxis, position });
      saveDownloadedFile(file);
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Stack gap={4}>
      <Divider label="DXF export" labelPosition="left" />
      <Group gap={4} wrap="nowrap" align="flex-end">
        <NumberInput
          size="xs"
          flex={1}
          label="Cut height in metres, blank for the whole model"
          value={cutHeight}
          onChange={setCutHeight}
        />
        <Button size="xs" variant="light" color="violet" loading={exporting} onClick={() => void exportFile()}>
          Export DXF
        </Button>
      </Group>
      <Group gap={4} wrap="nowrap" align="flex-end">
        <SegmentedControl
          size="xs"
          aria-label="Section axis"
          value={sectionAxis}
          onChange={(value) => {
            if (value === 'x' || value === 'y' || value === 'z') setSectionAxis(value);
          }}
          data={[
            { value: 'x', label: 'x' },
            { value: 'y', label: 'y' },
            { value: 'z', label: 'z' },
          ]}
        />
        <NumberInput
          size="xs"
          flex={1}
          label="Section position in metres"
          value={sectionPosition}
          onChange={setSectionPosition}
        />
      </Group>
      <Text size="xs" c="dimmed">
        3D faces in the model's own metres with Z up, not georeferenced. Faces at or below a cut height stay in
        the file. A section position is closed outlines as 2D polylines in the plane, XY for z, YZ for x and ZX
        for y, and the cut height is not sent.
      </Text>
      {error && (
        <Text size="xs" c="red" data-testid="dxf-error">
          {error}
        </Text>
      )}
    </Stack>
  );
}

export function ModelVersions({
  assetId,
  tileset,
  canExportDxf,
}: {
  assetId: string;
  tileset: Cesium3DTileset | undefined;
  canExportDxf: boolean;
}) {
  const [versions, setVersions] = useState<ModelVersion[]>([]);
  const [listReads, setListReads] = useState(0);
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [report, setReport] = useState<ChangeReport | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [idsFile, setIdsFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resetFileInput = useRef<() => void>(null);
  const resetIdsInput = useRef<() => void>(null);
  const comparison = useRef<{ running: AbortController | null }>({ running: null });

  useEffect(() => {
    const comparing = comparison.current;
    return () => comparing.running?.abort();
  }, []);

  useEffect(() => {
    let cancelled = false;
    listModelVersions(assetId)
      .then((read) => {
        if (cancelled) return;
        setVersions(read);
        const [newest, ...older] = read.filter((version) => version.hasElementStore);
        // tiletopia refuses to compare a version converted from Revit with one from an IFC
        const earlier = older.find((version) => version.convertedFromRevit === newest.convertedFromRevit);
        setToId((chosen) => chosen ?? newest?.id ?? null);
        setFromId((chosen) => chosen ?? earlier?.id ?? null);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failureText(failure));
      });
    return () => {
      cancelled = true;
    };
  }, [assetId, listReads]);

  const uploadFile = async (file: File | null) => {
    // browsers fire no change event when the file already in the input is picked again
    resetFileInput.current?.();
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploading(file.name);
    try {
      const uploaded = await uploadModelVersion(assetId, file, idsFile);
      setIdsFile(null);
      resetIdsInput.current?.();
      setNotice(`${uploaded.name} is the next version of this model and is being tiled.`);
      setListReads((reads) => reads + 1);
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setUploading(null);
    }
  };

  const compare = async () => {
    if (fromId === null || toId === null) return;
    comparison.current.running?.abort();
    const controller = new AbortController();
    comparison.current.running = controller;
    setError(null);
    setReport(null);
    try {
      const started = await compareVersions(fromId, toId);
      if (controller.signal.aborted) return;
      setReport(started);
      await pollChangeReport(started.id, { onUpdate: setReport, signal: controller.signal });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failureText(failure));
    }
  };

  const comparable = versions
    .filter((version) => version.hasElementStore)
    .map((version) => ({ value: version.id, label: versionLabel(version) }));
  const reportRunning = report !== null && (report.status === 'NOT_STARTED' || report.status === 'IN_PROGRESS');

  return (
    <Stack gap="xs" data-testid="model-versions">
      <Group gap={4}>
        <FileButton onChange={(file) => void uploadFile(file)} accept={MODEL_FILES} resetRef={resetFileInput}>
          {(props) => (
            <Button {...props} size="compact-xs" variant="light" color="violet" loading={uploading !== null}>
              Upload new version
            </Button>
          )}
        </FileButton>
        <FileButton onChange={setIdsFile} accept=".ids" resetRef={resetIdsInput}>
          {(props) => (
            <Button {...props} size="compact-xs" variant="default" data-testid="version-ids-file">
              {idsFile ? idsFile.name : 'IDS file'}
            </Button>
          )}
        </FileButton>
        <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setListReads((reads) => reads + 1)}>
          Refresh
        </Button>
      </Group>
      <Text size="xs" c="dimmed">
        A new version with no IDS file is checked against the newest earlier version's IDS file when tiling finishes.
      </Text>
      {uploading && (
        <Text size="xs" c="dimmed" data-testid="version-uploading">
          Uploading {uploading}.
        </Text>
      )}
      {notice && (
        <Text size="xs" c="dimmed" data-testid="version-notice">
          {notice}
        </Text>
      )}
      {error && (
        <Text size="xs" c="red" data-testid="versions-error">
          {error}
        </Text>
      )}
      <Stack gap={2} data-testid="version-rows">
        {versions.map((version) => (
          <Group key={version.id} gap={4} wrap="nowrap" justify="space-between" data-testid={`version-${version.id}`}>
            <Text size="xs" lineClamp={1} fw={isOpenVersion(version, assetId) ? 600 : undefined}>
              {versionLabel(version)}
              {isOpenVersion(version, assetId) ? ' (open)' : ''}
            </Text>
            <Badge size="xs" variant="light" color={version.status === 'error' ? 'red' : 'gray'}>
              {version.status}
            </Badge>
          </Group>
        ))}
      </Stack>

      <Divider label="Change report" labelPosition="left" />
      {comparable.length < 2 ? (
        <Text size="xs" c="dimmed" data-testid="compare-unavailable">
          A change report needs two tiled versions with element stores.
        </Text>
      ) : (
        <Stack gap={4}>
          <Group gap={4} wrap="nowrap" grow>
            <Select size="xs" label="From" allowDeselect={false} data={comparable} value={fromId} onChange={setFromId} />
            <Select size="xs" label="To" allowDeselect={false} data={comparable} value={toId} onChange={setToId} />
          </Group>
          <Button
            size="xs"
            variant="light"
            color="violet"
            loading={reportRunning}
            disabled={fromId === null || toId === null || fromId === toId}
            onClick={() => void compare()}
          >
            Compare
          </Button>
        </Stack>
      )}
      {reportRunning && (
        <Text size="xs" c="dimmed" data-testid="change-report-running">
          Comparing the two versions.
        </Text>
      )}
      {report?.status === 'ERROR' && (
        <Text size="xs" c="red" data-testid="change-report-error">
          The comparison failed: {report.error}
        </Text>
      )}
      {report?.status === 'COMPLETE' && (
        <ChangeList
          report={report}
          assetId={assetId}
          openVersionId={versions.find((version) => isOpenVersion(version, assetId))?.id}
          tileset={tileset}
        />
      )}

      {canExportDxf && <DxfExport assetId={assetId} />}
    </Stack>
  );
}
