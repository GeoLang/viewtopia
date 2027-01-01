import { useEffect, useRef, useState } from 'react';
import {
  Text,
  Stack,
  Select,
  Slider,
  Button,
  TextInput,
} from '@mantine/core';
import { IconWorld } from '@tabler/icons-react';
import {
  createWorldTerrainAsync,
  CesiumTerrainProvider,
  EllipsoidTerrainProvider,
  type TerrainProvider,
} from 'cesium';
import { PanelCard, PanelHeader } from '../PanelCard';
import { redrawGlobes } from '../../viewer/redrawGlobes';
import { getActiveCesiumViewer, getActiveMapLibre } from '../../viewer/registry';
import { useAppStore, type Renderer } from '../../store/app';
import { authHeaders, noticeRefusal } from '../../lib/apiAuth';
import { HAS_SERVER } from '../../lib/deployment';
import { addMapTerrain, PLATFORM_RELIEF, PUBLIC_RELIEF, TERRAIN_RGB_URL, type MapTerrain } from '../../lib/mapTerrain';
import { publicTerrainProvider } from '../../features/terrain/publicTerrainProvider';
import { TerrainCredit } from '../../features/terrain/TerrainCredit';
import {
  checkPlatformTerrain,
  PLATFORM_TERRAIN_URL,
  TERRAIN_BUNDLE_LIST_URL,
  terrainBundleProvider,
  terrainBundleUrl,
  terrainProviderFromLayerJson,
} from '../../features/terrain/bundles';

const GLOBAL_TERRAIN_URL = '/tiles/v1/terrain/global/';

const BUNDLE_PREFIX = 'bundle:';

const bundleName = (value: string | null) =>
  value?.startsWith(BUNDLE_PREFIX) ? value.slice(BUNDLE_PREFIX.length) : null;

const TILES_FAILED = 'Terrain tiles did not load, so relief is missing in part or everywhere';
const PLATFORM_ENABLED = 'Platform terrain enabled';
const PUBLIC_ENABLED = 'Public terrain tiles enabled';

// cesium's rejections carry the inner error on later lines, often as a bare "undefined"
const firstLine = (failure: unknown) =>
  (failure instanceof Error ? failure.message : String(failure)).split('\n')[0];

/** What the renderer shows with terrain off; only Cesium has an ellipsoid. */
const offStatus = (renderer: Renderer) =>
  renderer === 'cesium' ? 'Ellipsoid (default)' : 'Terrain off';

export function GlobalTerrainPanel({ onClose }: { onClose: () => void }) {
  const renderer = useAppStore((s) => s.renderer);
  const onMap = renderer === 'maplibre';
  const [provider, setProvider] = useState<string | null>('stack');
  const [url, setUrl] = useState('');
  const [exaggeration, setExaggeration] = useState(1);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(() => offStatus(renderer));
  const [failed, setFailed] = useState(false);
  const [platformProblem, setPlatformProblem] = useState<string | null>(null);
  const [bundles, setBundles] = useState<string[]>([]);
  const mapTerrainRef = useRef<MapTerrain | null>(null);
  const openRendererRef = useRef<Renderer | null>(null);
  const selectedBundle = bundleName(provider);

  // a viewtopia deployed without tiletopia answers 404 here, and a tiletopia with
  // no bundles on disk answers [], so no bundles at all is the ordinary case
  useEffect(() => {
    if (!HAS_SERVER) return;
    let cancelled = false;
    const loadBundles = async () => {
      try {
        const response = await fetch(TERRAIN_BUNDLE_LIST_URL, { headers: authHeaders() });
        noticeRefusal(response.status);
        if (!response.ok) return;
        const names: unknown = await response.json();
        if (cancelled || !Array.isArray(names)) return;
        setBundles(names.filter((name): name is string => typeof name === 'string'));
      } catch {
        // no terrain service reachable, the other providers still work
      }
    };
    void loadBundles();
    return () => {
      cancelled = true;
    };
  }, []);

  // Vertical exaggeration is a scene setting: apply live, no provider needed.
  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (viewer) viewer.scene.verticalExaggeration = exaggeration;
    redrawGlobes();
    mapTerrainRef.current?.setExaggeration(exaggeration);
  }, [exaggeration]);

  // A renderer switch destroys the map, taking its relief with it, so the panel
  // drops back to its off state rather than claiming terrain that is gone.
  useEffect(() => {
    setStatus(offStatus(renderer));
    setFailed(false);
    setPlatformProblem(null);
    openRendererRef.current = renderer;
    return () => {
      openRendererRef.current = null;
      mapTerrainRef.current?.remove();
      mapTerrainRef.current = null;
    };
  }, [renderer]);

  const enabledStatus = () => {
    if (selectedBundle) return `Terrain bundle ${selectedBundle} enabled`;
    if (provider === 'stack') return PLATFORM_ENABLED;
    if (provider === 'global') return 'Global terrain enabled';
    if (provider === 'custom') return 'Custom terrain enabled';
    return 'Cesium World Terrain enabled';
  };

  const showTileFailure = () => {
    setFailed(true);
    setStatus(TILES_FAILED);
  };

  const enableMapRelief = async () => {
    const problem = HAS_SERVER ? await checkPlatformTerrain().then(() => null, firstLine) : null;
    if (openRendererRef.current !== 'maplibre') return;
    const hasPlatformTerrain = HAS_SERVER && problem === null;
    mapTerrainRef.current?.remove();
    mapTerrainRef.current = addMapTerrain(
      hasPlatformTerrain ? PLATFORM_RELIEF : PUBLIC_RELIEF,
      exaggeration,
      showTileFailure,
    );
    if (!mapTerrainRef.current) {
      setFailed(true);
      setStatus('No active viewer');
      return;
    }
    setPlatformProblem(problem);
    setFailed(false);
    setStatus(hasPlatformTerrain ? PLATFORM_ENABLED : PUBLIC_ENABLED);
  };

  const enableGlobeTerrain = async () => {
    const viewer = getActiveCesiumViewer();
    if (!viewer) {
      setStatus('No active viewer');
      setFailed(true);
      return;
    }
    const show = (terrain: TerrainProvider, enabled: string) => {
      viewer.terrainProvider = terrain;
      terrain.errorEvent.addEventListener(() => {
        if (viewer.terrainProvider === terrain) showTileFailure();
      });
      setFailed(false);
      setStatus(enabled);
    };
    if (provider === 'stack' && !HAS_SERVER) {
      show(publicTerrainProvider(), PUBLIC_ENABLED);
      return;
    }
    try {
      let terrain: TerrainProvider;
      if (selectedBundle) terrain = await terrainBundleProvider(selectedBundle);
      else if (provider === 'stack') terrain = await terrainProviderFromLayerJson(PLATFORM_TERRAIN_URL);
      else if (provider === 'global') terrain = await terrainProviderFromLayerJson(GLOBAL_TERRAIN_URL);
      else if (provider === 'custom') terrain = await CesiumTerrainProvider.fromUrl(url);
      else terrain = await createWorldTerrainAsync();
      show(terrain, enabledStatus());
    } catch (failure) {
      if (provider === 'stack') {
        show(publicTerrainProvider(), PUBLIC_ENABLED);
        setPlatformProblem(firstLine(failure));
        return;
      }
      console.error('Terrain provider failed', failure);
      setFailed(true);
      setStatus(`Terrain failed: ${firstLine(failure)}`);
    }
  };

  const enableTerrain = async () => {
    setPlatformProblem(null);
    setLoading(true);
    await (onMap ? enableMapRelief() : enableGlobeTerrain());
    setLoading(false);
  };

  const resetTerrain = () => {
    setPlatformProblem(null);
    if (onMap) {
      if (!getActiveMapLibre()) {
        setStatus('No active viewer');
        setFailed(true);
        return;
      }
      mapTerrainRef.current?.remove();
      mapTerrainRef.current = null;
      setFailed(false);
      setStatus(offStatus(renderer));
      return;
    }
    const viewer = getActiveCesiumViewer();
    if (!viewer) {
      setStatus('No active viewer');
      setFailed(true);
      return;
    }
    viewer.terrainProvider = new EllipsoidTerrainProvider();
    setFailed(false);
    setStatus(offStatus(renderer));
  };

  return (
    <PanelCard width={260}>
      <PanelHeader
        icon={<IconWorld size={16} />}
        title="Global Terrain"
        onClose={onClose}
      />

      <Stack gap="xs">
        {onMap ? (
          // MapLibre reads terrain-RGB tiles, so the quantized-mesh providers the
          // select offers have nothing to say here
          HAS_SERVER && (
            <Text size="xs" c="dimmed">
              {TERRAIN_RGB_URL}
            </Text>
          )
        ) : (
          <>
            <Select
              size="xs"
              label="Provider"
              data={[
                { value: 'stack', label: HAS_SERVER ? 'Platform terrain' : 'Public terrain tiles' },
                ...(HAS_SERVER ? [{ value: 'global', label: 'Global terrain' }] : []),
                { value: 'cesium', label: 'Cesium World Terrain' },
                { value: 'custom', label: 'Custom URL' },
                ...(bundles.length
                  ? [
                      {
                        group: 'Terrain bundles',
                        items: bundles.map((name) => ({
                          value: `${BUNDLE_PREFIX}${name}`,
                          label: name,
                        })),
                      },
                    ]
                  : []),
              ]}
              value={provider}
              onChange={setProvider}
            />

            {HAS_SERVER && provider === 'stack' && (
              <Text size="xs" c="dimmed">
                {PLATFORM_TERRAIN_URL}
              </Text>
            )}

            {provider === 'global' && (
              <>
                <Text size="xs" c="dimmed">
                  {GLOBAL_TERRAIN_URL}
                </Text>
                <Text size="xs" c="dimmed">
                  Levels 7 to 14 have relief from Copernicus GLO-30. Levels 0 to 6 are the geoid
                  surface, with no relief.
                </Text>
              </>
            )}

            {selectedBundle && (
              <Text size="xs" c="dimmed">
                {terrainBundleUrl(selectedBundle)}
              </Text>
            )}

            {provider === 'custom' && (
              <TextInput
                size="xs"
                label="Terrain URL"
                placeholder="https://…/terrain"
                value={url}
                onChange={(e) => setUrl(e.currentTarget.value)}
              />
            )}
          </>
        )}

        <Button
          size="xs"
          color="violet"
          onClick={enableTerrain}
          loading={loading}
          fullWidth
        >
          Enable Terrain
        </Button>

        <Text size="xs" c="dimmed">Exaggeration: {exaggeration.toFixed(1)}×</Text>
        <Slider size="xs" min={0.5} max={10} step={0.5} value={exaggeration} onChange={setExaggeration} color="violet" />

        <Button
          size="xs"
          variant="subtle"
          color="gray"
          onClick={resetTerrain}
          fullWidth
        >
          {onMap ? 'Disable Terrain' : 'Reset to Ellipsoid'}
        </Button>

        <Text size="xs" c={failed ? 'red' : 'green'} data-testid="terrain-status">{status}</Text>
        {platformProblem && (
          <>
            <Text size="xs" c="dimmed" data-testid="platform-terrain-problem">
              The platform terrain did not answer: {platformProblem}
            </Text>
            <TerrainCredit />
          </>
        )}
        {!HAS_SERVER && <TerrainCredit />}
      </Stack>
    </PanelCard>
  );
}
