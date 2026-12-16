import { expect, it } from 'vitest';
import { readIfcFrom } from '../../src/ifcPage/readIfc';

it('points every tile at its blob url and removes the tileset version', async () => {
  const blobByUrl = new Map<string, Blob>();
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:tile-${blobByUrl.size}`;
    blobByUrl.set(url, blob);
    return url;
  };

  const model = readIfcFrom({
    kind: 'read',
    tileset: JSON.stringify({
      asset: { version: '1.1', tilesetVersion: '1.0.0' },
      root: { content: { uri: 'tiles/root.glb' }, children: [{ content: { uri: 'tiles/child.glb' } }] },
    }),
    elements: '[]',
    missingGeometry: undefined,
    center: [0, 0],
    solids: { sizes: '[]', positions: new Float32Array(), indices: new Uint32Array() },
    glbByUri: new Map([
      ['tiles/root.glb', new Uint8Array([1])],
      ['tiles/child.glb', new Uint8Array([2, 2])],
    ]),
  });

  const tileset = JSON.parse(await (blobByUrl.get(model.tilesetUrl) as Blob).text());
  expect(tileset.asset).toEqual({ version: '1.1' });
  expect(blobByUrl.get(tileset.root.content.uri)?.size).toBe(1);
  expect(blobByUrl.get(tileset.root.children[0].content.uri)?.size).toBe(2);
});
