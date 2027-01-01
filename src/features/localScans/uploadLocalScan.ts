import { notifications } from '@mantine/notifications';
import { create } from 'zustand';
import { failureText } from '../../ifcPage/openIfcModels';
import { assetUrlWithTileKey, modelTileset } from '../../lib/tiletopiaAssets';
import { useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { untilTiled } from '../elements/assetJobs';
import { uploadScan } from '../lidar/scanOps';
import { findLocalScan, type LocalScan } from './localScans';

interface StoredFile {
  assetId: string;
  file: File;
}

interface ScanUploadState {
  offer: LocalScan | null;
  // a second try after a failure sends only the other files
  stored: StoredFile[];
  isUploading: boolean;
  problem: string | null;
}

const NO_UPLOAD: ScanUploadState = { offer: null, stored: [], isUploading: false, problem: null };

export const useScanUploadStore = create<ScanUploadState>(() => NO_UPLOAD);

export const dismissScanUpload = () => useScanUploadStore.setState(NO_UPLOAD);

export function offerScanUpload(layerId: string): void {
  const offer = findLocalScan(layerId);
  if (!offer) throw new Error('This scan is no longer open.');
  useScanUploadStore.setState({ ...NO_UPLOAD, offer });
}

async function replaceByAssets({ layerId, name }: LocalScan, stored: StoredFile[]): Promise<string> {
  const tiled: Omit<Tiles3dLayer, 'visible'>[] = [];
  for (const { assetId, file } of stored) {
    await untilTiled(assetId);
    tiled.push({ id: assetId, name: file.name, url: await assetUrlWithTileKey(modelTileset(assetId)) });
  }
  const { layers, removeLayer, putLayer } = useTiles3dLayerStore.getState();
  const local = layers.find(({ id }) => id === layerId);
  if (!local) return `${name} is ready under Assets.`;
  removeLayer(layerId);
  for (const layer of tiled) putLayer({ ...layer, visible: local.visible });
  return `${name} is ready, and the map shows it from Assets.`;
}

export async function uploadOfferedScan(): Promise<void> {
  const { offer } = useScanUploadStore.getState();
  if (!offer) throw new Error('No scan is offered for upload.');
  const { name, files, summary, chosenEpsgCode } = offer;
  const crs = chosenEpsgCode === null ? '' : `EPSG:${chosenEpsgCode}`;
  const isStored = (file: File) => useScanUploadStore.getState().stored.some((known) => known.file === file);
  useScanUploadStore.setState({ isUploading: true, problem: null });
  try {
    for (const file of files) {
      if (isStored(file) || summary.filesLeftOut.includes(file.name)) continue;
      const assetId = await uploadScan(file, crs, () => {});
      useScanUploadStore.setState(({ stored }) => ({ stored: [...stored, { assetId, file }] }));
    }
  } catch (failure) {
    useScanUploadStore.setState({ isUploading: false, problem: failureText(failure) });
    return;
  }
  const { stored } = useScanUploadStore.getState();
  dismissScanUpload();
  notifications.show({
    title: 'Uploaded',
    message: `${name} is stored under Assets. The map shows it from there when its tiles are ready.`,
    color: 'green',
  });
  replaceByAssets(offer, stored).then(
    (message) => notifications.show({ title: 'Tiles ready', message, color: 'green' }),
    (failure: unknown) =>
      notifications.show({ title: 'Not tiled', message: `${name}: ${failureText(failure)}`, color: 'red' }),
  );
}
