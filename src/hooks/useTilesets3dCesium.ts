import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import {
  Cesium3DTileset,
  CustomShader,
  HeightReference,
  I3SDataProvider,
  UniformType,
  type Scene,
  type Viewer,
  type VoxelPrimitive,
} from 'cesium';
import { standOnGround } from '../features/localScans/standOnGround';
import { joinTilesets, moveTileset } from '../features/scene/tilesetSection';
import { applyVoxelStyle, isVoxelTileset, loadVoxelPrimitive } from '../features/voxels/voxelPrimitive';
import type { VoxelStyle } from '../features/voxels/voxelStyle';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { placementOf, useTiles3dLayerStore, type Tiles3dLayer } from '../store/tiles3dLayers';
import { redrawGlobes } from '../viewer/redrawGlobes';
import { matrixToPlacement } from '../viewer/modelPlacement';
import {
  REPLACE_TILE_COLOR_UNIFORM,
  setTilesetStyleInputs,
  type TileStyleDefinition,
} from '../viewer/tilesetStyle';

function sceneLayerTilesets(sceneLayer: I3SDataProvider): Cesium3DTileset[] {
  // the camera flies to the first, and some sublayers of a building are one door wide
  return sceneLayer.layers
    .flatMap(({ tileset }) => tileset ?? [])
    .sort((one, other) => other.boundingSphere.radius - one.boundingSphere.radius);
}

/** What this hook has on one scene, so a store change reaches the primitives it already put there. */
interface DrawnTilesets {
  viewer: Viewer | null;
  tilesets: Map<string, Cesium3DTileset>;
  voxels: Map<string, { primitive: VoxelPrimitive; style: VoxelStyle | undefined }>;
  sceneLayers: Map<string, I3SDataProvider>;
  /** the url each layer id was last loaded from, which changes with the asset's tile key */
  urls: Map<string, string>;
  /** ids whose tileset.json is still in flight, so a second pass does not load it again */
  loading: Set<string>;
  /** ids whose load failed, at the retry count they failed at */
  failed: Map<string, number>;
}

function nothingDrawn(viewer: Viewer | null): DrawnTilesets {
  return {
    viewer,
    tilesets: new Map(),
    voxels: new Map(),
    sceneLayers: new Map(),
    urls: new Map(),
    loading: new Set(),
    failed: new Map(),
  };
}

const isSceneLayer = (url: string) => url.includes('/SceneServer');

function firstLine(failure: unknown): string {
  return (failure instanceof Error ? failure.message : String(failure)).split('\n')[0];
}

// cesium's default of 16 held 145 MB of geometry at first view on balconies-a2, 24 held 81 MB with no element missing
const MAXIMUM_SCREEN_SPACE_ERROR = 24;

// gltf has clients shade a primitive without normals by its faces, and cesium 1.147 draws it unlit
const FACE_SHADING_GLSL = `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
#ifdef USE_CPU_STYLING
  // cesium multiplies the style colour with the tile's, so a green roof styled yellow stays green
  if (${REPLACE_TILE_COLOR_UNIFORM} > 0.5) {
    vec3 styleColor = texture(model_batchTexture, computeSt(float(fsInput.featureIds.SELECTED_FEATURE_ID))).rgb;
    if (any(lessThan(styleColor, vec3(1.0)))) material.diffuse = vec3(1.0);
  }
#endif
// photogrammetry textures carry their own lighting
#if !defined(HAS_NORMALS) && !defined(HAS_BASE_COLOR_TEXTURE)
  vec3 positionEC = fsInput.attributes.positionEC;
  vec3 faceNormal = cross(dFdx(positionEC), dFdy(positionEC));
  // points and lines have no face
  if (dot(faceNormal, faceNormal) > 0.0) {
    float facingTheLight = max(dot(normalize(faceNormal), czm_lightDirectionEC), 0.0);
    material.diffuse *= 0.45 + 0.55 * facingTheLight;
  }
#endif
}`;

export const VECTOR_EXTENSION = '3DTILES_content_gltf_vector';

const VECTOR_STYLE: TileStyleDefinition = {
  color: "color('#f28e2b', 0.6)",
  lineWidth: 3,
  pointSize: 8,
};

export async function loadTileset(url: string, tilesetJson: object, scene: Scene): Promise<Cesium3DTileset> {
  const { extensionsUsed } = tilesetJson as { extensionsUsed?: string[] };
  const isVector = extensionsUsed?.includes(VECTOR_EXTENSION) ?? false;
  const tileset = await Cesium3DTileset.fromUrl(url, {
    maximumScreenSpaceError: MAXIMUM_SCREEN_SPACE_ERROR,
    // vector tiles lie on the ellipsoid, which raised terrain covers
    ...(isVector ? { scene, heightReference: HeightReference.CLAMP_TO_TERRAIN } : {}),
  });
  tileset.customShader = new CustomShader({
    uniforms: { [REPLACE_TILE_COLOR_UNIFORM]: { type: UniformType.FLOAT, value: 0 } },
    fragmentShaderText: FACE_SHADING_GLSL,
  });
  if (isVector) setTilesetStyleInputs(tileset, { defaults: VECTOR_STYLE });
  return tileset;
}

/**
 * Draws the 3D tilesets the layer store holds on a Cesium viewer. Loading is
 * reconciled rather than redone: a visibility change sets `show` on the
 * primitive that is already there, so the tiles and any style on them stay.
 */
export function useTilesets3dCesium(viewerRef: MutableRefObject<Viewer | null>) {
  const layers = useTiles3dLayerStore((s) => s.layers);
  // retry on a layer row asks for the tileset.json again
  const reloadRequests = useLayerLoadErrorStore((s) => s.reloadRequests);
  // useCesium renders again with the new instance whenever the tab or the
  // renderer changes, so the viewer read here is the one to draw on
  const viewer = viewerRef.current;
  const drawnRef = useRef<DrawnTilesets>(nothingDrawn(null));

  useEffect(() => {
    const { setLoaded, setLoadedVoxels } = useTiles3dLayerStore.getState();
    const { setError, clearError } = useLayerLoadErrorStore.getState();
    const previous = drawnRef.current;
    // a renderer or tab switch builds a new viewer, and the old scene took its
    // primitives with it
    if (previous.viewer !== viewer) {
      for (const id of previous.tilesets.keys()) setLoaded(id, null);
      for (const id of previous.sceneLayers.keys()) setLoaded(id, null);
      for (const id of previous.voxels.keys()) setLoadedVoxels(id, null);
      drawnRef.current = nothingDrawn(viewer);
    }
    const drawn = drawnRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    const placeTileset = (layer: Tiles3dLayer, tileset: Cesium3DTileset) => {
      const placement = placementOf(layer, useTiles3dLayerStore.getState().layers);
      if (placement) moveTileset(tileset, matrixToPlacement(placement), () => viewer.scene.requestRender());
    };

    const isListed = (id: string) =>
      layers.some((layer) => layer.id === id && layer.url === drawn.urls.get(id));
    for (const [id, tileset] of [...drawn.tilesets]) {
      if (isListed(id)) continue;
      drawn.tilesets.delete(id);
      setLoaded(id, null);
      viewer.scene.primitives.remove(tileset);
    }
    for (const [id, { primitive }] of [...drawn.voxels]) {
      if (isListed(id)) continue;
      drawn.voxels.delete(id);
      setLoadedVoxels(id, null);
      viewer.scene.primitives.remove(primitive);
    }

    for (const [id, sceneLayer] of [...drawn.sceneLayers]) {
      if (isListed(id)) continue;
      drawn.sceneLayers.delete(id);
      setLoaded(id, null);
      viewer.scene.primitives.remove(sceneLayer);
    }

    const drawVoxelsWithStyle = (layer: Tiles3dLayer, primitive: VoxelPrimitive) => {
      drawn.voxels.set(layer.id, { primitive, style: layer.voxelStyle });
      try {
        applyVoxelStyle(primitive, layer.voxelStyle);
        redrawGlobes();
        clearError(layer.id);
      } catch (failure) {
        setError(layer.id, firstLine(failure));
      }
    };

    const load = async (layer: Tiles3dLayer) => {
      const listed = () =>
        useTiles3dLayerStore
          .getState()
          .layers.find((known) => known.id === layer.id && known.url === layer.url);
      drawn.loading.add(layer.id);
      drawn.urls.set(layer.id, layer.url);
      try {
        if (isSceneLayer(layer.url)) {
          const sceneLayer = await I3SDataProvider.fromUrl(layer.url, {
            cesium3dTilesetOptions: { maximumScreenSpaceError: MAXIMUM_SCREEN_SPACE_ERROR },
          });
          const current = listed();
          if (drawnRef.current !== drawn || viewer.isDestroyed() || !current) {
            sceneLayer.destroy();
            return;
          }
          sceneLayer.show = current.visible;
          viewer.scene.primitives.add(sceneLayer);
          drawn.sceneLayers.set(layer.id, sceneLayer);
          clearError(layer.id);
          const [first, ...others] = sceneLayerTilesets(sceneLayer);
          joinTilesets(first, others);
          setLoaded(layer.id, first);
          return;
        }
        const tilesetJson = await Cesium3DTileset.loadJson(layer.url);
        const loaded = isVoxelTileset(tilesetJson)
          ? { voxels: await loadVoxelPrimitive(layer.url) }
          : { tileset: await loadTileset(layer.url, tilesetJson, viewer.scene) };
        const primitive = loaded.voxels ?? loaded.tileset;
        // the scene and the layer this was loaded for may be gone by now
        const current = listed();
        if (drawnRef.current !== drawn || viewer.isDestroyed() || !current) {
          primitive.destroy();
          return;
        }
        primitive.show = current.visible;
        viewer.scene.primitives.add(primitive);
        if (loaded.voxels) {
          drawVoxelsWithStyle(current, loaded.voxels);
          setLoadedVoxels(layer.id, loaded.voxels);
        } else {
          clearError(layer.id);
          placeTileset(current, loaded.tileset);
          drawn.tilesets.set(layer.id, loaded.tileset);
          if (current.isLocalScan) await standOnGround(viewer, layer.id, loaded.tileset);
          const isStillDrawn = drawnRef.current === drawn && drawn.tilesets.get(layer.id) === loaded.tileset;
          if (isStillDrawn) setLoaded(layer.id, loaded.tileset);
        }
      } catch (failure) {
        if (!listed()) return;
        drawn.failed.set(layer.id, reloadRequests);
        setError(layer.id, firstLine(failure));
      } finally {
        if (drawn.urls.get(layer.id) === layer.url) drawn.loading.delete(layer.id);
      }
    };

    for (const layer of layers) {
      const sceneLayer = drawn.sceneLayers.get(layer.id);
      if (sceneLayer) {
        sceneLayer.show = layer.visible;
        const [first] = sceneLayerTilesets(sceneLayer);
        if (useTiles3dLayerStore.getState().loaded[layer.id] !== first) setLoaded(layer.id, first);
        continue;
      }
      const voxels = drawn.voxels.get(layer.id);
      if (voxels) {
        voxels.primitive.show = layer.visible;
        if (voxels.style !== layer.voxelStyle) drawVoxelsWithStyle(layer, voxels.primitive);
        const { loadedVoxels } = useTiles3dLayerStore.getState();
        if (loadedVoxels[layer.id] !== voxels.primitive) setLoadedVoxels(layer.id, voxels.primitive);
        continue;
      }
      const known = drawn.tilesets.get(layer.id);
      if (known) {
        known.show = layer.visible;
        placeTileset(layer, known);
        // removeLayer drops the loaded entry, and applyProject puts a layer back under its id before this runs
        if (useTiles3dLayerStore.getState().loaded[layer.id] !== known) setLoaded(layer.id, known);
        continue;
      }
      const sameUrl = drawn.urls.get(layer.id) === layer.url;
      if (sameUrl && drawn.loading.has(layer.id)) continue;
      // a url that already failed waits for the retry on its layer row
      if (sameUrl && drawn.failed.get(layer.id) === reloadRequests) continue;
      void load(layer);
    }
    redrawGlobes();
  }, [layers, viewer, reloadRequests]);
}
