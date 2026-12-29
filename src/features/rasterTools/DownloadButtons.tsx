import { Button, Text } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { useState } from 'react';
import { CSV_BYTE_ORDER_MARK, csvOf } from '../../lib/csv';
import { saveDownloadedFile } from '../coordination/api';
import { accuracyRows } from './ClassSummaries';
import type { AccuracyReport, RasterOpReport } from './rasterOps';

export function FailureText({ children }: { children: string }) {
  return (
    <Text size="xs" c="red" role="alert" style={{ overflowWrap: 'anywhere' }}>
      {children}
    </Text>
  );
}

export function DownloadButton({ label, download }: { label: string; download: () => Promise<void> }) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const start = () => {
    setProblem(null);
    setIsDownloading(true);
    download()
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
        onClick={start}
      >
        {label}
      </Button>
      {problem && <FailureText>{problem}</FailureText>}
    </>
  );
}

function reportCsv(report: RasterOpReport | AccuracyReport): string {
  if (report.kind === 'accuracy') return CSV_BYTE_ORDER_MARK + csvOf(accuracyRows(report));
  const rows = report.values.map(({ name, value, unit }) => [name, value, unit]);
  const notes = report.notes.map((note) => [note, '', '']);
  return CSV_BYTE_ORDER_MARK + csvOf([['Measure', 'Value', 'Unit'], ...rows, ...notes]);
}

export function ReportDownloadButton({ name, report }: { name: string; report: RasterOpReport | AccuracyReport }) {
  const download = () =>
    saveDownloadedFile({ name: `${name}.csv`, blob: new Blob([reportCsv(report)], { type: 'text/csv' }) });
  return (
    <Button size="xs" variant="default" leftSection={<IconDownload size={14} />} onClick={download}>
      Download CSV
    </Button>
  );
}
