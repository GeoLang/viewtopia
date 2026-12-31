import { CSV_BYTE_ORDER_MARK, csvNumber, csvOf, parseCsv } from '../../lib/csv';
import { readElementJson, sendElementChange } from './elementService';

const MATERIAL_COLUMN = 'material';
const FACTOR_COLUMN = 'kg_co2e_per_m3';

export interface CarbonFactor {
  material: string;
  kgCo2ePerCubicMetre: number;
}

export interface CarbonFactors {
  factors: CarbonFactor[];
  materials: { material: string; cubicMetres: number }[];
}

export function readCarbonFactors(assetId: string): Promise<CarbonFactors> {
  return readElementJson(assetId, 'carbon-factors');
}

export async function saveCarbonFactors(assetId: string, factors: CarbonFactor[]): Promise<void> {
  await sendElementChange(assetId, 'carbon-factors', 'PUT', { factors });
}

export function carbonFactorsCsv({ factors, materials }: CarbonFactors): string {
  const factorOf = new Map(factors.map((factor) => [factor.material, factor.kgCo2ePerCubicMetre]));
  const inThisVersion = new Set(materials.map(({ material }) => material));
  const table = csvOf([
    [MATERIAL_COLUMN, 'volume_m3', FACTOR_COLUMN],
    ...materials.map(({ material, cubicMetres }) => [material, cubicMetres, factorOf.get(material) ?? '']),
    ...factors
      .filter(({ material }) => !inThisVersion.has(material))
      .map(({ material, kgCo2ePerCubicMetre }) => [material, '', kgCo2ePerCubicMetre]),
  ]);
  return CSV_BYTE_ORDER_MARK + table;
}

export function carbonFactorsFrom(csv: string, { factors, materials }: CarbonFactors): CarbonFactor[] {
  const { columns, rows, misalignedRowCount, numberGuess } = parseCsv(csv);
  const materialColumn = columns.indexOf(MATERIAL_COLUMN);
  const factorColumn = columns.indexOf(FACTOR_COLUMN);
  if (materialColumn === -1 || factorColumn === -1) {
    throw new Error(`The CSV needs the columns ${MATERIAL_COLUMN} and ${FACTOR_COLUMN}.`);
  }
  if (misalignedRowCount > 0) {
    throw new Error('The CSV has a row with more values than columns. Put a name with a comma in double quotes.');
  }
  if (numberGuess?.columns.includes(factorColumn)) {
    throw new Error(`The factor "${numberGuess.example}" can be a thousand or a decimal. Write thousands without a mark, and other decimals with a different number of digits.`);
  }

  // parseCsv trims each cell, and tiletopia matches the exact name
  const exactNames = new Map<string, Set<string>>();
  for (const { material } of [...materials, ...factors]) {
    const trimmed = material.trim();
    exactNames.set(trimmed, (exactNames.get(trimmed) ?? new Set()).add(material));
  }

  return rows.flatMap((row) => {
    const material = row[materialColumn];
    const cell = row[factorColumn] ?? '';
    if (cell === '') return [];
    const kgCo2ePerCubicMetre = csvNumber(cell);
    if (kgCo2ePerCubicMetre === null) {
      throw new Error(`The factor of ${material} is "${cell}", which is not a number.`);
    }
    return [...(exactNames.get(material) ?? [material])].map((name) => ({ material: name, kgCo2ePerCubicMetre }));
  });
}
