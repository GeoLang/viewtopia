import { writeArrayBuffer } from 'geotiff';
import { test, expect, allowConsoleError } from './console-guard';
import { openViewer, uploadAsset } from './model-helpers';
import { openTool } from './panel-helpers';

const EDITOR = 'construction-cut-and-fill-e2e';
const WEST = 500_000;
const SOUTH = 5_000_000;
// tiletopia sums cells of 0.1 m, and UTM areas are 0.08 percent smaller than the ground here
const TOLERANCE = 0.003;

function surface(name, { from, to, height }) {
  const corners = [
    [from, 0],
    [to, 0],
    [to, 100],
    [from, 100],
  ];
  const points = corners.map(
    ([east, north], index) => `<P id="${index + 1}">${SOUTH + north} ${WEST + east} ${height(east, north)}</P>`,
  );
  return `<Surface name="${name}"><Definition surfType="TIN"><Pnts>${points.join('')}</Pnts><Faces><F>1 2 3</F><F>1 3 4</F></Faces></Definition></Surface>`;
}

function expectNear(text, expected) {
  expect(Math.abs(Number(text.replaceAll(',', '')) - expected)).toBeLessThanOrEqual(Math.abs(expected) * TOLERANCE);
}

async function openConstructionPanel(page) {
  await openTool(page, 'Plugins', 'Construction');
  return page.locator('main > *').filter({ hasText: 'Load Surveys' });
}

async function choose(page, panel, label, option) {
  await panel.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option }).first().click();
}

function compute(panel) {
  return panel.getByRole('button', { name: 'Compute cut and fill' }).click();
}

async function readTotals(panel) {
  const cells = panel.getByTestId('earthworks-table').locator('tbody td');
  await expect(cells).toHaveCount(4);
  const [, cut, fill, net] = await cells.allInnerTexts();
  return { cut, fill, net };
}

async function expectSquareMetres(line, expected) {
  expectNear(/([\d,]+) m²/.exec(await line.innerText())[1], expected);
}

function landXml(surfaces) {
  return `<?xml version="1.0"?><LandXML version="1.2"><Units><Metric linearUnit="meter"/></Units><CoordinateSystem epsgCode="32632"/><Surfaces>${surfaces.join('')}</Surfaces></LandXML>`;
}

const EARLIER = landXml([surface('Level', { from: 0, to: 120, height: () => 100 })]);
const LATER = landXml([
  surface('Ramp', { from: 0, to: 120, height: (east) => 97 + east / 20 }),
  surface('Half outside', { from: 60, to: 180, height: (_, north) => 99 + north / 50 }),
  surface('Elsewhere', { from: 500, to: 600, height: () => 101 }),
]);

test('the Construction panel computes cut and fill from two surveys', async ({ page }) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(30_000);
  await openViewer(page, EDITOR);
  await uploadAsset(page, EDITOR, { name: 'earlier.xml', content: EARLIER });
  await uploadAsset(page, EDITOR, { name: 'later.xml', content: LATER });

  const panel = await openConstructionPanel(page);
  const computeLater = async (laterSurvey) => {
    await choose(page, panel, 'New survey or design', `${laterSurvey}, later.xml`);
    await compute(panel);
  };
  const expectTotals = async (volume) => {
    const { cut, fill, net } = await readTotals(panel);
    expectNear(cut, volume);
    expectNear(fill, volume);
    expect(Math.abs(Number(net.replaceAll(',', '')))).toBeLessThanOrEqual(1);
    expect(net).not.toBe('-0');
  };
  await choose(page, panel, 'Old survey or existing ground', 'Level, earlier.xml');

  await computeLater('Ramp');
  // each half is a wedge 60 m long, 100 m wide and 3 m high at its end
  await expectTotals(9000);
  await expect(panel.getByTestId('earthworks-without-ground')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Fly to it' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { longitude, latitude } = window.__viewtopiaViewer.camera.positionCartographic;
        return [longitude, latitude].map((radians) => Number(((radians * 180) / Math.PI).toFixed(2)));
      }),
    )
    .toEqual([9, 45.15]);

  await computeLater('Half outside');
  // over the ground each wedge is 50 m long, 60 m wide and 1 m high at its end
  await expectTotals(1500);
  await expectSquareMetres(panel.getByTestId('earthworks-without-ground'), 6000);

  allowConsoleError(page, /Failed to load resource.*\/earthworks\?/);
  await computeLater('Elsewhere');
  await expect(panel.getByTestId('earthworks-error')).toHaveText('there is no ground under the design surface');
  await expect(panel.getByTestId('earthworks-table')).toHaveCount(0);
});

const SURVEY_NORTH = SOUTH + 1000;

function surveyTif({ from, to, height }) {
  const width = to - from;
  const rows = 100;
  const heights = Float32Array.from({ length: width * rows }, (_, cell) =>
    height(from + (cell % width) + 0.5, rows - Math.floor(cell / width) - 0.5),
  );
  return writeArrayBuffer(heights, {
    width,
    height: rows,
    ModelPixelScale: [1, 1, 0],
    ModelTiepoint: [0, 0, 0, WEST + from, SURVEY_NORTH, 0],
    GTModelTypeGeoKey: 1,
    ProjectedCSTypeGeoKey: 32632,
  });
}

function resurveyedHeight(east, north) {
  if (north <= 30 || north >= 60) return 100;
  if (east > 50 && east < 70) return 98;
  if (east > 80 && east < 110) return 103;
  return 100;
}

test('the Construction panel compares two drone surveys uploaded as GeoTIFF', async ({ page }) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(30_000);
  await openViewer(page, EDITOR);
  const before = surveyTif({ from: 0, to: 120, height: () => 100 });
  const after = surveyTif({ from: 40, to: 150, height: resurveyedHeight });
  await uploadAsset(page, EDITOR, { name: 'drone-before.tif', content: before });
  await uploadAsset(page, EDITOR, { name: 'drone-after.tif', content: after });

  const panel = await openConstructionPanel(page);
  const compare = async ({ newSurvey, oldSurvey, cut, fill, withoutGround, withoutDesign }) => {
    await choose(page, panel, 'New survey or design', newSurvey);
    await choose(page, panel, 'Old survey or existing ground', oldSurvey);
    await compute(panel);
    const shown = await readTotals(panel);
    expectNear(shown.cut, cut);
    expectNear(shown.fill, fill);
    expectNear(shown.net, fill - cut);
    await expectSquareMetres(panel.getByTestId('earthworks-without-ground'), withoutGround);
    await expectSquareMetres(panel.getByTestId('earthworks-without-design'), withoutDesign);
  };

  // the pit is 20 by 30 m and 2 m deep, the mound is 30 by 30 m and 3 m high
  const pit = 1200;
  const mound = 2700;
  await compare({
    newSurvey: 'drone-after.tif',
    oldSurvey: 'drone-before.tif',
    cut: pit,
    fill: mound,
    withoutGround: 3000,
    withoutDesign: 4000,
  });
  await compare({
    newSurvey: 'drone-before.tif',
    oldSurvey: 'drone-after.tif',
    cut: mound,
    fill: pit,
    withoutGround: 4000,
    withoutDesign: 3000,
  });
});
