import { describe, expect, it } from 'vitest';
import { checkIds } from '../../src/ifcPage/checkIds';

const RATED_DOOR = 10;
const BARE_DOOR = 11;
const HOUSE = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('house.ifc','2026-12-16T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0000000000000000000001',$,'House',$,$,$,$,$,$);
#${RATED_DOOR}=IFCDOOR('0000000000000000000010',$,'Rated door',$,$,$,$,$,2.1,0.9,$,$,$);
#${BARE_DOOR}=IFCDOOR('0000000000000000000011',$,'Bare door',$,$,$,$,$,2.1,0.7,$,$,$);
#20=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI30'),$);
#21=IFCPROPERTYSET('0000000000000000000021',$,'Pset_DoorCommon',$,(#20));
#22=IFCRELDEFINESBYPROPERTIES('0000000000000000000022',$,$,$,(#${RATED_DOOR}),#21);
ENDSEC;
END-ISO-10303-21;
`;

function property(name: string, dataType: string): string {
  return `<property cardinality="required" dataType="${dataType}">
    <propertySet><simpleValue>Pset_DoorCommon</simpleValue></propertySet>
    <baseName><simpleValue>${name}</simpleValue></baseName>
  </property>`;
}

function doorRule(name: string, requirement: string, entity = 'IFCDOOR'): string {
  return `<specification name="${name}" ifcVersion="IFC4">
    <applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>${entity}</simpleValue></name></entity></applicability>
    <requirements>${requirement}</requirements>
  </specification>`;
}

function check(...rules: string[]) {
  const ids = `<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema">
    <info><title>Door rules</title></info><specifications>${rules.join('')}</specifications></ids>`;
  return checkIds({ idsFile: new File([ids], 'doors.ids'), ifcFile: new File([HOUSE], 'house.ifc') });
}

describe('checking an IFC against an IDS file', () => {
  it('splits the doors into those that pass and those that fail, with the reason', async () => {
    const width = `<attribute cardinality="required"><name><simpleValue>OverallWidth</simpleValue></name>
      <value><xs:restriction base="xs:double"><xs:minInclusive value="0.8"/></xs:restriction></value></attribute>`;

    const { title, mistakesInTheIds, specifications } = await check(doorRule('wide', width));

    expect({ title, mistakesInTheIds }).toEqual({ title: 'Door rules', mistakesInTheIds: [] });
    const [wide] = specifications;
    expect(wide).toMatchObject({ name: 'wide', passed: false, applicableCount: 2, passedExpressIds: [RATED_DOOR] });
    const [{ failed, addableProperty }] = wide.failedRequirements;
    expect(failed).toEqual([{ expressId: BARE_DOOR, name: 'Bare door', reason: expect.stringContaining('0.7') }]);
    expect(addableProperty).toBeNull();
  });

  it('offers to add a missing property only for a type the IFC writer has', async () => {
    const { specifications } = await check(
      doorRule('text', property('FireRating', 'IFCLABEL')),
      doorRule('boolean', property('IsExternal', 'IFCBOOLEAN')),
      doorRule('number', property('ThermalTransmittance', 'IFCTHERMALTRANSMITTANCEMEASURE')),
    );

    expect(specifications.map(({ failedRequirements: [{ addableProperty }] }) => addableProperty)).toEqual([
      { key: 'Pset_DoorCommon.FireRating', exampleValue: '' },
      { key: 'Pset_DoorCommon.IsExternal', exampleValue: false },
      null,
    ]);
    expect(specifications[0].failedRequirements[0].failed).toEqual([
      { expressId: BARE_DOOR, name: 'Bare door', reason: 'The property is missing.' },
    ]);
  });

  it('lists a mistake two rules share once', async () => {
    const fireRating = property('FireRating', 'IFCLABEL');

    const { mistakesInTheIds } = await check(
      doorRule('first', fireRating, 'IFCDOORR'),
      doorRule('second', fireRating, 'IFCDOORR'),
    );

    expect(mistakesInTheIds.filter((mistake) => /not a known IFC entity/.test(mistake))).toHaveLength(1);
  });

  it('fails on a file that is not an IDS', async () => {
    const request = { idsFile: new File(['<ids'], 'broken.ids'), ifcFile: new File([HOUSE], 'house.ifc') };

    await expect(checkIds(request)).rejects.toThrow('The IDS file cannot be read');
  });
});
