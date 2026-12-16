import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import init, { changeProperty, deleteElement, moveElement } from '../src/ifcPage/wasm/tiletopia_wasm.js';

const pathOf = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const SAMPLE = pathOf('../ifc/public/samples/duplex.ifc');
const OLDER_SAMPLE = pathOf('../ifc/public/samples/duplex-older.ifc');

const ELEMENTS_ADDED_SINCE = { glassDoor: 21821, kingBed: 20657 };
const ELEMENTS_MOVED_SINCE = { livingRoomSofa: 17341, upstairsWindow: 7190 };
const WALLS_WITH_OTHER_DATA = [3999, 4087, 5448];
const COFFEE_TABLE = 17716;
const LIVING_ROOM_CONTENTS = 38351;
const REMOVED_TABLE = { expressId: 900000, globalId: '0OlderCoffeeTable00001' };

function withCopiedTable(source) {
  const text = new TextDecoder('latin1').decode(source);
  const table = text.match(new RegExp(`^#${COFFEE_TABLE}=IFCFURNISHINGELEMENT\\('[^']{22}'(.*)$`, 'm'));
  const contents = text.match(new RegExp(`^#${LIVING_ROOM_CONTENTS}=.*#${COFFEE_TABLE}\\b`, 'm'));
  if (!table || !contents) throw new Error('The sample has no coffee table to copy.');
  const { expressId, globalId } = REMOVED_TABLE;
  const changed = text
    .replace(table[0], `${table[0]}\n#${expressId}=IFCFURNISHINGELEMENT('${globalId}'${table[1]}`)
    .replace(contents[0], `${contents[0]},#${expressId}`);
  return Uint8Array.from(changed, (character) => character.charCodeAt(0));
}

await init({ module_or_path: await readFile(pathOf('../src/ifcPage/wasm/tiletopia_wasm_bg.wasm')) });
let older = new Uint8Array(await readFile(SAMPLE));
for (const expressId of Object.values(ELEMENTS_ADDED_SINCE)) older = deleteElement(older, expressId);
for (const expressId of Object.values(ELEMENTS_MOVED_SINCE)) older = moveElement(older, expressId, 0.5, 0, 0);
for (const expressId of WALLS_WITH_OTHER_DATA) {
  older = changeProperty(older, expressId, 'Pset_WallCommon.LoadBearing', true);
}
older = moveElement(withCopiedTable(older), REMOVED_TABLE.expressId, 0, 5, 0);
await writeFile(OLDER_SAMPLE, older);
