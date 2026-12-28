import {
  ActionIcon,
  Box,
  Button,
  FileButton,
  Group,
  NumberInput,
  Progress,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconPlayerPlay, IconSatellite, IconTrash, IconUpload } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { PanelEmptyState } from '../../components/PanelStates';
import { listReadyAssets, type ReadyAsset } from '../../lib/tiletopiaAssets';
import { readAccount } from '../auth/accountApi';
import { useAccountDialogStore } from '../auth/accountDialog';
import { useAuthStore } from '../auth/store';
import { RunStatus } from '../rasterTools/RunStatus';
import { followRun, useRasterOpRunStore } from '../rasterTools/runStore';
import { flyToRaster } from '../rasterTools/showOnMap';
import {
  LONGEST_NAME,
  SCENE_FILES,
  TERRAIN_HEIGHTS,
  deleteScene,
  firstImage,
  imageLabel,
  listScenes,
  resultName,
  startScene,
  uploadScene,
  type RawScene,
} from './rawScenes';

const SERVER_TERRAIN = 'terrain';
const TERRAIN_ASSET_TYPES = ['terrain', 'imagery'];
const HEIGHT_OPTIONS = Object.entries(TERRAIN_HEIGHTS).map(([value, { label }]) => ({ value, label }));

function RawSceneForm() {
  const [isViewer, setIsViewer] = useState(false);
  const [scenes, setScenes] = useState<RawScene[]>([]);
  const [scene, setScene] = useState<RawScene | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [terrains, setTerrains] = useState<ReadyAsset[]>([]);
  const [terrain, setTerrain] = useState(SERVER_TERRAIN);
  const [heights, setHeights] = useState('file');
  const [cellSize, setCellSize] = useState<number | string>('');
  const [name, setName] = useState('');
  const [uploadFraction, setUploadFraction] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const resetUpload = useRef<() => void>(null);
  const run = useRasterOpRunStore((state) => state.run);
  const isRunning = run?.phase === 'starting' || run?.phase === 'running';

  useEffect(() => {
    const showProblem = (failure: Error) => setProblem(failure.message);
    readAccount()
      .then(({ role }) => setIsViewer(role === 'viewer'))
      .catch(showProblem);
    listScenes().then(setScenes).catch(showProblem);
    listReadyAssets()
      .then((assets) => setTerrains(assets.filter(({ assetType }) => TERRAIN_ASSET_TYPES.includes(assetType))))
      .catch(showProblem);
  }, []);

  const chooseScene = (chosen: RawScene) => {
    setScene(chosen);
    setImageName(firstImage(chosen));
    setCellSize('');
    setName('');
    flyToRaster(chosen.images[0].bounds);
  };

  const upload = async (files: File[]) => {
    // browsers fire no change event when the file already in the input is picked again
    resetUpload.current?.();
    if (files.length === 0) return;
    setProblem(null);
    setUploadFraction(0);
    try {
      const uploaded = await uploadScene(files, setUploadFraction);
      setScenes((current) => [...current, uploaded]);
      chooseScene(uploaded);
    } catch (failure) {
      setProblem((failure as Error).message);
    } finally {
      setUploadFraction(null);
    }
  };

  const remove = async ({ id }: RawScene) => {
    setProblem(null);
    try {
      await deleteScene(id);
      setScenes((current) => current.filter((other) => other.id !== id));
      setScene(null);
      setImageName(null);
    } catch (failure) {
      setProblem((failure as Error).message);
    }
  };

  const image = scene?.images.find((candidate) => candidate.name === imageName);
  const imageOptions = scene?.images.map((option) => ({ value: option.name, label: imageLabel(option, scene.images) }));
  const suggestedName = scene && image ? resultName(scene, image) : '';
  const isCellSizeWrong = cellSize !== '' && !(Number(cellSize) > 0);
  const isUploading = uploadFraction !== null;
  const uploadText = uploadFraction === 1 ? 'Reading the files' : 'Uploading';

  const start = () => {
    if (!scene || !image) return;
    void followRun(() =>
      startScene(scene.id, {
        image: image.name,
        terrain: terrain === SERVER_TERRAIN ? SERVER_TERRAIN : { asset: terrain },
        ...(terrain === SERVER_TERRAIN ? {} : TERRAIN_HEIGHTS[heights].sent),
        ...(cellSize === '' ? {} : { cell_size: Number(cellSize) }),
        name: name.trim() || suggestedName,
      }),
    );
  };

  return (
    <Stack gap="xs">
      {isViewer && (
        <Text size="xs" c="yellow">
          Your account can only view. To upload scenes it needs the editor role.
        </Text>
      )}
      <Text size="xs" c="dimmed">
        Puts a raw Pleiades, SPOT or WorldView image, or a GeoTIFF with RPC numbers, where it belongs on the ground.
        Upload the whole delivery as one zip, or a GeoTIFF together with its RPC file.
      </Text>
      <Text size="xs" c="dimmed">
        For radar, upload the zip of a Sentinel-1 GRD product. The ready radar images in the Satellite images panel are
        enough for most uses, and are also corrected for slopes. Use a product when you need another pass or your own terrain.
      </Text>
      <FileButton resetRef={resetUpload} multiple accept={SCENE_FILES} onChange={(files) => void upload(files)}>
        {(props) => (
          <Button
            {...props}
            size="xs"
            variant="default"
            leftSection={<IconUpload size={14} />}
            disabled={isViewer || isUploading}
          >
            Upload a scene
          </Button>
        )}
      </FileButton>
      {isUploading && (
        <Stack gap={4}>
          <Text size="xs">{uploadText}</Text>
          <Progress size="sm" color="violet" value={uploadFraction * 100} animated aria-label="Upload" />
        </Stack>
      )}
      {problem && (
        <Text size="xs" c="red" role="alert" style={{ overflowWrap: 'anywhere' }}>
          {problem}
        </Text>
      )}
      {scenes.length > 0 && (
        <Group gap={6} align="flex-end" wrap="nowrap">
          <Select
            size="xs"
            flex={1}
            label="Uploaded scene"
            placeholder="Pick a scene"
            allowDeselect={false}
            data={scenes.map(({ id, name: label }) => ({ value: id, label }))}
            value={scene?.id ?? null}
            onChange={(id) => {
              const chosen = scenes.find((candidate) => candidate.id === id);
              if (chosen) chooseScene(chosen);
            }}
          />
          {scene && (
            <ActionIcon variant="default" size={30} aria-label="Delete the uploaded scene" onClick={() => void remove(scene)}>
              <IconTrash size={14} />
            </ActionIcon>
          )}
        </Group>
      )}
      {scene && (
        <>
          <Text size="xs" c="dimmed">
            The upload is deleted 48 hours after its last use. Layers made from it stay.
          </Text>
          {scene.unusable.length > 0 && (
            <Text size="xs" c="yellow" data-testid="raw-scene-unusable" style={{ overflowWrap: 'anywhere' }}>
              Not usable: {scene.unusable.join('. ')}
            </Text>
          )}
          <Select
            size="xs"
            label="Image"
            allowDeselect={false}
            data={imageOptions}
            value={imageName}
            onChange={(chosen) => {
              setImageName(chosen);
              setCellSize('');
            }}
          />
          <Select
            size="xs"
            label="Terrain"
            searchable
            allowDeselect={false}
            data={[
              { value: SERVER_TERRAIN, label: 'Terrain of this server' },
              { group: 'My rasters', items: terrains.map(({ id, name: label }) => ({ value: id, label })) },
            ]}
            value={terrain}
            onChange={(chosen) => {
              if (chosen) setTerrain(chosen);
            }}
          />
          {terrain !== SERVER_TERRAIN && (
            <Select
              size="xs"
              label="Its heights are"
              allowDeselect={false}
              data={HEIGHT_OPTIONS}
              value={heights}
              onChange={(chosen) => {
                if (chosen) setHeights(chosen);
              }}
            />
          )}
          <NumberInput
            size="xs"
            label="Cell size, m"
            placeholder={image && String(Number(image.cell_size.toPrecision(3)))}
            clampBehavior="none"
            min={0}
            error={isCellSizeWrong && 'The cell size has to be above 0.'}
            value={cellSize}
            onChange={setCellSize}
          />
          <TextInput
            size="xs"
            label="Name of the result"
            placeholder={suggestedName}
            maxLength={LONGEST_NAME}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Button
            size="xs"
            color="violet"
            leftSection={<IconPlayerPlay size={14} />}
            disabled={isViewer || !image || isCellSizeWrong || isRunning}
            onClick={start}
          >
            Set it onto the terrain
          </Button>
        </>
      )}
      {isRunning && (
        <Text size="xs" c="dimmed">
          A large scene takes some minutes. You can close this panel, the layer appears when it is ready.
        </Text>
      )}
      <RunStatus onCellSize={setCellSize} />
    </Stack>
  );
}

export function RawScenePanel({ onClose }: { onClose: () => void }) {
  const isSignedIn = useAuthStore((state) => state.token !== null);
  return (
    <PanelCard width={340} maxHeight="calc(100vh - 120px)" testId="raw-scene-panel">
      <PanelHeader icon={<IconSatellite size={16} />} title="Raw satellite scene" onClose={onClose} />
      {isSignedIn ? (
        <Box flex={1} style={{ overflowY: 'auto' }}>
          <RawSceneForm />
        </Box>
      ) : (
        <PanelEmptyState
          message="Scenes need an account. The uploads and the results are stored in it."
          actionLabel="Sign in"
          onAction={() => useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' })}
        />
      )}
    </PanelCard>
  );
}
