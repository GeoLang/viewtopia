import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { projectAmong } from '../../src/features/gisProject/projectFiles';

const symbol = (name: string, type: string, layerClass: string, options: Record<string, string>) =>
  `<symbol name="${name}" type="${type}" alpha="1"><layer class="${layerClass}"><Option type="Map">${Object.entries(options)
    .map(([key, value]) => `<Option name="${key}" value="${value}" type="QString"/>`)
    .join('')}</Option></layer></symbol>`;

const vectorLayer = (id: string, datasource: string, rest: { attributes?: string; provider?: string; renderer: string; extra?: string }) =>
  `<maplayer type="vector" ${rest.attributes ?? ''}><id>${id}</id><layername>${id}</layername>
   <datasource>${datasource}</datasource><provider>${rest.provider ?? 'ogr'}</provider>
   ${rest.renderer}<layerOpacity>0.5</layerOpacity>${rest.extra ?? ''}</maplayer>`;

const single = (body: string) => `<renderer-v2 type="singleSymbol"><symbols>${body}</symbols></renderer-v2>`;
const rasterLayer = (id: string, provider: string, datasource: string) =>
  `<maplayer type="raster"><id>${id}</id><layername>${id}</layername><datasource>${datasource}</datasource>
   <provider>${provider}</provider><pipe><rasterrenderer opacity="0.8"/></pipe></maplayer>`;

const QGIS = `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'>
<qgis version="3.40.1-Bratislava"><title>Town plan</title>
<layer-tree-group>
  <layer-tree-layer id="wells" name="Wells" checked="Qt::Checked"/>
  <layer-tree-group name="Base" checked="Qt::Unchecked">
    <layer-tree-layer id="limits" name="Limits" checked="Qt::Checked"/>
  </layer-tree-group>
  <layer-tree-layer id="tiles" name="Tiles" checked="Qt::Checked"/>
  <layer-tree-layer id="wms" name="Relief" checked="Qt::Checked"/>
  <layer-tree-layer id="db" name="Owners" checked="Qt::Checked"/>
  <layer-tree-layer id="secret" name="Secret" checked="Qt::Checked"/>
  <custom-order enabled="0"><item>tiles</item></custom-order>
</layer-tree-group>
<mapcanvas><extent><xmin>7</xmin><ymin>46</ymin><xmax>8</xmax><ymax>47</ymax></extent>
<destinationsrs><spatialrefsys><authid>EPSG:4326</authid></spatialrefsys></destinationsrs></mapcanvas>
<projectlayers>
${vectorLayer('wells', './data/town.gpkg|layername=wells|subset="depth" &gt; 5', {
  attributes: 'labelsEnabled="1" hasScaleBasedVisibilityFlag="1" minScale="100000" maxScale="0"',
  renderer: `<renderer-v2 type="categorizedSymbol" attr="kind"><categories><category value="a" symbol="0" render="true"/></categories>
    <symbols>${symbol('0', 'marker', 'SimpleMarker', { color: '255,0,0,255' })}</symbols></renderer-v2>`,
  extra: '<labeling type="simple"><settings><text-style fieldName="name" isExpression="0"/></settings></labeling>',
})}
${vectorLayer('limits', './limits.shp', {
  renderer: single(symbol('0', 'fill', 'SimpleFill', { color: '1,2,3,255', outline_color: '0,0,255,255', style: 'no' })),
})}
${rasterLayer('tiles', 'wms', 'type=xyz&amp;url=https://t.example/%7Bz%7D/%7Bx%7D/%7By%7D.png?a%3D1%26b%3D2&amp;zmax=19')}
${rasterLayer('wms', 'wms', 'crs=EPSG:3857&amp;format=image/png&amp;layers=relief&amp;layers=water&amp;styles&amp;url=https://wms.example/ows?map%3Dtown')}
${vectorLayer('db', `dbname='town' host=10.0.0.5 user='ada' password='hunter2' table="public"."owners" (geom)`, {
  provider: 'postgres',
  renderer: single(symbol('0', 'fill', 'SimpleFill', { color: '1,2,3,255' })),
})}
${rasterLayer('secret', 'wms', 'type=xyz&amp;username=ada&amp;password=hunter2&amp;url=https://t.example/%7Bz%7D/%7Bx%7D/%7By%7D.png')}
</projectlayers></qgis>`;

const read = async (name: string, content: string | Uint8Array) => {
  const found = await projectAmong([new File([content as BlobPart], name)]);
  if (!found) throw new Error('no project found');
  return found.project;
};

describe('a QGIS project', () => {
  it('gives its layers in order with source, style, labels and view', async () => {
    const project = await read('plan.qgz', zipSync({ 'plan.qgs': strToU8(QGIS), 'plan.qgd': strToU8('') }));
    expect(project.program).toBe('QGIS 3.40.1-Bratislava');
    const [map] = project.maps;
    expect(map.extent).toEqual({ bounds: [7, 46, 8, 47], crs: 'EPSG:4326' });
    expect(map.layers.map(({ name, isVisible }) => [name, isVisible])).toEqual([
      ['Wells', true],
      ['Limits', false],
      ['Tiles', true],
      ['Relief', true],
      ['Owners', true],
      ['Secret', true],
    ]);
    const [wells, limits, tiles, relief] = map.layers;
    expect(wells.source).toEqual({ kind: 'file', path: './data/town.gpkg', layerName: 'wells' });
    expect(wells).toMatchObject({ opacity: 0.5, labelField: 'name', zoomRange: { min: 12, max: 24 } });
    expect(wells.style?.symbology).toEqual({ kind: 'categorized', field: 'kind', categories: [{ value: 'a', color: '#ff0000' }] });
    expect(wells.losses).toEqual(['All features are drawn, the project had the filter "depth" > 5']);
    expect(limits.style).toMatchObject({ color: '#0000ff', isHollow: true });
    expect(tiles.source).toEqual({ kind: 'tiles', type: 'xyz', url: 'https://t.example/{z}/{x}/{y}.png?a=1&b=2' });
    expect(relief.source).toEqual({ kind: 'tiles', type: 'wms', url: 'https://wms.example/ows?map=town&layers=relief%2Cwater' });
  });

  it('leaves out databases and logins without showing them', async () => {
    const project = await read('plan.qgs', QGIS);
    const [, , , , owners, secret] = project.maps[0].layers;
    expect(owners.source).toEqual({ kind: 'leftOut', reason: 'Database tables are not read (public.owners).' });
    expect(secret.source.kind).toBe('leftOut');
    expect(JSON.stringify(project)).not.toMatch(/hunter2|10\.0\.0\.5/);
  });

  it('takes the custom drawing order when it is on', async () => {
    const project = await read('plan.qgs', QGIS.replace('enabled="0"', 'enabled="1"'));
    expect(project.maps[0].layers[0].name).toBe('Tiles');
  });
});

const rgb = (...values: number[]) => ({ type: 'CIMRGBColor', values });
const polygon = (...symbolLayers: object[]) => ({ type: 'CIMSymbolReference', symbol: { type: 'CIMPolygonSymbol', symbolLayers } });
const fill = (color: object) => ({ type: 'CIMSolidFill', enable: true, color });
const stroke = (color: object) => ({ type: 'CIMSolidStroke', enable: true, color });

const BLOCKS = {
  type: 'CIMFeatureLayer',
  name: 'Blocks',
  uRI: 'CIMPATH=Map/blocks.json',
  visibility: true,
  transparency: 25,
  labelVisibility: true,
  labelClasses: [{ expression: '$feature.NAME' }],
  featureTable: {
    definitionExpression: 'POP > 0',
    dataConnection: {
      type: 'CIMStandardDataConnection',
      workspaceConnectionString: 'DATABASE=..\\data\\town.gdb',
      workspaceFactory: 'FileGDB',
      dataset: 'blocks',
    },
  },
  renderer: {
    type: 'CIMClassBreaksRenderer',
    field: 'POP',
    normalizationType: 'Nothing',
    breaks: [{ symbol: polygon(fill(rgb(255, 255, 255, 100))) }, { upperBound: 7000, symbol: polygon(fill(rgb(255, 0, 0, 100))) }],
  },
};
const ROADS = {
  type: 'CIMFeatureLayer',
  name: 'Roads',
  uRI: 'CIMPATH=Map/roads.json',
  visibility: true,
  featureTable: {
    definitionExpression: "KIND = 'main'",
    dataConnection: {
      type: 'CIMStandardDataConnection',
      workspaceConnectionString: 'URL=https://gis.example/arcgis/rest/services/Roads/FeatureServer',
      workspaceFactory: 'FeatureService',
      dataset: '2',
    },
  },
  renderer: { type: 'CIMSimpleRenderer', symbol: polygon(stroke(rgb(0, 128, 0, 50))) },
};
const GROUP = { type: 'CIMGroupLayer', name: 'Group', uRI: 'CIMPATH=Map/group.json', visibility: false, layers: [ROADS.uRI] };
const MAP = {
  type: 'CIMMap',
  name: 'Town',
  uRI: 'CIMPATH=Map/Map.json',
  layers: [GROUP.uRI, BLOCKS.uRI],
  defaultExtent: { xmin: 0, ymin: 0, xmax: 10, ymax: 10, spatialReference: { wkid: 102100, latestWkid: 3857 } },
};

describe('an ArcGIS Pro file', () => {
  it('gives the layers of a .mapx in the order of the map', async () => {
    const document = { type: 'CIMMapDocument', version: '3.6.0', mapDefinition: MAP, layerDefinitions: [BLOCKS, ROADS, GROUP] };
    const project = await read('town.mapx', JSON.stringify(document));
    expect(project.program).toBe('ArcGIS Pro 3.6.0');
    const [roads, blocks] = project.maps[0].layers;
    expect(project.maps[0].extent).toEqual({ bounds: [0, 0, 10, 10], crs: 'EPSG:3857' });
    expect(roads).toMatchObject({ name: 'Roads', isVisible: false, opacity: 0.5, style: { color: '#008000', isHollow: true } });
    expect(roads.source).toEqual({
      kind: 'arcgisFeatures',
      url: 'https://gis.example/arcgis/rest/services/Roads/FeatureServer/2',
      where: "KIND = 'main'",
    });
    expect(blocks).toMatchObject({ isVisible: true, opacity: 0.75, labelField: 'NAME' });
    expect(blocks.source).toEqual({ kind: 'file', path: '..\\data\\town.gdb', layerName: 'blocks' });
    expect(blocks.style?.symbology).toEqual({
      kind: 'rules',
      rules: [
        { field: 'POP', op: '<=', value: '0', color: '#ffffff', lineWidth: 0 },
        { field: 'POP', op: '<=', value: '7000', color: '#ff0000', lineWidth: 0 },
      ],
    });
    expect(blocks.losses).toEqual(['All features are drawn, the project had the filter POP > 0']);
  });

  it('gives every map of an .aprx', async () => {
    const other = { ...MAP, name: 'Other', uRI: 'CIMPATH=Other/Other.json', layers: [] };
    const entries = { 'GISProject.json': {}, 'Map/Map.json': MAP, 'Map/blocks.json': BLOCKS, 'Map/roads.json': ROADS, 'Map/group.json': GROUP, 'Other/Other.json': other };
    const files = Object.fromEntries(Object.entries(entries).map(([path, content]) => [path, strToU8(JSON.stringify(content))]));
    const project = await read('town.aprx', zipSync({ ...files, 'DocumentInfo.xml': strToU8('<a><Version>3.5.0</Version></a>') }));
    expect(project.program).toBe('ArcGIS Pro 3.5.0');
    expect(project.maps.map(({ name, layers }) => [name, layers.length])).toEqual([['Town', 2], ['Other', 0]]);
  });

  it('refuses an .aprx of ArcGIS Pro 2 with what to do', async () => {
    await expect(read('old.aprx', zipSync({ 'Map/Map.xml': strToU8('<CIMMap/>') }))).rejects.toThrow(/version 3/);
  });

  it('puts the layers of several .lyrx files in one map', async () => {
    const layerFile = (layer: typeof BLOCKS | typeof ROADS) =>
      JSON.stringify({ type: 'CIMLayerDocument', version: '3.0.0', layers: [layer.uRI], layerDefinitions: [layer] });
    const found = await projectAmong([new File([layerFile(BLOCKS)], 'a.lyrx'), new File([layerFile(ROADS)], 'b.lyrx')]);
    expect(found?.project.maps.map(({ layers }) => layers.map(({ name }) => name))).toEqual([['Blocks', 'Roads']]);
  });
});

describe('an ArcGIS web map', () => {
  const trees = {
    title: 'Trees',
    layerType: 'ArcGISFeatureLayer',
    url: 'https://gis.example/FeatureServer/0/',
    layerDefinition: {
      definitionExpression: 'AGE > 3',
      drawingInfo: {
        renderer: {
          type: 'uniqueValue',
          field1: 'TYPE',
          uniqueValueInfos: [{ value: 'oak', symbol: { type: 'esriSMS', color: [0, 100, 0, 255] } }],
        },
      },
    },
  };
  const plain = { title: 'Plain', layerType: 'ArcGISFeatureLayer', url: 'https://gis.example/FeatureServer/1', visibility: false };
  const text = JSON.stringify({ operationalLayers: [plain, trees], baseMap: {} });

  it('gives its layers from the top, and leaves a missing style to the service', async () => {
    const [top, bottom] = (await read('map.json', text)).maps[0].layers;
    expect(top.source).toEqual({ kind: 'arcgisFeatures', url: 'https://gis.example/FeatureServer/0', where: 'AGE > 3' });
    expect(top.style?.symbology).toEqual({ kind: 'categorized', field: 'TYPE', categories: [{ value: 'oak', color: '#006400' }] });
    expect(bottom).toMatchObject({ name: 'Plain', isVisible: false, style: null });
  });

  it('is told apart from GeoJSON', async () => {
    const geojson = new File(['{"type":"FeatureCollection","features":[]}'], 'a.json');
    expect(await projectAmong([geojson])).toBeNull();
  });
});
