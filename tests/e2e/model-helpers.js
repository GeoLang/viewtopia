import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect } from './console-guard';
import { PANEL, openTool } from './panel-helpers';
import { mintToken } from '../../scripts/platform-token.mjs';

export const ASSETS = '/tiles/v1/assets';
const IFC_FIXTURE = fileURLToPath(new URL('./fixtures/twin_boxes.ifc', import.meta.url));
const TILING_TIMEOUT_MS = 150_000;
const TILESET_TIMEOUT_MS = 60_000;

/** Pixels between the points the spec pick scans the canvas at. */
const PICK_SCAN_STEP = 40;

const editorToken = (editor) => mintToken({ role: 'editor', sub: editor });

export const editorHeaders = (editor) => ({ Authorization: `Bearer ${editorToken(editor)}` });

export const ifcFixture = () => readFile(IFC_FIXTURE, 'utf8');

function boxLines({ ifcClass, id, at: [x, y, bottom], size: [length, width, height] }, index) {
  const reference = 100 + 10 * index;
  return `#${reference}=IFCCARTESIANPOINT((${x.toFixed(2)},${y.toFixed(2)},${bottom.toFixed(2)}));
#${reference + 1}=IFCAXIS2PLACEMENT3D(#${reference},$,$);
#${reference + 2}=IFCLOCALPLACEMENT($,#${reference + 1});
#${reference + 3}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,${length.toFixed(2)},${width.toFixed(2)});
#${reference + 4}=IFCEXTRUDEDAREASOLID(#${reference + 3},#11,#12,${height.toFixed(2)});
#${reference + 5}=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#${reference + 4}));
#${reference + 6}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${reference + 5}));
#${reference + 7}=${ifcClass.toUpperCase()}('${id}',$,'${ifcClass} ${reference}',$,$,#${reference + 2},#${reference + 6},$);`;
}

export function boxesIfc(boxes) {
  const products = boxes.map((_, index) => `#${107 + 10 * index}`).join(',');
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');
FILE_NAME('boxes.ifc','2026-12-26',(''),(''),'','','');
FILE_SCHEMA(('IFC2X3'));
ENDSEC;
DATA;
#1=IFCPROJECT('0clashproject000000000',$,'Boxes',$,$,$,$,$,$);
#2=IFCBUILDINGSTOREY('0clashstorey0000000000',$,'Ground',$,$,$,$,$,.ELEMENT.,0.);
#3=IFCRELAGGREGATES('0clashrel1000000000000',$,$,$,#1,(#2));
#10=IFCCARTESIANPOINT((0.,0.,0.));
#11=IFCAXIS2PLACEMENT3D(#10,$,$);
#12=IFCDIRECTION((0.,0.,1.));
${boxes.map(boxLines).join('\n')}
#4=IFCRELCONTAINEDINSPATIALSTRUCTURE('0clashrel2000000000000',$,$,$,(${products}),#2);
ENDSEC;
END-ISO-10303-21;
`;
}

export async function waitForViewer(page) {
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60_000 });
  // playwright clicks after several frames, and chromium without a GPU draws a full globe frame in 0.6 s on two cores
  await page.evaluate(() => {
    window.__viewtopiaViewer.resolutionScale = 0.5;
    window.__viewtopiaViewer.scene.msaaSamples = 1;
  });
}

export async function openViewer(page, editor) {
  await page.addInitScript(
    (session) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      localStorage.setItem('viewtopia_auth', JSON.stringify(session));
      localStorage.setItem('viewtopia-app', JSON.stringify({ state: { renderer: 'cesium' }, version: 0 }));
    },
    { user: { name: editor }, token: editorToken(editor) },
  );
  await page.goto('/');
  await waitForViewer(page);
}

async function openPanel(page, tool, text) {
  await openTool(page, 'Data', tool);
  const panel = page.locator(PANEL).filter({ hasText: text });
  await expect(panel).toHaveCount(1);
  return panel;
}

export async function openModelPanel(page, { id, name }) {
  const assets = await openPanel(page, 'Assets', 'Upload and tile');
  await assets.getByTestId(`assets-row-${id}`).getByRole('button', { name: `Add ${name} to globe` }).click();
  return openPanel(page, 'Model Elements', name);
}

export async function uploadAsset(page, editor, { name, content, fields }) {
  const headers = editorHeaders(editor);
  const answer = await page.request.post(ASSETS, {
    headers,
    multipart: {
      ...fields,
      file: { name, mimeType: 'application/octet-stream', buffer: Buffer.from(content) },
    },
  });
  expect(answer.status(), await answer.text()).toBe(201);
  const { id } = await answer.json();
  await expect
    .poll(async () => (await (await page.request.get(`${ASSETS}/${id}`, { headers })).json()).status, {
      timeout: TILING_TIMEOUT_MS,
    })
    .toBe('ready');
  return id;
}

export function uploadModel(page, editor, { name, ifc, baseAssetId }) {
  const fields = {
    longitude: '12.35',
    latitude: '45.45',
    ...(baseAssetId === undefined ? {} : { base_asset_id: baseAssetId }),
  };
  return uploadAsset(page, editor, { name, content: ifc, fields });
}

/**
 * Whether the model is on the globe. A root tile is what a 3D tileset has and no
 * other primitive does, and `fromUrl` only answers with a loaded tileset, so
 * being in the scene at all is being ready.
 */
function tilesetOnGlobe(page) {
  return page.evaluate(() => {
    const primitives = window.__viewtopiaViewer?.scene?.primitives;
    if (!primitives) return false;
    for (let index = 0; index < primitives.length; index += 1) {
      if (primitives.get(index)?.root) return true;
    }
    return false;
  });
}

function tilesDrawn(page) {
  return page.evaluate(() => {
    const { primitives } = window.__viewtopiaViewer.scene;
    for (let index = 0; index < primitives.length; index += 1) {
      const primitive = primitives.get(index);
      if (primitive?.root) return primitive.tilesLoaded && primitive.statistics.numberOfFeaturesSelected > 0;
    }
    return false;
  });
}

export async function waitForTileset(page) {
  await expect.poll(() => tilesetOnGlobe(page), { timeout: TILESET_TIMEOUT_MS }).toBe(true);
  const framed = await page.evaluate(async () => {
    const viewer = window.__viewtopiaViewer;
    const primitives = viewer.scene.primitives;
    for (let index = 0; index < primitives.length; index += 1) {
      const primitive = primitives.get(index);
      if (!primitive?.root) continue;
      await viewer.flyTo(primitive, { duration: 0 });
      return true;
    }
    return false;
  });
  expect(framed, 'no tileset on the globe to fly to').toBe(true);
  // a pick scan of a globe with no tile drawn takes longer than the timeout of the poll around it
  await expect.poll(() => tilesDrawn(page), { timeout: TILESET_TIMEOUT_MS }).toBe(true);
}

/** A canvas point no panel covers with a tile feature under it, and the asset that feature is. */
export function pickPoint(page) {
  return page.evaluate((scanStep) => {
    const viewer = window.__viewtopiaViewer;
    const canvas = viewer?.scene?.canvas;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    for (let y = scanStep; y < bounds.height; y += scanStep) {
      for (let x = scanStep; x < bounds.width; x += scanStep) {
        if (document.elementFromPoint(bounds.x + x, bounds.y + y) !== canvas) continue;
        const picked = viewer.scene.pick({ x, y });
        const assetId = picked?.getProperty?.('asset_id');
        if (typeof assetId === 'string') {
          return { assetId, x: bounds.x + x, y: bounds.y + y };
        }
      }
    }
    return null;
  }, PICK_SCAN_STEP);
}

export async function clickAnElement(page) {
  let point = null;
  await expect
    .poll(
      async () => {
        point = await pickPoint(page);
        return point !== null;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.mouse.click(point.x, point.y);
  return point.assetId;
}
