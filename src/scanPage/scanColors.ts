import type { Cesium3DTileStyle } from 'cesium';
import type { PlacedTileset, ScanSummary } from './worker';

export type ColorMode = 'own' | 'height' | 'class' | 'intensity';

type StyleJson = NonNullable<ConstructorParameters<typeof Cesium3DTileStyle>[0]>;

export const HEIGHT_COLORS = ['#30457d', '#2c8fa3', '#5fc27e', '#f0d354', '#d9482b'];

// the class numbers of ASPRS LAS 1.4
const CLASSES: Record<number, { name: string; color: string }> = {
  0: { name: 'Never classified', color: '#8f8f8f' },
  1: { name: 'Unclassified', color: '#b8b8b8' },
  2: { name: 'Ground', color: '#a5713c' },
  3: { name: 'Low vegetation', color: '#b6e08a' },
  4: { name: 'Medium vegetation', color: '#5fb548' },
  5: { name: 'High vegetation', color: '#1f7a2e' },
  6: { name: 'Building', color: '#e0483e' },
  7: { name: 'Low noise', color: '#ff4fd8' },
  8: { name: 'Key point', color: '#ffe14f' },
  9: { name: 'Water', color: '#3478e0' },
  10: { name: 'Rail', color: '#7d5ba6' },
  11: { name: 'Road surface', color: '#5c6470' },
  13: { name: 'Wire guard', color: '#f2b134' },
  14: { name: 'Wire conductor', color: '#f58a1f' },
  15: { name: 'Transmission tower', color: '#c46a1b' },
  16: { name: 'Wire connector', color: '#ffc98a' },
  17: { name: 'Bridge deck', color: '#9fb7c9' },
  18: { name: 'High noise', color: '#ff9be8' },
  19: { name: 'Overhead structure', color: '#c9a0dc' },
  20: { name: 'Ignored ground', color: '#d2b48c' },
  21: { name: 'Snow', color: '#f2f7fb' },
  22: { name: 'Temporal exclusion', color: '#6e6259' },
};
const OTHER_CLASS_COLOR = '#d0d0f0';

export const classNamed = (code: number): string => CLASSES[code]?.name ?? `Class ${code}`;
export const classColor = (code: number): string => CLASSES[code]?.color ?? OTHER_CLASS_COLOR;

function heightStyle({ commonHeights: [low, high] }: ScanSummary, placed: PlacedTileset): StyleJson {
  const lowMetres = (low - placed.groundHeight) * placed.metresPerHeightUnit;
  const rangeMetres = Math.max((high - low) * placed.metresPerHeightUnit, Number.EPSILON);
  const steps = HEIGHT_COLORS.length - 1;
  // the reader puts the origin of every tile at ground height
  const step = `clamp((\${POSITION}.z - ${lowMetres}) / ${rangeMetres}, 0.0, 1.0) * ${steps}.0`;
  const conditions = HEIGHT_COLORS.slice(1).map((color, index): [string, string] => [
    index === steps - 1 ? 'true' : `\${step} <= ${index + 1}.0`,
    `mix(color('${HEIGHT_COLORS[index]}'), color('${color}'), \${step} - ${index}.0)`,
  ]);
  return { defines: { step }, color: { conditions } };
}

function classStyle({ pointsByClass }: ScanSummary): StyleJson {
  const conditions = Object.keys(pointsByClass).map((code): [string, string] => [
    `\${Classification} === ${code}`,
    `color('${classColor(Number(code))}')`,
  ]);
  return { color: { conditions: [...conditions, ['true', `color('${OTHER_CLASS_COLOR}')`]] } };
}

function intensityStyle({ commonIntensities: [low, high] }: ScanSummary): StyleJson {
  const brightness = `clamp((\${Intensity} - ${low}.0) / ${Math.max(high - low, 1)}.0, 0.0, 1.0)`;
  return { color: `mix(color('#101010'), color('#ffffff'), ${brightness})` };
}

export function colorStyle(mode: ColorMode, summary: ScanSummary, placed: PlacedTileset): StyleJson {
  const styles: Record<ColorMode, () => StyleJson> = {
    own: () => ({}),
    height: () => heightStyle(summary, placed),
    class: () => classStyle(summary),
    intensity: () => intensityStyle(summary),
  };
  return { ...styles[mode](), pointSize: '2.0' };
}
