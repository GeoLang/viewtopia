import { readFile, writeFile } from 'node:fs/promises';
import { platformAuthHeaders } from './platform-token.mjs';

const FILE = new URL('../src/features/rasterTools/browser/browserRasterOps.json', import.meta.url);

const [address = 'http://localhost:5174', ...newKinds] = process.argv.slice(2);
const response = await fetch(new URL('/tiles/v1/raster-ops', address), { headers: platformAuthHeaders({ role: 'viewer', sub: 'raster-ops' }) });
if (!response.ok) throw new Error(`${address} answered HTTP ${response.status}`);
const { ops } = await response.json();

const written = await readFile(FILE, 'utf8').then(JSON.parse);
const kinds = [...written.map(({ kind }) => kind), ...newKinds];
const missing = kinds.filter((kind) => !ops.some((op) => op.kind === kind));
if (missing.length > 0) throw new Error(`the server has no ${missing.join(', ')}`);
await writeFile(FILE, `${JSON.stringify(ops.filter(({ kind }) => kinds.includes(kind)), null, 2)}\n`);
