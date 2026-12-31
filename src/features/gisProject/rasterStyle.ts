export type ValueColor = [value: number, color: string];
export type ClearRange = [low: number, high: number];

export interface ChannelStyle {
  // counted from 1
  band: number;
  low?: number;
  high?: number;
}

// the style field of a tiletopia upload, with colours as rrggbbaa
export type RasterStyle =
  | { kind: 'values'; band: number; matching: 'between' | 'up_to' | 'exact'; colors: ValueColor[]; clear: ClearRange[] }
  | { kind: 'stretch'; band: number; colors: string[]; clear: ClearRange[] }
  | { kind: 'rgb'; channels: [ChannelStyle, ChannelStyle, ChannelStyle]; clear: ClearRange[] };

export interface ReadRasterStyle {
  // null leaves the colours to the file
  style: RasterStyle | null;
  losses: string[];
}

export const BLACK = '000000ff';
export const WHITE = 'ffffffff';

export const RASTER_FORMATS = ['tif', 'tiff', 'jpg', 'jpeg', 'png', 'jp2', 'j2k', 'img', 'asc', 'flt'];

export const WORLD_FILE_FORMATS = ['tfw', 'tifw', 'tiffw', 'jgw', 'jpgw', 'jpegw', 'pgw', 'pngw', 'j2w', 'jp2w', 'wld'];

export function withAlpha(color: string, alpha: number): string {
  const channel = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
  return `${color.replace('#', '').toLowerCase()}${channel.toString(16).padStart(2, '0')}`;
}
