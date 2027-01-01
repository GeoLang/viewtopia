import { lonLatFeatures } from '../../lib/lonLatFeatures';
import { parseImport } from '../../lib/importGeoJson';
import { twinPageAddress } from '../../lib/twinPageAddress';
import { blobToDataUrl, getProjectAttachment, uploadProjectAttachment } from '../../projects/api';
import { useProjectsStore } from '../../projects/projectsStore';
import { PAGE_FILE, type FileFormat, type FileSource } from './content';

export const FILE_KINDS: Record<FileFormat, { label: string; extensions: string[] }> = {
  geojson: { label: 'GeoJSON', extensions: ['.geojson', '.json'] },
  csv: { label: 'CSV', extensions: ['.csv'] },
  pdf: { label: 'PDF', extensions: ['.pdf'] },
};

// ptolemy takes requests of up to 32 MB, and base64 writes three bytes as four characters
export const MOST_FILE_MEGABYTES = 24;
const BYTES_FOR_OTHER_FIELDS = 4096;
const MOST_FILE_BYTES = MOST_FILE_MEGABYTES * 1024 * 1024 - BYTES_FOR_OTHER_FIELDS;

export const formatLabels = (formats: readonly FileFormat[]) =>
  new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(formats.map((format) => FILE_KINDS[format].label));

async function requireReadable(file: File, format: FileFormat): Promise<void> {
  if (format === 'pdf') {
    if ((await file.slice(0, 5).text()) !== '%PDF-') throw new Error(`${file.name} is not a PDF file.`);
    return;
  }
  await lonLatFeatures(parseImport(file.name, await file.text()));
}

export async function uploadCatalogueFile(projectId: string, file: File, formats: readonly FileFormat[]): Promise<FileSource> {
  const format = formats.find((candidate) => FILE_KINDS[candidate].extensions.some((extension) => file.name.toLowerCase().endsWith(extension)));
  if (!format) throw new Error(`Choose a ${formatLabels(formats)} file.`);
  if (file.size > MOST_FILE_BYTES) throw new Error(`${file.name} is too large. Files can have up to ${MOST_FILE_MEGABYTES} MB.`);
  await requireReadable(file, format);
  return { kind: 'file', file_id: await uploadProjectAttachment(projectId, file.name, await blobToDataUrl(file), PAGE_FILE), format };
}

export async function readCatalogueFile({ file_id: fileId }: FileSource): Promise<ArrayBuffer> {
  const address = twinPageAddress();
  if (address === null) {
    const { activeProjectId } = useProjectsStore.getState();
    if (!activeProjectId) throw new Error('a file of a catalogue was read without an open project');
    return (await getProjectAttachment(activeProjectId, fileId)).arrayBuffer();
  }
  const response = await fetch(`/api/v1/twin-pages/${address}/files/${fileId}`, { credentials: 'omit' });
  if (!response.ok) throw new Error(`The file could not be read (HTTP ${response.status}).`);
  return response.arrayBuffer();
}
