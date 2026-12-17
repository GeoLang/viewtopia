import { Zip, ZipPassThrough } from 'fflate';
import type { ScanAnswers } from './worker';

export async function tilesetZip({ placed, contentByName }: ScanAnswers['place']): Promise<Blob> {
  const tileset = structuredClone(placed.tileset);
  if (placed.trueHeightTransform) tileset.root.transform = placed.trueHeightTransform;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, part) => {
    if (error) failure = error;
    else parts.push(part as Uint8Array<ArrayBuffer>);
  });
  const add = async (name: string, content: Blob) => {
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(new Uint8Array(await content.arrayBuffer()), true);
    if (failure) throw failure;
  };
  await add('tileset.json', new Blob([JSON.stringify(tileset)]));
  const zipped: Blob[] = [];
  for (const [name, content] of contentByName) {
    await add(name, content);
    // browsers move blobs to disk, and arrays stay in the tab's memory
    zipped.push(new Blob(parts.splice(0)));
  }
  zip.end();
  return new Blob([...zipped, ...parts], { type: 'application/zip' });
}
