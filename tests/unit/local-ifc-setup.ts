import { readFileSync } from 'node:fs';
import type { ReadAnswer } from '../../src/ifcPage/worker';
import * as reader from '../../src/ifcPage/wasm/tiletopia_wasm';

export const ifcFixture = (name: string) => new File([readFileSync(`tests/e2e/fixtures/${name}`)], name, { lastModified: 0 });

export async function readInThisThread(file: File): Promise<ReadAnswer> {
  reader.initSync({ module: readFileSync('src/ifcPage/wasm/tiletopia_wasm_bg.wasm') });
  const model = reader.openIfc(new Uint8Array(await file.arrayBuffer()), () => {}, undefined);
  return {
    kind: 'read',
    tileset: model.tileset,
    elements: model.elements,
    missingGeometry: model.missingGeometry,
    center: [...model.center],
    place: model.place,
    solids: {
      sizes: model.solidSizes,
      positions: model.takeSolidPositions() as Float32Array<ArrayBuffer>,
      indices: model.takeSolidIndices() as Uint32Array<ArrayBuffer>,
    },
    glbByUri: new Map(model.tileUris().map((uri) => [uri, model.takeGlb(uri) as Uint8Array<ArrayBuffer>])),
  };
}

export function databaseInMemory() {
  const stores = new Map<string, Map<string, unknown>>();
  const storeNamed = (name: string) => {
    const rows = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return {
      get: async (key: string) => rows.get(key),
      put: async (value: { key: string }, key = value.key) => rows.set(key, value),
      delete: async (key: string) => rows.delete(key),
    };
  };
  return {
    transaction: (names: string | string[]) => ({
      objectStore: storeNamed,
      store: storeNamed([names].flat()[0]),
      done: Promise.resolve(),
    }),
    get: (name: string, key: string) => storeNamed(name).get(key),
    delete: (name: string, key: string) => storeNamed(name).delete(key),
    put: (name: string, value: never, key: string) => storeNamed(name).put(value, key),
  };
}
