import { isPhone } from '../lib/isPhone';
import { OutOfMemory, ScanReader, type ReadingWatcher } from './scanReader';
import type { ScanSummary } from './worker';

const MOST_POINTS = 100_000_000;
const MOST_POINTS_ON_A_PHONE = 20_000_000;
const FEWEST_POINTS_TRIED = 5_000_000;

export interface ReadScan {
  name: string;
  reader: ScanReader;
  summary: ScanSummary;
}

export const scanName = (files: File[]) =>
  files.length === 1 ? files[0].name : `${files[0].name} and ${files.length - 1} more`;

export async function readScan<Drawn>(
  files: File[],
  { signal, onRestart, ...watcher }: ReadingWatcher & { signal: AbortSignal; onRestart: () => void },
  draw: (scan: ReadScan) => Promise<Drawn>,
): Promise<Drawn> {
  const name = scanName(files);
  let mostPoints = isPhone ? MOST_POINTS_ON_A_PHONE : MOST_POINTS;
  for (;;) {
    const reader = new ScanReader(watcher);
    const cancel = () => reader.stop(signal.reason);
    signal.addEventListener('abort', cancel);
    try {
      const summary = await reader.ask({ kind: 'open', files, mostPoints });
      return await draw({ name, reader, summary });
    } catch (failure) {
      reader.stop(new DOMException('The scan was closed.', 'AbortError'));
      signal.throwIfAborted();
      if (!(failure instanceof OutOfMemory)) throw failure;
      mostPoints /= 2;
      if (mostPoints < FEWEST_POINTS_TRIED) throw new Error(`${name} needs more memory than this browser tab has.`);
      onRestart();
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }
}

export function thinningNote({
  onePointIn,
  pointsInFiles,
  filesLeftOut,
  coordinateSystemProblem,
}: ScanSummary): string | null {
  const notes: string[] = [];
  if (onePointIn > 1) {
    const millions = Math.round(pointsInFiles / 1e6);
    notes.push(`This is 1 in every ${onePointIn} of the scan's ${millions} million points.`);
  }
  if (filesLeftOut.length > 0) {
    notes.push(`Left out, in another coordinate system than the first file: ${filesLeftOut.join(', ')}.`);
  }
  if (coordinateSystemProblem) {
    notes.push(`The scan's coordinate system cannot be read: ${coordinateSystemProblem}`);
  }
  return notes.length > 0 ? notes.join(' ') : null;
}
