import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cimStyle, restStyle } from '../../src/features/gisProject/esriRenderer';
import { legendGroups } from '../../src/features/printLayout/legend';
import { composePage } from '../../src/features/printLayout/page';
import { LegendPanel } from '../../src/features/symbology/LegendPanel';
import { mapboxStyleToSymbology, symbologyToMapboxStyle } from '../../src/features/symbology/mapboxStyle';
import { qmlToSymbology, symbologyToQml } from '../../src/features/symbology/qmlStyle';
import { symbologyToSld } from '../../src/features/symbology/sldExport';
import { SymbologyEditor } from '../../src/features/symbology/SymbologyEditor';
import { applySymbology, type Symbology } from '../../src/features/symbology/symbology';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useLayerHistoryStore } from '../../src/store/layerHistory';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const GEOMETRIES = {
  point: { type: 'Point', coordinates: [7, 46] },
  line: { type: 'LineString', coordinates: [[7, 46], [8, 46]] },
  polygon: { type: 'Polygon', coordinates: [[[7, 46], [8, 46], [8, 47], [7, 46]]] },
} satisfies Record<string, GeoJSON.Geometry>;

const layerOf = (kind: keyof typeof GEOMETRIES, symbology?: Symbology, style?: AgentLayer['style']): AgentLayer => ({
  id: 'roads',
  name: 'Roads',
  color: '#112233',
  geojson: {
    type: 'FeatureCollection',
    features: ['main', 'path', 'track'].map((type, index) => ({
      type: 'Feature',
      geometry: GEOMETRIES[kind],
      properties: { type, lanes: index * 10 },
    })),
  },
  ...(symbology ? { symbology } : {}),
  ...(style ? { style } : {}),
});

const SIZES = [{ radius: 3, lineWidth: 1.5 }, { radius: 8, lineWidth: 6 }];
const CATEGORIZED: Symbology = {
  kind: 'categorized',
  field: 'type',
  categories: [
    { value: 'main', color: '#ff0000', ...SIZES[0] },
    { value: 'path', color: '#00ff00', ...SIZES[1] },
  ],
};
const GRADUATED: Symbology = {
  kind: 'graduated',
  field: 'lanes',
  method: 'equal',
  ramp: 'viridis',
  breaks: [0, 10],
  colors: ['#ff0000', '#00ff00'],
  classSizes: SIZES,
};
const RULES: Symbology = {
  kind: 'rules',
  rules: [
    { field: 'lanes', op: '>=', value: '10', color: '#ff0000', ...SIZES[0] },
    { field: 'type', op: '==', value: 'main', color: '#00ff00', ...SIZES[1] },
  ],
};

const qmlSymbol = (name: string, options: Record<string, string>, inside = '') => {
  const isLine = 'line_width' in options;
  const isFill = 'outline_width' in options;
  const layerClass = isLine ? 'SimpleLine' : isFill ? 'SimpleFill' : 'SimpleMarker';
  const colorKey = isLine ? 'line_color' : 'color';
  return `<symbol name="${name}" type="${isFill ? 'fill' : 'marker'}"><layer class="${layerClass}"><Option type="Map">${Object.entries({
    [colorKey]: '255,0,0,255',
    ...options,
  })
    .map(([key, value]) => `<Option name="${key}" value="${value}"/>`)
    .join('')}</Option>${inside}</layer></symbol>`;
};
const singleQml = (options: Record<string, string>, inside = '') =>
  qmlToSymbology(`<qgis version="3.40"><renderer-v2 type="singleSymbol"><symbols>${qmlSymbol('0', options, inside)}</symbols></renderer-v2></qgis>`);

describe('sizes in a QGIS style', () => {
  it.each([
    [{ size: '6', size_unit: 'MM' }, { radius: 11.34 }],
    [{ size: '6', size_unit: 'Point' }, { radius: 4 }],
    [{ size: '6', size_unit: 'Pixel' }, { radius: 3 }],
    [{ line_width: '0.5', line_width_unit: 'Inch' }, { lineWidth: 48 }],
    [{ line_width: '0.26' }, { lineWidth: 0.98 }],
    [{ line_width: '0' }, { lineWidth: 1 }],
    [{ outline_width: '1.5', outline_width_unit: 'Point', outline_style: 'solid' }, { lineWidth: 2 }],
    [{ outline_width: '1.5', outline_style: 'no' }, { lineWidth: 0 }],
  ])('reads %o in screen pixels', (options, size) => {
    expect(singleQml(options).size).toEqual(size);
  });

  it('reports sizes in map units and sizes that follow a column', () => {
    const inMapUnits = singleQml({ size: '20', size_unit: 'MapUnit' });
    expect(inMapUnits.size).toEqual({});
    expect(inMapUnits.unsupported).toContainEqual(expect.objectContaining({ construct: 'size', detail: expect.stringContaining('map units') }));

    const dataDefined = (isActive: boolean) =>
      singleQml(
        { size: '6', size_unit: 'Pixel' },
        `<data_defined_properties><Option type="Map"><Option name="properties" type="Map"><Option name="size" type="Map">
         <Option name="active" value="${isActive}"/><Option name="field" value="depth"/></Option></Option></Option></data_defined_properties>`,
      ).unsupported.map(({ detail }) => detail).join();
    expect(dataDefined(true)).toContain('from its columns');
    expect(dataDefined(false)).not.toContain('from its columns');
  });

  it('reads one size for each class of a renderer that sizes by class', () => {
    const { symbology } = qmlToSymbology(`<qgis version="3.40"><renderer-v2 type="graduatedSymbol" attr="mag" graduatedMethod="GraduatedSize">
      <ranges><range lower="0" upper="5" symbol="0"/><range lower="5" upper="9" symbol="1"/></ranges>
      <symbols>${qmlSymbol('0', { size: '2', size_unit: 'Pixel' })}${qmlSymbol('1', { size: '12', size_unit: 'Pixel' })}</symbols>
      <classificationMethod id="EqualInterval"/></renderer-v2></qgis>`);
    expect(symbology).toMatchObject({ breaks: [0, 5], classSizes: [{ radius: 1 }, { radius: 6 }] });
  });
});

describe('style files', () => {
  it.each([CATEGORIZED, GRADUATED, RULES])('carry the sizes of $kind classes there and back', (symbology) => {
    const only = (dimension: 'radius' | 'lineWidth') =>
      JSON.parse(JSON.stringify(symbology, (key, value) => (key === dimension || !['radius', 'lineWidth'].includes(key) ? value : undefined)));
    const points = applySymbology(layerOf('point'), symbology);
    const lines = applySymbology(layerOf('line'), symbology);
    const areas = applySymbology(layerOf('polygon'), symbology);
    expect(qmlToSymbology(symbologyToQml(points)).symbology).toEqual(only('radius'));
    expect(qmlToSymbology(symbologyToQml(lines)).symbology).toEqual(only('lineWidth'));
    expect(mapboxStyleToSymbology(symbologyToMapboxStyle(points)!).symbology).toEqual(only('radius'));
    expect(mapboxStyleToSymbology(symbologyToMapboxStyle(lines)!).symbology).toEqual(only('lineWidth'));
    expect(mapboxStyleToSymbology(symbologyToMapboxStyle(areas)!).symbology).toEqual(only('lineWidth'));
    expect(symbologyToSld(points)).toContain('<Size>16</Size>');
    expect(symbologyToSld(lines)).toContain('<CssParameter name="stroke-width">6</CssParameter>');
  });

  it('write the size of the layer for a class without one', () => {
    const symbology: Symbology = { kind: 'categorized', field: 'type', categories: [{ value: 'main', color: '#ff0000' }] };
    const layer = applySymbology(layerOf('line', undefined, { lineWidth: 7 }), symbology);
    expect(symbologyToSld(layer)).toContain('<CssParameter name="stroke-width">7</CssParameter>');
    expect(qmlToSymbology(symbologyToQml(layer)).symbology).toMatchObject({ categories: [{ lineWidth: 7 }] });
  });
});

describe('sizes in an ArcGIS renderer', () => {
  const red = { type: 'CIMRGBColor', values: [255, 0, 0, 100] };
  const marker = (size: number, rest = {}) => ({
    type: 'CIMSymbolReference',
    ...rest,
    symbol: {
      type: 'CIMPointSymbol',
      symbolLayers: [
        {
          type: 'CIMVectorMarker',
          size,
          markerGraphics: [
            { symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 1, color: red }, { type: 'CIMSolidFill', color: red }] } },
          ],
        },
      ],
    },
  });

  it('gives each class break of ArcGIS Pro its size', () => {
    const breaks = [{ upperBound: 1, symbol: marker(6) }, { upperBound: 9, symbol: marker(18) }];
    const { style } = cimStyle({ type: 'CIMClassBreaksRenderer', field: 'FATALITIES', breaks });
    expect(style.symbology).toMatchObject({ rules: [{ value: '1', radius: 4 }, { value: '9', radius: 12 }] });
    expect(style.size).toEqual({ radius: 4 });
    expect(style.losses.join()).not.toMatch(/size/i);
  });

  it('reports the sizes of ArcGIS Pro that follow a column or are in map units', () => {
    const overridden = cimStyle({ type: 'CIMSimpleRenderer', symbol: marker(6, { primitiveOverrides: [{ propertyName: 'Size' }] }) });
    expect(overridden.style.losses.join()).toContain('follow a column');
    const { symbol } = marker(6);
    const real = cimStyle({ type: 'CIMSimpleRenderer', symbol: { symbol: { ...symbol, useRealWorldSymbolSizes: true } } });
    expect(real.style.size).toEqual({});
    expect(real.style.losses.join()).toContain('map units');
  });

  it('reads the points of a web map as pixels', () => {
    const color = [255, 0, 0, 255];
    const symbols = {
      trunk: { type: 'esriSLS', color, width: 3 },
      zone: { type: 'esriSFS', color, outline: { type: 'esriSLS', color, width: 1.5 } },
      plot: { type: 'esriSFS', color, outline: null },
      tree: { type: 'esriSMS', color, size: 9 },
    };
    const { style } = restStyle({
      type: 'uniqueValue',
      field1: 'kind',
      uniqueValueInfos: Object.entries(symbols).map(([value, symbol]) => ({ value, symbol })),
    });
    expect(style.symbology).toMatchObject({ categories: [{ lineWidth: 4 }, { lineWidth: 2 }, { lineWidth: 0 }, { radius: 6 }] });
    const sized = restStyle({ type: 'simple', symbol: symbols.tree, visualVariables: [{ type: 'sizeInfo', field: 'height' }] });
    expect(sized.style.losses.join()).toContain('follow a column');
  });
});

describe('sizes on the map and in the legend', () => {
  beforeEach(() => useAgentLayerStore.setState({ layers: [], markers: [], generation: 0 }));
  afterEach(cleanup);
  const drawnLayer = () => useAgentLayerStore.getState().layers[0];

  it('puts the size of its class on each feature', () => {
    const widths = (kind: keyof typeof GEOMETRIES) =>
      applySymbology(layerOf(kind), GRADUATED).geojson.features.map(({ properties }) => [
        properties?.['marker-radius'],
        properties?.['stroke-width'],
      ]);
    expect(widths('point')).toEqual([[3, undefined], [8, undefined], [8, undefined]]);
    expect(widths('polygon')).toEqual([[undefined, 1.5], [undefined, 6], [undefined, 6]]);
  });

  it('sets the size of the layer and of one class in the editor', () => {
    useAgentLayerStore.getState().addLayer(applySymbology(layerOf('line'), GRADUATED));
    const { rerender } = render(<SymbologyEditor layer={drawnLayer()} />, { wrapper: MantineProvider });
    expect(screen.queryByLabelText('Point radius')).toBeNull();
    fireEvent.change(screen.getByLabelText('Line width'), { target: { value: '5' } });
    expect(drawnLayer().style).toMatchObject({ lineWidth: 5 });
    useLayerHistoryStore.getState().undo();
    expect(drawnLayer().style?.lineWidth).toBeUndefined();
    useLayerHistoryStore.getState().redo();
    expect(drawnLayer().style?.lineWidth).toBe(5);

    fireEvent.change(screen.getByLabelText('Line width of 10+'), { target: { value: '9' } });
    expect(drawnLayer().geojson.features.map(({ properties }) => properties?.['stroke-width'])).toEqual([1.5, 9, 9]);
    rerender(<SymbologyEditor layer={drawnLayer()} />);
    fireEvent.change(screen.getByLabelText('Line width of 10+'), { target: { value: '' } });
    expect(drawnLayer().geojson.features[1].properties?.['stroke-width']).toBeUndefined();
  });

  it('draws lines, circles and outlines in the legend at their size', () => {
    const legendOf = (layer: AgentLayer) => {
      useAgentLayerStore.setState({ layers: [layer] });
      render(<LegendPanel />, { wrapper: MantineProvider });
      const swatches = screen.getAllByTestId('legend-swatch').map(({ style }) => style);
      cleanup();
      return swatches;
    };
    expect(legendOf(applySymbology(layerOf('line'), CATEGORIZED)).map(({ height }) => height)).toEqual(['1.5px', '6px']);
    expect(legendOf(applySymbology(layerOf('point'), CATEGORIZED)).map(({ width }) => width)).toEqual(['6px', '16px']);
    expect(legendOf(layerOf('polygon', undefined, { lineWidth: 3 }))[0].borderWidth).toBe('3px');
    expect(legendOf(layerOf('line'))[0].height).toBe('14px');
  });

  it('prints the legend symbols at the scale of the map', () => {
    const page = composePage(
      { size: 'a4', orientation: 'landscape', marginMm: 10 },
      {
        title: '',
        legend: legendGroups([applySymbology(layerOf('point'), CATEGORIZED)]),
        camera: null,
        metersPerCssPixel: null,
        northArrow: false,
        mapSize: { width: 1140, height: 500 },
      },
    );
    const map = page.find((element) => element.kind === 'map');
    const legend = page.find((element) => element.kind === 'legend');
    const mmPerPixel = map!.rect.width / 1140;
    const symbols = legend!.lines.flatMap((line) => (line.kind === 'swatch' ? [line.symbol] : []));
    expect(symbols.map(({ radius }) => radius)).toEqual([3 * mmPerPixel, 8 * mmPerPixel]);
    expect(legend!.symbolWidth).toBeGreaterThanOrEqual(16 * mmPerPixel);
  });
});
