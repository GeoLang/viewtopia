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
  expect(Math.abs(Number(text.replaceAll(',', '')) - expected)).toBeLessThanOrEqual(expected * TOLERANCE);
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
  await uploadAsset(page, EDITOR, { name: 'earlier.xml', text: EARLIER });
  await uploadAsset(page, EDITOR, { name: 'later.xml', text: LATER });

  await openTool(page, 'Plugins', 'Construction');
  const panel = page.locator('main > *').filter({ hasText: 'Load Surveys' });
  const choose = async (label, option) => {
    await panel.getByRole('textbox', { name: label, exact: true }).click();
    await page.getByRole('option', { name: option }).first().click();
  };
  const compute = async (laterSurvey) => {
    await choose('Design', `${laterSurvey}, later.xml`);
    await panel.getByRole('button', { name: 'Compute cut and fill' }).click();
  };
  const expectTotals = async (volume) => {
    const cells = panel.getByTestId('earthworks-table').locator('tbody td');
    await expect(cells).toHaveCount(4);
    const [, cut, fill, net] = await cells.allInnerTexts();
    expectNear(cut, volume);
    expectNear(fill, volume);
    expect(Math.abs(Number(net.replaceAll(',', '')))).toBeLessThanOrEqual(1);
    expect(net).not.toBe('-0');
  };
  await choose('Existing ground', 'Level, earlier.xml');

  await compute('Ramp');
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

  await compute('Half outside');
  // over the ground each wedge is 50 m long, 60 m wide and 1 m high at its end
  await expectTotals(1500);
  const withoutGround = await panel.getByTestId('earthworks-without-ground').innerText();
  expectNear(/([\d,]+) m²/.exec(withoutGround)[1], 6000);

  allowConsoleError(page, /Failed to load resource.*\/earthworks\?/);
  await compute('Elsewhere');
  await expect(panel.getByTestId('earthworks-error')).toHaveText('there is no ground under the design surface');
  await expect(panel.getByTestId('earthworks-table')).toHaveCount(0);
});
