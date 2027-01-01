import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { test, expect } from './console-guard';
import { dropIfc, expectModelAt, openMap, WITH_COORDINATES } from './local-ifc-helpers';

const WALLS_NEED_A_FIRE_RATING = `<?xml version="1.0" encoding="UTF-8"?>
<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema">
<info><title>Fire safety</title></info>
<specifications><specification name="Walls have a fire rating" ifcVersion="IFC4">
<applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability>
<requirements><property dataType="IFCLABEL" cardinality="required"><propertySet><simpleValue>Pset_WallCommon</simpleValue></propertySet>
<baseName><simpleValue>FireRating</simpleValue></baseName></property></requirements>
</specification></specifications></ids>`;

// the camera in the frame of the model, whose middle is at 7, 5 in the coordinates of the file
const cameraInFile = (page) =>
  page.evaluate(() => {
    const { scene, camera } = window.__viewtopiaViewer;
    const primitives = Array.from({ length: scene.primitives.length }, (_, index) => scene.primitives.get(index));
    const frame = primitives.find(({ root }) => root).root.computedTransform;
    const fromOrigin = [0, 1, 2].map((row) => [camera.positionWC.x, camera.positionWC.y, camera.positionWC.z][row] - frame[12 + row]);
    const [x, y, z] = [0, 4, 8].map((column) => [0, 1, 2].reduce((sum, row) => sum + frame[column + row] * fromOrigin[row], 0));
    return [x + 7, y + 5, z];
  });

function expectSamePlace(actual, expected) {
  for (const [axis, value] of expected.entries()) expect(actual[axis]).toBeCloseTo(value, 2);
}

test('a failed IDS rule becomes an issue whose view and BCF stay with the model when it is moved', async ({ page }) => {
  await openMap(page);
  await dropIfc(page, WITH_COORDINATES);
  await expectModelAt(page, '-71.25799, 42.41491, 1.5 m');
  const panel = page.getByTestId('element-panel');

  await panel.getByRole('tab', { name: 'Check' }).click();
  const idsChooser = page.waitForEvent('filechooser');
  await panel.getByRole('button', { name: 'Open an IDS file' }).click();
  await (await idsChooser).setFiles({ name: 'fire.ids', mimeType: 'text/xml', buffer: Buffer.from(WALLS_NEED_A_FIRE_RATING) });
  await expect(panel.getByTestId('ids-summary')).toHaveText('0 of 1 rules pass', { timeout: 60000 });

  await panel.getByRole('button', { name: 'Report the failures as issues' }).click();
  await panel.getByLabel('Your name or email').fill('Ada');
  await panel.getByRole('button', { name: 'Make an issue of the failed IDS rule' }).click();
  const issue = panel.getByTestId('issue-row').filter({ hasText: 'Walls have a fire rating' });
  await expect(issue).toBeVisible({ timeout: 60000 });
  const saved = await cameraInFile(page);
  expect(Math.hypot(saved[0] - 7, saved[1] - 5, saved[2])).toBeLessThan(60);

  await panel.getByRole('tab', { name: 'Tree' }).click();
  const place = page.getByTestId('local-ifc-place');
  await place.getByRole('button', { name: 'Change the place' }).click();
  for (const [field, value] of [['Longitude', '11.50'], ['Latitude', '48.1'], ['Height, m', '520'], ['Rotation, degrees', '30']]) {
    await place.getByLabel(field).fill(value);
    await place.getByLabel(field).press('Enter');
  }
  await expectModelAt(page, '11.50000, 48.10000, 521.5 m');

  await panel.getByRole('tab', { name: 'Issues' }).click();
  await issue.click();
  await expect(panel.getByTestId('issue-details')).toBeVisible();
  await expect.poll(async () => Math.abs((await cameraInFile(page))[0] - saved[0]), { timeout: 60000 }).toBeLessThan(0.01);
  expectSamePlace(await cameraInFile(page), saved);

  await panel.getByRole('button', { name: 'All issues' }).click();
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download', exact: true }).click();
  const files = unzipSync(await readFile(await (await download).path()));
  const [viewpoint] = Object.entries(files).filter(([name]) => name.endsWith('.bcfv')).map(([, bytes]) => new TextDecoder().decode(bytes));
  const point = /<CameraViewPoint>([\s\S]*?)<\/CameraViewPoint>/.exec(viewpoint)[1];
  expectSamePlace([...point.matchAll(/<[XYZ]>([^<]+)</g)].map(([, value]) => Number(value)), saved);
});
