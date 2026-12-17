import {
  ArcType,
  type Cartesian2,
  Cartesian2 as ScreenPoint,
  Cartesian3,
  Cesium3DTileset,
  Cesium3DTileStyle,
  Color,
  EllipsoidTerrainProvider,
  HeadingPitchRange,
  Math as CesiumMath,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  UrlTemplateImageryProvider,
  Viewer,
} from 'cesium';
import { BASEMAP_TILES } from '../hooks/basemapTiles';

export interface MapPlace {
  longitude: number;
  latitude: number;
}

export type Background = 'osm' | 'satellite' | 'none';

const FIRST_VIEW_HEADING_DEGREES = 30;
const FIRST_VIEW_PITCH_DEGREES = -35;
const FIRST_VIEW_RANGE_IN_RADII = 2;
const WORLD_VIEW_HEIGHT_METRES = 12_000_000;
const PICK_REACH_PIXELS = 5;
const MARK_COLOR = Color.YELLOW;

function offsetsByDistance(reach: number): [number, number][] {
  const offsets: [number, number][] = [];
  for (let x = -reach; x <= reach; x++) {
    for (let y = -reach; y <= reach; y++) offsets.push([x, y]);
  }
  return offsets.sort(([ax, ay], [bx, by]) => Math.hypot(ax, ay) - Math.hypot(bx, by));
}

const PICK_OFFSETS = offsetsByDistance(PICK_REACH_PIXELS);

export class ScanViewer {
  private readonly viewer: Viewer;
  private readonly clicks: ScreenSpaceEventHandler;
  private readonly previews: Cesium3DTileset[] = [];
  private scan: Cesium3DTileset | null = null;
  private drawCount = 0;

  constructor(container: HTMLElement) {
    this.viewer = new Viewer(container, {
      animation: false,
      baseLayer: false,
      baseLayerPicker: false,
      // cesium draws its ion logo in the credit container, and the page names the map's source itself
      creditContainer: document.createElement('div'),
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      navigationHelpButton: false,
      sceneModePicker: false,
      selectionIndicator: false,
      skyAtmosphere: false,
      skyBox: false,
      terrainProvider: new EllipsoidTerrainProvider(),
      timeline: false,
    });
    const { scene } = this.viewer;
    scene.backgroundColor = Color.fromCssColorString('#161b22');
    scene.globe.baseColor = Color.fromCssColorString('#161b22');
    scene.globe.show = false;
    if (scene.sun) scene.sun.show = false;
    if (scene.moon) scene.moon.show = false;
    this.viewer.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    this.clicks = new ScreenSpaceEventHandler(scene.canvas);
  }

  destroy(): void {
    this.drawCount += 1;
    this.clicks.destroy();
    this.viewer.destroy();
  }

  onClick(handle: (position: Cartesian2) => void): void {
    this.clicks.setInputAction(
      ({ position }: ScreenSpaceEventHandler.PositionedEvent) => handle(position),
      ScreenSpaceEventType.LEFT_CLICK,
    );
  }

  showBackground(background: Background): void {
    this.viewer.imageryLayers.removeAll();
    this.viewer.scene.globe.show = background !== 'none';
    if (background === 'none') return;
    const { url } = BASEMAP_TILES[background];
    this.viewer.imageryLayers.addImageryProvider(new UrlTemplateImageryProvider({ url, maximumLevel: 19 }));
  }

  async addPreview(url: string): Promise<void> {
    const drawing = this.drawCount;
    const preview = await Cesium3DTileset.fromUrl(url);
    if (drawing !== this.drawCount) {
      preview.destroy();
      return;
    }
    preview.style = new Cesium3DTileStyle({ pointSize: '2.0' });
    this.viewer.scene.primitives.add(preview);
    this.previews.push(preview);
    if (this.previews.length === 1) this.lookAt(preview);
  }

  async showScan(url: string, style: Cesium3DTileStyle): Promise<void> {
    const drawing = ++this.drawCount;
    const scan = await Cesium3DTileset.fromUrl(url);
    if (drawing !== this.drawCount) {
      scan.destroy();
      return;
    }
    this.removeTilesets();
    scan.style = style;
    this.scan = scan;
    this.viewer.scene.primitives.add(scan);
    this.lookAt(scan);
  }

  clear(): void {
    this.drawCount += 1;
    this.removeTilesets();
    this.mark([]);
  }

  private removeTilesets(): void {
    for (const tileset of [...this.previews.splice(0), ...(this.scan ? [this.scan] : [])]) {
      this.viewer.scene.primitives.remove(tileset);
    }
    this.scan = null;
  }

  setStyle(style: Cesium3DTileStyle): void {
    if (this.scan) this.scan.style = style;
  }

  setScanShown(shown: boolean): void {
    if (this.scan) this.scan.show = shown;
  }

  resetView(): void {
    if (this.scan) this.lookAt(this.scan);
  }

  private lookAt({ boundingSphere }: Cesium3DTileset): void {
    this.viewer.camera.flyToBoundingSphere(boundingSphere, {
      duration: 0,
      offset: new HeadingPitchRange(
        CesiumMath.toRadians(FIRST_VIEW_HEADING_DEGREES),
        CesiumMath.toRadians(FIRST_VIEW_PITCH_DEGREES),
        boundingSphere.radius * FIRST_VIEW_RANGE_IN_RADII,
      ),
    });
  }

  lookAtWorld(): void {
    const { longitude, latitude } = this.viewer.camera.positionCartographic;
    this.viewer.camera.setView({
      destination: Cartesian3.fromRadians(longitude, latitude, WORLD_VIEW_HEIGHT_METRES),
    });
  }

  placeOnMapAt(position: Cartesian2): MapPlace | null {
    const onGlobe = this.viewer.camera.pickEllipsoid(position);
    if (!onGlobe) return null;
    const { longitude, latitude } = this.viewer.scene.globe.ellipsoid.cartesianToCartographic(onGlobe);
    return { longitude: CesiumMath.toDegrees(longitude), latitude: CesiumMath.toDegrees(latitude) };
  }

  scanPositionAt(position: Cartesian2): [number, number, number] | null {
    const { scene } = this.viewer;
    const isScanAt = (at: Cartesian2, width: number) => scene.pick(at, width, width)?.primitive === this.scan;
    if (!this.scan || !isScanAt(position, 2 * PICK_REACH_PIXELS + 1)) return null;
    for (const [x, y] of PICK_OFFSETS) {
      const at = new ScreenPoint(position.x + x, position.y + y);
      if (!isScanAt(at, 1)) continue;
      const picked = scene.pickPosition(at);
      if (picked) return [picked.x, picked.y, picked.z];
    }
    return null;
  }

  mark(points: [number, number, number][]): void {
    this.drawMarks(points.map((point) => Cartesian3.fromArray(point)), ArcType.NONE);
  }

  markPlaces(places: MapPlace[]): void {
    this.drawMarks(
      places.map(({ longitude, latitude }) => Cartesian3.fromDegrees(longitude, latitude)),
      ArcType.GEODESIC,
    );
  }

  private drawMarks(positions: Cartesian3[], arcType: ArcType): void {
    const { entities } = this.viewer;
    entities.removeAll();
    for (const position of positions) {
      entities.add({
        position,
        point: {
          pixelSize: 9,
          color: MARK_COLOR,
          outlineColor: Color.BLACK,
          outlineWidth: 2,
          disableDepthTestDistance: arcType === ArcType.NONE ? Number.POSITIVE_INFINITY : 0,
        },
      });
    }
    if (positions.length > 1) {
      entities.add({
        polyline: {
          positions,
          width: 3,
          arcType,
          material: MARK_COLOR,
          depthFailMaterial: MARK_COLOR.withAlpha(0.6),
        },
      });
    }
  }
}
