export const SAMPLE_NAME = 'duplex.ifc';
export const OLDER_SAMPLE_NAME = 'duplex-older.ifc';

export async function fetchSample(name: string, signal: AbortSignal): Promise<File> {
  const response = await fetch(`samples/${name}`, { signal });
  if (!response.ok) throw new Error(`The sample answered HTTP ${response.status}.`);
  // savedKeyOf includes lastModified, and new files default to the current time
  return new File([await response.blob()], name, { lastModified: 0 });
}
