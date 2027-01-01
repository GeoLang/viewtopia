import { Button, Progress, Stack, Text } from '@mantine/core';
import { IconPlayerStop } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { DownloadButton, FailureText, ReportDownloadButton } from './DownloadButtons';
import { saveDownloadedFile } from '../coordination/api';
import { cancelBrowserRun } from './browser/toolWorkers';
import { downloadRasterOpResult } from './rasterOps';
import { hasOneColorRamp, ResultColors } from './ResultColors';
import { ResultSummary } from './ResultSummary';
import { cancelRasterOpRun, forgetRasterOpRun, useRasterOpRunStore, type RasterOpRun } from './runStore';

function CancelButton({ isCancelling }: { isCancelling: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const cancel = () => {
    setProblem(null);
    cancelRasterOpRun().catch((failure: Error) => setProblem(failure.message));
  };
  return (
    <>
      <Button
        size="xs"
        variant="default"
        leftSection={<IconPlayerStop size={14} />}
        loading={isCancelling}
        onClick={cancel}
      >
        Cancel
      </Button>
      {problem && <FailureText>{problem}</FailureText>}
    </>
  );
}

const DOWNLOAD_LABELS = {
  imagery: 'Download GeoTIFF',
  geojson: 'Download GeoJSON',
  pointcloud: 'Download LAZ',
};

type UnfinishedRun = Extract<RasterOpRun, { phase: 'starting' | 'running' }>;

function RunningStep({ run }: { run: UnfinishedRun }) {
  const step = () => {
    if (run.phase === 'starting') return { text: 'Checking the request', percent: null };
    if (run.status === 'queued') return { text: 'Waiting for its turn', percent: null };
    const percent = Math.round(run.progress * 100);
    const isDownloading = run.started.download_bytes !== undefined && run.progress < 1;
    if (isDownloading) return { text: `Downloading images, ${percent} %`, percent };
    const countsParts = run.progress > 0 && run.progress < 1;
    return countsParts ? { text: `Computing, ${percent} %`, percent } : { text: 'Computing', percent: null };
  };
  const { text, percent } = step();
  return (
    <>
      <Text size="xs">{text}</Text>
      <Progress size="sm" color="violet" value={percent ?? 100} animated aria-label="Raster tool is running" />
    </>
  );
}

function RunOutcome({ run, onCellSize }: { run: RasterOpRun; onCellSize: (metres: number) => void }) {
  switch (run.phase) {
    case 'starting':
    case 'running':
      return (
        <Stack gap={6} data-testid="raster-tools-running">
          <RunningStep run={run} />
          {run.phase === 'running' && <CancelButton isCancelling={run.isCancelling} />}
        </Stack>
      );
    case 'computing':
      return (
        <Stack gap={6} data-testid="raster-tools-running">
          <Text size="xs">Computing in the browser</Text>
          <Progress size="sm" color="violet" value={100} animated aria-label="Raster tool is running" />
          <Button size="xs" variant="default" leftSection={<IconPlayerStop size={14} />} onClick={cancelBrowserRun}>
            Cancel
          </Button>
        </Stack>
      );
    case 'computed': {
      const { name, file, summary } = run;
      return (
        <Stack gap={6} data-testid="raster-tools-result">
          <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
            {name}
          </Text>
          <ResultSummary summary={summary} />
          <DownloadButton
            label={file.name.endsWith('.tif') ? DOWNLOAD_LABELS.imagery : DOWNLOAD_LABELS.geojson}
            download={async () => saveDownloadedFile({ name: file.name, blob: file })}
          />
        </Stack>
      );
    }
    case 'cancelled':
      return <Text size="xs">Cancelled.</Text>;
    case 'failed': {
      const { reason, finestCellSize } = run;
      return (
        <Stack gap={6} data-testid="raster-tools-failure">
          <FailureText>{reason}</FailureText>
          {finestCellSize !== null && (
            <Button
              size="xs"
              variant="light"
              color="violet"
              onClick={() => {
                onCellSize(finestCellSize);
                forgetRasterOpRun();
              }}
            >
              Use cells of {finestCellSize} m
            </Button>
          )}
        </Stack>
      );
    }
    case 'done':
      return (
        <Stack gap={6} data-testid="raster-tools-result">
          <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
            {run.started.name}
          </Text>
          <ResultSummary summary={run.summary} />
          {hasOneColorRamp(run.summary) && <ResultColors started={run.started} />}
          {run.drawingProblem && <FailureText>{run.drawingProblem}</FailureText>}
          <DownloadButton
            label={DOWNLOAD_LABELS[run.started.asset_type]}
            download={() => downloadRasterOpResult(run.started)}
          />
          {(run.summary.kind === 'report' || run.summary.kind === 'accuracy') && (
            <ReportDownloadButton name={run.started.name} report={run.summary} />
          )}
        </Stack>
      );
  }
}

export function RunStatus({ onCellSize }: { onCellSize: (metres: number) => void }) {
  const run = useRasterOpRunStore((state) => state.run);
  const phase = run?.phase;
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // a long form puts this below the visible part of the panel
    if (phase) container.current?.scrollIntoView({ block: 'nearest' });
  }, [phase]);
  return run && (
    <div ref={container}>
      <RunOutcome run={run} onCellSize={onCellSize} />
    </div>
  );
}
