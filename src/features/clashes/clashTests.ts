import type { Cesium3DTileset } from 'cesium';
import { readElementJson, sendElementChange, type ElementFilter } from '../elements/elementService';

export interface ClashTest {
  id: string;
  name: string;
  first: { filter: ElementFilter | null };
  second: { baseAssetId: string | null; filter: ElementFilter | null };
  overlapToleranceMetres: number;
  clearanceMetres: number | null;
  includeTouching: boolean;
}

export interface ClashModel {
  assetId: string;
  baseAssetId: string | null;
  name: string;
  tileset: Cesium3DTileset | undefined;
}

export interface ClashRun {
  status: 'IN_PROGRESS' | 'COMPLETE' | 'ERROR';
  createdAt: string;
  secondAssetId: string;
  error: string | null;
}

export interface ListedClashTest extends ClashTest {
  firstAssetId: string;
  secondModelName: string | null;
  run: ClashRun | null;
}

export interface ClashingElement {
  id: string;
  name: string | null;
  class: string;
  storey: string | null;
}

export interface Clash {
  first: ClashingElement;
  second: ClashingElement;
  kind: 'overlap' | 'clearance';
  metres: number;
  position: { longitude: number; latitude: number; height: number };
  accepted: boolean;
}

function testPath(testId: string): string {
  return `clash-tests/${encodeURIComponent(testId)}`;
}

export async function listClashTests(assetId: string): Promise<ListedClashTest[]> {
  const { items } = await readElementJson<{ items: Omit<ListedClashTest, 'firstAssetId'>[] }>(assetId, 'clash-tests');
  return items.map((test) => ({ ...test, firstAssetId: assetId }));
}

export async function saveClashTest(assetId: string, { id, ...test }: ClashTest): Promise<void> {
  await sendElementChange(assetId, testPath(id), 'PUT', test);
}

export async function deleteClashTest(assetId: string, testId: string): Promise<void> {
  await sendElementChange(assetId, testPath(testId), 'DELETE');
}

export async function runClashTest(assetId: string, testId: string): Promise<void> {
  await sendElementChange(assetId, `${testPath(testId)}/run`, 'POST');
}

export async function listClashes(assetId: string, testId: string): Promise<Clash[]> {
  const { items } = await readElementJson<{ items: Clash[] }>(assetId, `${testPath(testId)}/clashes`);
  const overlapsFirst = (clash: Clash) => (clash.kind === 'overlap' ? 0 : 1);
  const severity = (clash: Clash) => (clash.kind === 'overlap' ? -clash.metres : clash.metres);
  return items.sort((one, other) => overlapsFirst(one) - overlapsFirst(other) || severity(one) - severity(other));
}

export async function setClashAccepted(
  assetId: string,
  testId: string,
  { first, second }: Clash,
  accepted: boolean,
): Promise<void> {
  const pair = `${encodeURIComponent(first.id)}/${encodeURIComponent(second.id)}`;
  await sendElementChange(assetId, `${testPath(testId)}/accepted/${pair}`, accepted ? 'PUT' : 'DELETE');
}

export function clashKey({ first, second }: Clash): string {
  return `${first.id} ${second.id}`;
}

export function elementName({ name, class: ifcClass }: ClashingElement): string {
  return name ?? ifcClass;
}

export function clashSizeText({ kind, metres }: Clash): string {
  const millimetres = `${Math.round(metres * 1000).toLocaleString('en')} mm`;
  return kind === 'overlap' ? `overlap ${millimetres}` : `gap ${millimetres}`;
}
