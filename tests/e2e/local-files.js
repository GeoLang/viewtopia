import { readFileSync } from 'node:fs';

export const rasterFixture = (name) => readFileSync(new URL(`../fixtures/raster/${name}`, import.meta.url));

export const tiff = (name) => ({ name, mimeType: 'image/tiff', buffer: rasterFixture(name) });
