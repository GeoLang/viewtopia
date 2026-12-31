import { describe, expect, it } from 'vitest';
import { webMapProject } from '../../src/features/gisProject/webMap';
import { linkedItem } from '../../src/features/gisProject/portalItem';
import { portalAddress } from '../../src/features/gisProject/portalSearch';

const BUILDINGS = 'https://tiles.example.com/arcgis/rest/services/Buildings/SceneServer/layers/0';
const TERRAIN = 'https://elevation.example.com/arcgis/rest/services/Terrain/ImageServer';

const scene = (viewingMode: string) => ({
  viewingMode,
  operationalLayers: [
    {
      title: 'City',
      layerType: 'GroupLayer',
      visibility: false,
      layers: [{ title: 'Buildings', layerType: 'ArcGISSceneServiceLayer', url: BUILDINGS }],
    },
    { title: 'Scan', layerType: 'PointCloudLayer', url: `${BUILDINGS}1` },
  ],
  ground: { layers: [{ layerType: 'ArcGISTiledElevationServiceLayer', url: TERRAIN, visibility: true }] },
  initialState: {
    viewpoint: {
      camera: {
        position: { x: 256040.6348938288, y: 6249382.876115112, z: 266, spatialReference: { wkid: 102100, latestWkid: 3857 } },
        heading: 344.6,
        tilt: 81.5,
      },
    },
  },
});

describe('a web scene', () => {
  it('has its buildings, credit, camera and terrain', () => {
    const [map] = webMapProject(scene('global'), 'Paris', 'City of Paris').maps;
    expect(map.layers.map(({ name, isVisible, source }) => ({ name, isVisible, source }))).toEqual([
      { name: 'Scan', isVisible: true, source: { kind: 'leftOut', reason: 'Layers of the type PointCloudLayer are not read.' } },
      { name: 'Buildings', isVisible: false, source: { kind: 'sceneLayer', url: BUILDINGS, credit: 'City of Paris' } },
    ]);
    expect(map.scene?.terrainUrl).toBe(TERRAIN);
    expect(map.scene?.camera?.longitude).toBeCloseTo(2.300052, 6);
    expect(map.scene?.camera?.latitude).toBeCloseTo(48.849616, 6);
    expect(map.scene?.camera?.pitch).toBeCloseTo(-8.5);
  });

  it('is refused layer by layer when it is a local one', () => {
    const [map] = webMapProject(scene('local'), 'Plant').maps;
    expect(map.layers.map(({ source }) => source.kind)).toEqual(['leftOut', 'leftOut']);
  });

  it('is told apart from a web map, which has no camera or terrain', () => {
    expect(webMapProject({ operationalLayers: [] }, 'Trees').maps[0].scene).toBeUndefined();
  });
});

describe('a portal', () => {
  const id = '0123456789abcdef0123456789abcdef';

  it.each([
    [`https://www.arcgis.com/home/item.html?id=${id}`, 'https://www.arcgis.com'],
    [`https://town.maps.arcgis.com/apps/mapviewer/index.html?webmap=${id}`, 'https://town.maps.arcgis.com'],
    [`https://maps.town.org/portal/home/webscene/viewer.html?webscene=${id}`, 'https://maps.town.org/portal'],
  ])('is read from the link %s', (link, portal) => {
    expect(linkedItem(link)).toEqual({ portal, id });
  });

  it.each(['https://example.org/map', 'town', 'https://www.arcgis.com/home/item.html?id=12'])('refuses %s', (link) => {
    expect(() => linkedItem(link)).toThrow('Paste the link');
  });

  it.each([
    ['maps.town.org/portal/', 'https://maps.town.org/portal'],
    ['https://maps.town.org/portal/home/index.html', 'https://maps.town.org/portal'],
    ['https://www.arcgis.com', 'https://www.arcgis.com'],
  ])('is found under the typed address %s', (typed, address) => {
    expect(portalAddress(typed)).toBe(address);
  });
});
