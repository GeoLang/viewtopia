import { GeodatabaseLayer, layerNames, type GeodatabaseFiles } from './wasm/geoplumb_filegdb_wasm';
import type { GeodatabaseReply } from './geodatabases';

const MEBIBYTE = 2 ** 20;
// chromium draws a layer of 151 MiB with 7.8 GB of memory, and one of 201 MiB fills its script memory of 4 GB
const MOST_TABLE_BYTES = 160 * MEBIBYTE;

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
    if (layer === null) send({ layerNames: layerNames(files) });
    else sendLayer(files, layer, send);
    send({ isComplete: true });
  } catch (failure) {
    send({ problem: failure instanceof Error ? failure.message : String(failure) });
  }
}
