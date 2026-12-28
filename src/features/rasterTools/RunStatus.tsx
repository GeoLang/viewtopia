import { Button, Group, Progress, Stack, Text } from '@mantine/core';
import { IconDownload, IconPlayerStop } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { downloadRasterOpResult, type StartedRasterOp } from './rasterOps';
import { ResultSummary } from './ResultSummary';
import { cancelRasterOpRun, forgetRasterOpRun, useRasterOpRunStore, type RasterOpRun } from './runStore';

function FailureText({ children }: { children: string }) {
  return (
    <Text size="xs" c="red" role="alert" style={{ overflowWrap: 'anywhere' }}>
      {children}
    </Text>
  );
}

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

function DownloadButton({ started }: { started: StartedRasterOp }) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const download = () => {
    setProblem(null);
    setIsDownloading(true);
    downloadRasterOpResult(started)
      .catch((failure: Error) => setProblem(failure.message))
      .finally(() => setIsDownloading(false));
  };
  return (
    <>
      <Button
        size="xs"
        variant="default"
        leftSection={<IconDownload size={14} />}
        loading={isDownloading}
        onClick={download}
      >
        {started.asset_type === 'imagery' ? 'Download GeoTIFF' : 'Download GeoJSON'}
      </Button>
      {problem && <FailureText>{problem}</FailureText>}
    </>
  );
}

type UnfinishedRun = Extract<RasterOpRun, { phase: 'starting' | 'running' }>;

function RunningStep({ run }: { run: UnfinishedRun }) {
  const step = () => {
    if (run.phase === 'starting') return { text: 'Checking the request', percent: null };
    if (run.status === 'queued') return { text: 'Waiting for its turn', percent: null };
    const isDownloading = run.started.download_bytes !== undefined && run.progress < 1;
    if (!isDownloading) return { text: 'Computing', percent: null };
    const percent = Math.round(run.progress * 100);
    return { text: `Downloading images, ${percent} %`, percent };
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
          {run.drawingProblem && <FailureText>{run.drawingProblem}</FailureText>}
          <Group grow>
            <DownloadButton started={run.started} />
          </Group>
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
