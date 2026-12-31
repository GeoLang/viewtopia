import { describe, expect, it } from 'vitest';
import { arcgisRasterStyle } from '../../src/features/gisProject/arcgisRasterStyle';
import { qgisRasterStyle } from '../../src/features/gisProject/qgisRasterStyle';

const qgis = (renderer: string, noData = '') =>
  qgisRasterStyle(new DOMParser().parseFromString(`<maplayer>${noData}<pipe>${renderer}</pipe></maplayer>`, 'application/xml').documentElement);

const ramp = (attributes: string, items: string) =>
  `<rasterrenderer type="singlebandpseudocolor" band="2"><rastershader><colorrampshader ${attributes}>${items}</colorrampshader></rastershader></rasterrenderer>`;
const ITEMS = '<item value="0" color="#73ffd9" alpha="0"/><item value="2" color="#000050" alpha="255"/>';

describe('the colours of a QGIS raster', () => {
  it('has each value of a ramp, a class list and a palette', () => {
    const colors = [[0, '73ffd900'], [2, '000050ff']];
    expect(qgis(ramp('colorRampType="INTERPOLATED"', ITEMS)).style).toEqual({ kind: 'values', band: 2, matching: 'between', colors, clear: [] });
    expect(qgis(ramp('colorRampType="EXACT"', ITEMS)).style).toMatchObject({ matching: 'exact', colors });
    const toInfinity = qgis(ramp('colorRampType="DISCRETE"', `${ITEMS}<item value="inf" color="#ffffff" alpha="255"/>`)).style;
    expect(toInfinity).toMatchObject({ matching: 'up_to', colors: [...colors, [Number.MAX_VALUE, 'ffffffff']] });
    const palette = '<rasterrenderer type="paletted" band="1"><colorPalette><paletteEntry value="11" color="#466b9f" alpha="255"/></colorPalette></rasterrenderer>';
    expect(qgis(palette).style).toEqual({ kind: 'values', band: 1, matching: 'exact', colors: [[11, '466b9fff']], clear: [] });
  });

  it('leaves out the values the project hides', () => {
    const noData = '<noData><noDataList bandNo="2" useSrcNoData="0"><noDataRange min="-9999" max="-9999"/></noDataList></noData>';
    const { style } = qgis(ramp('colorRampType="INTERPOLATED" clip="1"', ITEMS), noData);
    const [hidden, below, above] = style?.clear ?? [];
    expect(hidden).toEqual([-9999, -9999]);
    expect(below[1]).toBeLessThan(0);
    expect(above[0]).toBeGreaterThan(2);
    expect(above[0]).toBeCloseTo(2, 3);
  });

  it('stretches grey and colour bands as the project does', () => {
    const contrast = '<minValue>-10.5</minValue><maxValue>506.9</maxValue><algorithm>StretchToMinimumMaximum</algorithm>';
    const gray = `<rasterrenderer type="singlebandgray" grayBand="1" gradient="WhiteToBlack"><contrastEnhancement>${contrast}</contrastEnhancement></rasterrenderer>`;
    expect(qgis(gray).style).toMatchObject({ matching: 'between', colors: [[-10.5, 'ffffffff'], [506.9, '000000ff']] });
    const rgb = `<rasterrenderer type="multibandcolor" redBand="4" greenBand="3" blueBand="2"><redContrastEnhancement>${contrast}</redContrastEnhancement></rasterrenderer>`;
    expect(qgis(rgb).style).toEqual({ kind: 'rgb', channels: [{ band: 4, low: -10.5, high: 506.9 }, { band: 3 }, { band: 2 }], clear: [] });
  });

  it('names a style it cannot read', () => {
    expect(qgis('<rasterrenderer type="hillshade" band="1"/>')).toEqual({ style: null, losses: ['The style is dropped, it is of the type hillshade.'] });
  });
});

const rgb = (...values: number[]) => ({ type: 'CIMRGBColor', values });
const blueToRed = {
  type: 'CIMMultipartColorRamp',
  colorRamps: [
    { type: 'CIMLinearContinuousColorRamp', fromColor: rgb(0, 0, 255, 100), toColor: rgb(255, 255, 255, 100) },
    { type: 'CIMLinearContinuousColorRamp', fromColor: rgb(255, 255, 255, 100), toColor: rgb(255, 0, 0, 100) },
  ],
};

describe('the colours of an ArcGIS raster', () => {
  it('places a ramp on the range of the stretch', () => {
    const stretch = { type: 'CIMRasterStretchColorizer', bandIndex: 1, colorRamp: blueToRed, stretchStats: { min: 0, max: 100, mean: 50, stddev: 10 } };
    const between = (low: number, middle: number, high: number) => ({ band: 2, matching: 'between', colors: [[low, '0000ffff'], [middle, 'ffffffff'], [high, 'ff0000ff']] });
    expect(arcgisRasterStyle({ ...stretch, stretchType: 'MinimumMaximum' }).style).toMatchObject(between(0, 50, 100));
    expect(arcgisRasterStyle({ ...stretch, stretchType: 'StandardDeviations', standardDeviationParam: 2 }).style).toMatchObject(between(30, 50, 70));
    expect(arcgisRasterStyle({ ...stretch, useCustomStretchMinMax: true, customStretchMin: 10, customStretchMax: 20 }).style).toMatchObject(between(10, 15, 20));
    expect(arcgisRasterStyle({ ...stretch, stretchType: 'HistogramEqualize' }).losses[0]).toContain('HistogramEqualize');
  });

  it('has the classes of a classified raster, a colour map and a value list', () => {
    const color = rgb(70, 107, 159, 100);
    const classified = { type: 'CIMRasterClassifyColorizer', classBreaks: [{ upperBound: 7.5, color }] };
    expect(arcgisRasterStyle(classified).style).toMatchObject({ matching: 'up_to', colors: [[7.5, '466b9fff']] });
    const colorMap = { type: 'CIMRasterColorMapColorizer', bandID: -1, values: [11], colors: [color] };
    expect(arcgisRasterStyle(colorMap).style).toMatchObject({ band: 1, matching: 'exact', colors: [[11, '466b9fff']] });
    const classes = [{ values: ['11', '12'], color, visible: true }, { values: ['13'], color, visible: false }];
    const unique = { type: 'CIMRasterUniqueValueColorizer', fieldName: 'Value', groups: [{ classes }] };
    expect(arcgisRasterStyle(unique).style).toMatchObject({ matching: 'exact', colors: [[11, '466b9fff'], [12, '466b9fff']] });
    const byName = arcgisRasterStyle({ ...unique, fieldName: 'NLCD_Land' });
    expect(byName.style).toBeNull();
    expect(byName.losses[0]).toContain('NLCD_Land');
  });
});
