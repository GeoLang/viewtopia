import { fromBlob, type GeoTIFFImage, type TypedArray } from 'geotiff';

export type Cells = TypedArray;

export interface Chunk {
  // one array for each band
  bands: Cells[];
  // 0 where the file has no picture
  mask: Cells | null;
}

export interface RasterLevel {
  width: number;
  height: number;
  chunkWidth: number;
  chunkHeight: number;
  isTiled: boolean;
  bytes: number;
  readChunk: (column: number, row: number) => Promise<Chunk>;
}

// x = a + b column + c row, y = d + e column + f row, from the corner of the top left cell
export type Placement = [a: number, b: number, c: number, d: number, e: number, f: number];

export type CellFormat = 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'i32' | 'f32' | 'f64';
export type Rgb = [red: number, green: number, blue: number];

export interface RasterFile {
  // the finest level is first
  levels: RasterLevel[];
  bandCount: number;
  format: CellFormat;
  noData: number | null;
  placement: Placement | null;
  crs: string | null;
  isDegrees: boolean;
  palette: Rgb[] | null;
  alphaBand: number | null;
  isWhiteZero: boolean;
  // browsers decode the colours of a palette png and not its numbers
  hasLostNumbers: boolean;
}

// for a file that the server can still read
export class NotDrawnLocallyError extends Error {}

const REDUCED_IMAGE = 1;
const TRANSPARENCY_MASK = 4;
const PHOTOMETRIC = { whiteIsZero: 0, palette: 3, ycbcr: 6 };
const PHOTOMETRIC_NOT_READ: Record<number, string> = { 5: 'CMYK', 8: 'CIELab' };
const ASSOCIATED_ALPHA = 1;
const UNASSOCIATED_ALPHA = 2;
const USER_DEFINED = 32767;
const GEOGRAPHIC_MODEL = 2;
const PIXEL_IS_POINT = 2;
const FEWEST_CHUNK_ROWS = 256;

const FORMATS: Record<string, CellFormat> = {
  '1 8': 'u8',
  '1 16': 'u16',
  '1 32': 'u32',
  '2 8': 'i8',
  '2 16': 'i16',
  '2 32': 'i32',
  '3 16': 'f32',
  '3 32': 'f32',
  '3 64': 'f64',
};
export const CELL_BYTES: Record<CellFormat, number> = { u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, f64: 8 };

const photometricOf = (image: GeoTIFFImage): number => image.fileDirectory.getValue('PhotometricInterpretation') ?? 1;

function formatOf(image: GeoTIFFImage): CellFormat {
  const [kind, bits] = [image.getSampleFormat(), image.getBitsPerSample()];
  // geotiff unpacks cells of 1 to 7 bits into bytes, and of 9 to 15 bits into 16
  const stored = kind === 1 && bits < 16 ? (bits <= 8 ? 8 : 16) : bits;
  const format = FORMATS[`${kind} ${stored}`];
  if (!format) throw new Error(`Cells of ${bits} bits in the TIFF format ${kind} are not read.`);
  return format;
}

function placementOf(image: GeoTIFFImage): Placement | null {
  const directory = image.fileDirectory;
  const matrix: number[] | undefined = directory.getValue('ModelTransformation');
  const scale: number[] | undefined = directory.getValue('ModelPixelScale');
  const tie: number[] | undefined = directory.getValue('ModelTiepoint');
  let placement: Placement | null = null;
  if (matrix) placement = [matrix[3], matrix[0], matrix[1], matrix[7], matrix[4], matrix[5]];
  else if (scale && tie) {
    placement = [tie[3] - tie[0] * scale[0], scale[0], 0, tie[4] + tie[1] * scale[1], 0, -scale[1]];
  }
  if (placement && image.getGeoKeys()?.GTRasterTypeGeoKey === PIXEL_IS_POINT) {
    const [a, b, c, d, e, f] = placement;
    return [a - (b + c) / 2, b, c, d - (e + f) / 2, e, f];
  }
  return placement;
}

const ESRI_STRING = /ESRI PE String = ([\s\S]*?)(?:\||$)/;

function crsOf(image: GeoTIFFImage): string | null {
  const keys = image.getGeoKeys();
  const written = ESRI_STRING.exec(`${keys?.PCSCitationGeoKey ?? ''}|${keys?.GTCitationGeoKey ?? ''}`)?.[1];
  const code = keys?.ProjectedCSTypeGeoKey || keys?.GeographicTypeGeoKey;
  if (code && code !== USER_DEFINED) return `EPSG:${code}`;
  if (written) return written.trim();
  if (code) {
    throw new Error('The file describes its coordinate system without an EPSG code. Add a .prj file with its name.');
  }
  return null;
}

async function paletteOf(image: GeoTIFFImage): Promise<Rgb[] | null> {
  if (photometricOf(image) !== PHOTOMETRIC.palette) return null;
  const channels = [...((await image.fileDirectory.loadValue('ColorMap')) as Iterable<number>)];
  const count = channels.length / 3;
  // some programs write the 16 bit channels from 0 to 255
  const divisor = channels.every((channel) => channel <= 255) ? 1 : 256;
  return Array.from({ length: count }, (_, index) =>
    [0, 1, 2].map((channel) => Math.floor(channels[channel * count + index] / divisor)) as Rgb,
  );
}

function alphaBandOf(image: GeoTIFFImage): number | null {
  const extra: number[] = [...(image.fileDirectory.getValue('ExtraSamples') ?? [])];
  const place = extra.findIndex((kind) => kind === ASSOCIATED_ALPHA || kind === UNASSOCIATED_ALPHA);
  return place < 0 ? null : image.getSamplesPerPixel() - extra.length + place;
}

function levelOf(image: GeoTIFFImage, mask: GeoTIFFImage | null): RasterLevel {
  const [width, height] = [image.getWidth(), image.getHeight()];
  const { isTiled } = image;
  const rows = image.getTileHeight();
  const chunkWidth = isTiled ? image.getTileWidth() : width;
  const chunkHeight = isTiled ? rows : Math.min(height, rows * Math.ceil(FEWEST_CHUNK_ROWS / rows));
  const isYcbcr = photometricOf(image) === PHOTOMETRIC.ycbcr;
  return {
    width,
    height,
    chunkWidth,
    chunkHeight,
    isTiled,
    bytes: width * height * image.getSamplesPerPixel() * CELL_BYTES[formatOf(image)],
    readChunk: async (column, row) => {
      const [left, top] = [column * chunkWidth, row * chunkHeight];
      const window = [left, top, Math.min(width, left + chunkWidth), Math.min(height, top + chunkHeight)];
      const [cells, picture] = await Promise.all([
        isYcbcr ? image.readRGB({ window, interleave: false }) : image.readRasters({ window, interleave: false }),
        mask?.readRasters({ window, interleave: false }),
      ]);
      return { bands: [...cells], mask: picture?.[0] ?? null };
    },
  };
}

export async function openTiff(file: Blob): Promise<RasterFile> {
  const tiff = await fromBlob(file);
  const count = await tiff.getImageCount();
  const images = await Promise.all(Array.from({ length: count }, (_, index) => tiff.getImage(index)));
  const [first] = images;
  const kindOf = (image: GeoTIFFImage): number => image.fileDirectory.getValue('NewSubfileType') ?? 0;
  const isMask = (image: GeoTIFFImage) => (kindOf(image) & TRANSPARENCY_MASK) !== 0;
  const pictures = [first, ...images.slice(1).filter((image) => kindOf(image) & REDUCED_IMAGE && !isMask(image))];
  const maskOf = (image: GeoTIFFImage) =>
    images.find(
      (other) => isMask(other) && other.getWidth() === image.getWidth() && other.getHeight() === image.getHeight(),
    ) ?? null;

  const photometric = photometricOf(first);
  const notRead = PHOTOMETRIC_NOT_READ[photometric];
  if (notRead) throw new Error(`The colours of the file are ${notRead}, which is not read. Save it with RGB colours.`);

  return {
    levels: pictures.map((image) => levelOf(image, maskOf(image))).sort((one, other) => other.width - one.width),
    bandCount: first.getSamplesPerPixel(),
    format: formatOf(first),
    noData: first.getGDALNoData(),
    placement: placementOf(first),
    crs: crsOf(first),
    isDegrees: first.getGeoKeys()?.GTModelTypeGeoKey === GEOGRAPHIC_MODEL,
    palette: await paletteOf(first),
    alphaBand: alphaBandOf(first),
    isWhiteZero: photometric === PHOTOMETRIC.whiteIsZero,
    hasLostNumbers: false,
  };
}

function wholeLevel(width: number, height: number, bandCount: number, format: CellFormat, read: () => Promise<Cells[]>): RasterLevel {
  return {
    width,
    height,
    chunkWidth: width,
    chunkHeight: height,
    isTiled: false,
    bytes: width * height * bandCount * CELL_BYTES[format],
    readChunk: async () => ({ bands: await read(), mask: null }),
  };
}

const PLAIN = { crs: null, isDegrees: false, palette: null, alphaBand: null, isWhiteZero: false, hasLostNumbers: false };

type GridHeader = Map<string, string>;

function gridHeader(text: string): GridHeader {
  const lines = [...text.matchAll(/^[ \t]*([a-z_]+)[ \t]+(\S+)[ \t]*$/gim)];
  return new Map(lines.map(([, name, value]) => [name.toLowerCase(), value]));
}

function gridPlacement(header: GridHeader, height: number): Placement {
  const numberOf = (name: string) => Number(header.get(name) ?? Number.NaN);
  const size = numberOf('cellsize');
  const [columnSize, rowSize] = header.has('cellsize') ? [size, size] : [numberOf('dx'), numberOf('dy')];
  const edge = (axis: 'x' | 'y', cell: number) =>
    header.has(`${axis}llcenter`) ? numberOf(`${axis}llcenter`) - cell / 2 : numberOf(`${axis}llcorner`);
  const placement: Placement = [edge('x', columnSize), columnSize, 0, edge('y', rowSize) + height * rowSize, 0, -rowSize];
  if (!placement.every(Number.isFinite)) throw new Error('The header of the grid does not say where it lies.');
  return placement;
}

function gridFile(header: GridHeader, format: CellFormat, read: () => Promise<Cells>): RasterFile {
  const [width, height] = [Number(header.get('ncols')), Number(header.get('nrows'))];
  if (!(width > 0 && height > 0)) throw new Error('The header of the grid does not say its columns and rows.');
  const cells = async () => {
    const values = await read();
    if (values.length === width * height) return [values];
    throw new Error(`The grid has ${values.length} values, and its header says ${width} x ${height}.`);
  };
  const noData = header.get('nodata_value');
  return {
    ...PLAIN,
    levels: [wholeLevel(width, height, 1, format, cells)],
    bandCount: 1,
    format,
    noData: noData === undefined ? null : Number(noData),
    placement: gridPlacement(header, height),
  };
}

const HEADER_BYTES = 1024;
const FIRST_NUMBER_LINE = /^[ \t]*[-+.\d]/m;

export async function openAsciiGrid(file: Blob): Promise<RasterFile> {
  const start = await file.slice(0, HEADER_BYTES).text();
  const valuesStart = FIRST_NUMBER_LINE.exec(start)?.index ?? start.length;
  return gridFile(gridHeader(start.slice(0, valuesStart)), 'f64', async () => {
    const text = await file.slice(valuesStart).text();
    return Float64Array.from(text.trim().split(/\s+/), Number);
  });
}

export async function openFloatGrid(file: Blob, headerFile: Blob): Promise<RasterFile> {
  const header = gridHeader(await headerFile.text());
  const isLittleEndian = header.get('byteorder')?.toUpperCase() !== 'MSBFIRST';
  return gridFile(header, 'f32', async () => {
    const view = new DataView(await file.arrayBuffer());
    return Float32Array.from({ length: view.byteLength / 4 }, (_, index) => view.getFloat32(index * 4, isLittleEndian));
  });
}

const PNG_SIGNATURE = 0x89504e47;
const PNG_BITS_AT = 24;
const PNG_COLOR_TYPE_AT = 25;
const PNG_PALETTE = 3;
const PNG_TYPES_WITH_OPACITY = [PNG_PALETTE, 4, 6];

async function pngHeader(file: Blob): Promise<{ bits: number; colorType: number } | null> {
  const view = new DataView(await file.slice(0, PNG_COLOR_TYPE_AT + 1).arrayBuffer());
  if (view.byteLength <= PNG_COLOR_TYPE_AT || view.getUint32(0) !== PNG_SIGNATURE) return null;
  return { bits: view.getUint8(PNG_BITS_AT), colorType: view.getUint8(PNG_COLOR_TYPE_AT) };
}

// chromium converts the colours and multiplies them with the opacity without these
const AS_STORED: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

async function pictureBands(file: Blob, bandCount: number): Promise<Cells[]> {
  const picture = await createImageBitmap(file, AS_STORED);
  const { width, height } = picture;
  const canvas = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!canvas) throw new Error('The browser could not read the picture.');
  canvas.drawImage(picture, 0, 0);
  picture.close();
  const { data } = canvas.getImageData(0, 0, width, height);
  return Array.from({ length: bandCount }, (_, band) => {
    const cells = new Uint8Array(width * height);
    for (let index = 0; index < cells.length; index++) cells[index] = data[index * 4 + band];
    return cells;
  });
}

export async function openPicture(file: Blob): Promise<RasterFile> {
  const png = await pngHeader(file);
  if (png && png.bits > 8) throw new NotDrawnLocallyError('A PNG with 16 bits a cell is read on the server only.');
  const picture = await createImageBitmap(file, AS_STORED);
  const { width, height } = picture;
  picture.close();
  const hasOpacity = png !== null && PNG_TYPES_WITH_OPACITY.includes(png.colorType);
  const bandCount = hasOpacity ? 4 : 3;
  return {
    ...PLAIN,
    levels: [wholeLevel(width, height, bandCount, 'u8', () => pictureBands(file, bandCount))],
    bandCount,
    format: 'u8',
    noData: null,
    placement: null,
    alphaBand: hasOpacity ? 3 : null,
    hasLostNumbers: png?.colorType === PNG_PALETTE,
  };
}
