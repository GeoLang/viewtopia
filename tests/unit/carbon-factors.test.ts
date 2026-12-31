import { describe, expect, it } from 'vitest';
import { carbonFactorsCsv, carbonFactorsFrom } from '../../src/features/elements/carbonFactors';

const MODEL = {
  factors: [
    { material: 'Dämmung', kgCo2ePerCubicMetre: -40 },
    { material: 'Steel of version 1', kgCo2ePerCubicMetre: 12000 },
  ],
  materials: [
    { material: 'Brick, "red"', cubicMetres: 3 },
    { material: ' Concrete', cubicMetres: 6.5 },
    { material: 'Dämmung', cubicMetres: 1 },
  ],
};

describe('carbon factors as csv', () => {
  it('lists every material of the version, then the factors of other versions', () => {
    expect(carbonFactorsCsv(MODEL)).toBe(
      '\uFEFFmaterial,volume_m3,kg_co2e_per_m3\r\n' +
        '"Brick, ""red""",3,\r\n Concrete,6.5,\r\nDämmung,1,-40\r\nSteel of version 1,,12000\r\n',
    );
  });

  it('reads its download back unchanged', () => {
    expect(carbonFactorsFrom(carbonFactorsCsv(MODEL), MODEL)).toEqual(MODEL.factors);
  });

  it('keeps a zero, skips an empty cell and restores the spaces of a name', () => {
    const csv = 'kg_co2e_per_m3,material\n0,Concrete\n,Dämmung\n5,Not in the model\n';
    expect(carbonFactorsFrom(csv, MODEL)).toEqual([
      { material: ' Concrete', kgCo2ePerCubicMetre: 0 },
      { material: 'Not in the model', kgCo2ePerCubicMetre: 5 },
    ]);
  });

  it('reads a download saved again by a German spreadsheet', () => {
    const csv = carbonFactorsCsv(MODEL).replace(/,/g, ';').replace('12000', '12000,5');
    expect(carbonFactorsFrom(csv.replace('Brick; ', 'Brick, '), MODEL).at(-1)).toEqual({ material: 'Steel of version 1', kgCo2ePerCubicMetre: 12000.5 });
  });

  it.each([
    ['material;kg_co2e_per_m3\nConcrete;2,400\n', 'a thousand or a decimal'],
    ['material,kg_co2e_per_m3\nConcrete,2 or 3\n', 'The factor of Concrete is "2 or 3"'],
    ['material,kg_co2e_per_m3\nBrick, red,5\n', 'more values than columns'],
  ])('refuses %j', (csv, message) => {
    expect(() => carbonFactorsFrom(csv, MODEL)).toThrow(message);
  });
});
