import { notifications } from '@mantine/notifications';
import { create } from 'zustand';
import { failureText, findOpenIfc, type OpenIfcModel } from '../../ifcPage/openIfcModels';
import { authHeaders, noticeRefusal } from '../../lib/apiAuth';
import { assetUrlWithTileKey, modelTileset } from '../../lib/tiletopiaAssets';
import { uploadForm } from '../../lib/uploadForm';
import { useTiles3dLayerStore, type ModelPlacement, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { useElementStore } from '../elements/store';
import { jobErrorText, newestAssetJob } from '../elements/assetJobs';
import { placementBeside, placementFromFile } from './placementFromFile';

const ASSETS_URL = '/tiles/v1/assets';

type UploadedPlace = Record<'longitude' | 'latitude' | 'height' | 'rotation', number>;

const SAME_PLACE_DEGREES = 1e-7;
const SAME_HEIGHT_METRES = 0.01;
const SAME_ROTATION_DEGREES = 0.001;

export function uploadedPlaceOf(
  chosen: ModelPlacement,
  fromFile: ModelPlacement | null,
  [centerX, centerY]: number[],
): UploadedPlace | null {
  const isSame = (key: keyof ModelPlacement, tolerance: number) =>
    fromFile !== null && Math.abs(chosen[key] - fromFile[key]) < tolerance;
  const isWhereTheFileSays =
    isSame('longitude', SAME_PLACE_DEGREES) &&
    isSame('latitude', SAME_PLACE_DEGREES) &&
    isSame('height', SAME_HEIGHT_METRES) &&
    isSame('rotationDegrees', SAME_ROTATION_DEGREES);
  if (isWhereTheFileSays) return null;
  // tiletopia puts the origin of the model at this place
  const { longitude, latitude, height, rotationDegrees } = placementBeside(chosen, [-centerX, -centerY]);
  return { longitude, latitude, height, rotation: rotationDegrees };
}

interface IfcUploadOffer {
  layerId: string;
  name: string;
  // null when the server reads the place from the file
  place: UploadedPlace | null;
}

interface IfcUploadState {
  offer: IfcUploadOffer | null;
  isUploading: boolean;
  problem: string | null;
}

const NO_UPLOAD: IfcUploadState = { offer: null, isUploading: false, problem: null };

export const useIfcUploadStore = create<IfcUploadState>(() => NO_UPLOAD);

export const dismissIfcUpload = () => useIfcUploadStore.setState(NO_UPLOAD);

export async function offerIfcUpload({ id, name, placement }: Tiles3dLayer): Promise<void> {
  const open = findOpenIfc(id);
  if (!open || !placement) throw new Error('This IFC is no longer open.');
  const { place, center } = open.model;
  // files whose coordinates cannot be used were placed by hand
  const fromFile = place ? await placementFromFile(place, center).catch(() => null) : null;
  useIfcUploadStore.setState({ ...NO_UPLOAD, offer: { layerId: id, name, place: uploadedPlaceOf(placement, fromFile, center) } });
}

const POLL_MS = 3000;

async function untilTiled(assetId: string): Promise<void> {
  for (;;) {
    const response = await fetch(`${ASSETS_URL}/${assetId}`, { headers: authHeaders() }).catch(() => null);
    if (response) noticeRefusal(response.status);
    // tiling outlasts network drops and restarts of the server
    if (response && response.status < 500) {
      if (!response.ok) throw new Error(`the asset service answered HTTP ${response.status}`);
      const { status } = (await response.json()) as { status: string };
      if (status === 'ready') return;
      if (status === 'error') throw new Error(jobErrorText(await newestAssetJob(assetId)) ?? 'the server could not tile it');
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

async function replaceByAsset({ layerId, name, latestIfc }: OpenIfcModel, assetId: string): Promise<string> {
  await untilTiled(assetId);
  const url = await assetUrlWithTileKey(modelTileset(assetId));
  const open = findOpenIfc(layerId);
  if (!open) return `${name} is ready under Assets.`;
  if (open.latestIfc !== latestIfc) {
    return `${name} is ready under Assets, without the edits you made since the upload. The map keeps the file.`;
  }
  const { layers, removeLayer, putLayer } = useTiles3dLayerStore.getState();
  const visible = layers.find(({ id }) => id === layerId)?.visible ?? true;
  const wasOpen = useElementStore.getState().model?.layerId === layerId;
  const layer = { id: assetId, name, url, visible };
  removeLayer(layerId);
  putLayer(layer);
  if (wasOpen) useElementStore.getState().openModel(layer);
  return `${name} is ready, and the map shows it from Assets.`;
}

export async function uploadOfferedIfc(): Promise<void> {
  const { offer } = useIfcUploadStore.getState();
  const open = offer && findOpenIfc(offer.layerId);
  if (!open) throw new Error('This IFC is no longer open.');
  useIfcUploadStore.setState({ isUploading: true, problem: null });
  let assetId: string;
  try {
    const form = new FormData();
    form.append('name', open.name);
    for (const [field, value] of Object.entries(offer.place ?? {})) form.append(field, String(value));
    form.append('file', await open.latestIfc);
    assetId = ((await uploadForm(ASSETS_URL, form, () => {})) as { id: string }).id;
  } catch (failure) {
    useIfcUploadStore.setState({ isUploading: false, problem: failureText(failure) });
    return;
  }
  dismissIfcUpload();
  notifications.show({
    title: 'Uploaded',
    message: `${open.name} is stored under Assets. The map shows it from there when its tiles are ready.`,
    color: 'green',
  });
  replaceByAsset(open, assetId).then(
    (message) => notifications.show({ title: 'Tiles ready', message, color: 'green' }),
    (failure: unknown) =>
      notifications.show({ title: 'Not tiled', message: `${open.name}: ${failureText(failure)}`, color: 'red' }),
  );
}
