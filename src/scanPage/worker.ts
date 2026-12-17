import init, { openScan, type Scan } from './wasm/tiletopia_scan_wasm';

export interface ScanSummary {
  pointCount: number;
  pointsInFiles: number;
  onePointIn: number;
  filesLeftOut: string[];
  coordinateSystem: string | null;
  coordinateSystemProblem: string | null;
  hasColor: boolean;
  commonHeights: [number, number];
  commonIntensities: [number, number];
  pointsByClass: Record<string, number>;
}

export interface TileJson {
  content?: { uri: string };
  transform?: number[];
  children?: TileJson[];
}

export interface TilesetJson {
  asset: { version: string; tilesetVersion?: string };
  root: TileJson;
}

export interface PlacedTileset {
  tileset: TilesetJson;
  groundHeight: number;
  metresPerHeightUnit: number;
  trueHeightTransform: number[] | null;
}

export interface PointReadout {
  position: [number, number, number];
  metres: [number, number, number];
  classification: number;
  intensity: number;
  color: [number, number, number] | null;
  metresFromPick: number;
  mapPosition: [number, number, number];
}

export interface ScanSlice {
  onePointIn: number;
  places: Float32Array;
  colors: Uint8Array;
  intensities: Uint16Array;
  classifications: Uint8Array;
}

export interface ProjectionChoice {
  projection: string;
  longitude: number;
  latitude: number;
  kilometresAway: number;
  systems: { code: number; name: string }[];
}

export type Placement = { on: 'earth'; epsgCode: number | null } | { on: 'empty background' };

export type ScanRequest =
  | { kind: 'open'; files: File[]; mostPoints: number }
  | { kind: 'place'; placement: Placement }
  | { kind: 'nearest'; mapPosition: [number, number, number] }
  | { kind: 'slice'; from: number[]; to: number[]; widthMetres: number }
  | { kind: 'projections'; longitude: number; latitude: number };

export interface ScanAnswers {
  open: ScanSummary;
  place: { placed: PlacedTileset; contentByName: Map<string, Blob> };
  nearest: PointReadout | null;
  slice: ScanSlice;
  projections: ProjectionChoice[];
}

export type ScanMessage =
  | { kind: 'progress'; fractionRead: number }
  | { kind: 'preview'; tileset: TilesetJson; content: Blob }
  | { kind: 'answer'; id: number; answer: ScanAnswers[keyof ScanAnswers] }
  | { kind: 'failed'; id: number; reason: string; outOfMemory: boolean };

// typescript's dom types leave out what only workers have
declare class FileReaderSync {
  readAsArrayBuffer(blob: Blob): ArrayBuffer;
}

let scan: Scan | null = null;

function send(message: ScanMessage): void {
  self.postMessage(message);
}

function openedScan(): Scan {
  if (!scan) throw new Error('No scan is open.');
  return scan;
}

const asBlob = (bytes: Uint8Array) => new Blob([bytes as Uint8Array<ArrayBuffer>]);

async function open(files: File[], mostPoints: number): Promise<ScanSummary> {
  await init({ module_or_path: new URL('./wasm/tiletopia_scan_wasm_bg.wasm', import.meta.url) });
  const reader = new FileReaderSync();
  scan = openScan(
    files.map((file) => file.name),
    Float64Array.from(files, (file) => file.size),
    files.map((file) => (from: number, to: number) => reader.readAsArrayBuffer(file.slice(from, to))),
    mostPoints,
    (fractionRead: number) => send({ kind: 'progress', fractionRead }),
    (tileset: string, content: Uint8Array) =>
      send({ kind: 'preview', tileset: JSON.parse(tileset), content: asBlob(content) }),
  );
  return JSON.parse(scan.summary);
}

function place(placement: Placement): ScanAnswers['place'] {
  const contentByName = new Map<string, Blob>();
  const keep = (name: string, content: Uint8Array) => contentByName.set(name, asBlob(content));
  const placed =
    placement.on === 'earth'
      ? openedScan().placeOnEarth(placement.epsgCode, keep)
      : openedScan().placeOnEmptyBackground(1, keep);
  return { placed: JSON.parse(placed), contentByName };
}

function slice(from: number[], to: number[], widthMetres: number): ScanSlice {
  const cut = openedScan().slice(Float64Array.from(from), Float64Array.from(to), widthMetres);
  const { onePointIn, places, colors, intensities, classifications } = cut;
  cut.free();
  return { onePointIn, places, colors, intensities, classifications };
}

async function answerTo(request: ScanRequest): Promise<ScanAnswers[keyof ScanAnswers]> {
  switch (request.kind) {
    case 'open':
      return open(request.files, request.mostPoints);
    case 'place':
      return place(request.placement);
    case 'nearest':
      return JSON.parse(openedScan().nearestPoint(...request.mapPosition) ?? 'null');
    case 'slice':
      return slice(request.from, request.to, request.widthMetres);
    case 'projections':
      return JSON.parse(openedScan().projectionsNear(request.longitude, request.latitude));
  }
}

self.onmessage = async ({ data: { id, request } }: MessageEvent<{ id: number; request: ScanRequest }>) => {
  try {
    send({ kind: 'answer', id, answer: await answerTo(request) });
  } catch (failure) {
    const reason = failure instanceof Error ? failure.message : String(failure);
    // rust aborts on an allocation the browser refuses, which reaches javascript as a WebAssembly.RuntimeError
    const outOfMemory = failure instanceof WebAssembly.RuntimeError || reason === 'out of memory';
    send({ kind: 'failed', id, reason, outOfMemory });
  }
};
