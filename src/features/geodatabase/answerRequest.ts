import { GeodatabaseLayer, listLayers, type GeodatabaseFiles } from './wasm/geoplumb_filegdb_wasm';
import type { GeodatabaseReply } from './geodatabases';
import { MEBIBYTE, MOST_TABLE_BYTES } from './tableSize';

export function filesWithin(files: Map<string, File>, bytesOf: (file: File) => Uint8Array): GeodatabaseFiles {
  return {
    contains: (name) => files.has(name),
    read: (name) => {
      const file = files.get(name);
      if (!file) throw new Error('the file is missing');
      if (file.size > MOST_TABLE_BYTES) {
        const size = Math.round(file.size / MEBIBYTE);
        throw new Error(`it has ${size} MB, and the browser reads layers of up to ${MOST_TABLE_BYTES / MEBIBYTE} MB`);
      }
      return bytesOf(file);
    },
  };
}

type SendReply = (reply: GeodatabaseReply) => void;

function sendLayer(files: GeodatabaseFiles, name: string, send: SendReply): void {
  const layer = new GeodatabaseLayer(files, name);
  const { hasGeometry } = layer;
  send({ layer: { hasGeometry, crsCandidates: layer.crsCandidates() } });
  if (!hasGeometry) return;
  for (let text = layer.nextFeatures(); text !== undefined; text = layer.nextFeatures()) send({ featuresText: text });
}

export function answerRequest(files: GeodatabaseFiles, layer: string | null, send: SendReply): void {
  try {
    if (layer === null) {
      const listed = listLayers(files);
      send({ listed: listed.map(({ name, tableFile, isTableWithoutGeometry }) => ({ name, tableFile, isTableWithoutGeometry })) });
    } else sendLayer(files, layer, send);
    send({ isComplete: true });
  } catch (failure) {
    send({ problem: failure instanceof Error ? failure.message : String(failure) });
  }
}
