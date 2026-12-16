import { createBCFComment, createBCFTopic, type BCFTopic } from '@ifc-lite/bcf';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { BcfViewpoint } from '../../src/features/coordination/api';
import { componentsOf } from '../../src/features/coordination/viewpoint';
import {
  issueOfFailedRule,
  readIssues,
  sceneViewpointOf,
  storedViewpointOf,
  withOpenedIssues,
  writeIssues,
  type BcfVersion,
} from '../../src/ifcPage/issues';

const CENTER = [500_000, 4_000_000];
const ASPECT_RATIO = 1.5;
const VERTICAL_DEGREES = 40;
// 2 * atan(tan(40° / 2) * 1.5)
const HORIZONTAL_DEGREES = 57.2652;
const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';

const VIEW: BcfViewpoint = {
  guid: '6b1f1d6f-2c2c-4b3b-9b66-1a4b8dae2f02',
  index: null,
  snapshotFormat: null,
  camera: {
    kind: 'perspective',
    cameraViewPoint: [1, -2, 3],
    cameraDirection: [0, 1, 0],
    cameraUpVector: [0, 0, 1],
    fieldOfView: VERTICAL_DEGREES,
    aspectRatio: ASPECT_RATIO,
  },
  selection: componentsOf(['2O2Fr$t4X7Zf8NOew3FNld']),
  visibility: {
    defaultVisibility: true,
    spacesVisible: false,
    spaceBoundariesVisible: false,
    openingsVisible: false,
    exceptions: componentsOf(['1hOSvn6df7F8_7GcBWlR72']),
  },
  coloring: [{ color: 'FFE03131', components: componentsOf(['2O2Fr$t4X7Zf8NOew3FNld']) }],
  lines: [],
  clippingPlanes: [{ location: [4, 5, 1.2], direction: [0, 0, 1] }],
};

function issue(changes: Partial<BCFTopic> = {}): BCFTopic {
  return {
    ...createBCFTopic({ title: 'Narrow & low door', author: 'sam', labels: ['IDS'] }),
    comments: [createBCFComment({ author: 'sam', comment: 'Is it <0.8 m?' })],
    viewpoints: [{ ...storedViewpointOf(VIEW, CENTER), snapshot: PICTURE }],
    ...changes,
  };
}

async function filesOf(issues: BCFTopic[], version: BcfVersion) {
  const archive = await writeIssues(issues, { version, projectName: 'House' });
  const bytes = new Uint8Array(await archive.arrayBuffer());
  const entries = Object.entries(unzipSync(bytes)).map(([path, content]) => [path.split('/').at(-1), strFromU8(content)]);
  return { file: new File([bytes], 'house.bcf'), textByName: Object.fromEntries(entries) };
}

describe('the view of an issue', () => {
  it('is stored in the coordinates of the IFC and comes back in those of the page', () => {
    const stored = storedViewpointOf(VIEW, CENTER);

    expect(stored.perspectiveCamera?.cameraViewPoint).toEqual({ x: 500_001, y: 3_999_998, z: 3 });
    expect(stored.perspectiveCamera?.cameraDirection).toEqual({ x: 0, y: 1, z: 0 });
    expect(stored.clippingPlanes?.[0].location).toEqual({ x: 500_004, y: 4_000_005, z: 1.2 });
    expect(sceneViewpointOf(stored, CENTER)).toEqual(VIEW);
  });

  it('keeps an orthogonal camera', () => {
    const { fieldOfView: _fieldOfView, kind: _kind, ...pose } = VIEW.camera as Extract<BcfViewpoint['camera'], { kind: 'perspective' }>;
    const plan: BcfViewpoint = { ...VIEW, camera: { ...pose, kind: 'orthogonal', viewToWorldScale: 23 } };

    expect(sceneViewpointOf(storedViewpointOf(plan, CENTER), CENTER)).toEqual(plan);
  });
});

describe('a BCF file', () => {
  it.each([
    ['2.1', HORIZONTAL_DEGREES],
    ['3.0', VERTICAL_DEGREES],
  ] as const)('of version %s has the field of view that version asks for, and reads back the same', async (version, degrees) => {
    const written = issue();
    const { file, textByName } = await filesOf([written], version);

    expect(Number(/<FieldOfView>(.*)<\/FieldOfView>/.exec(textByName['viewpoint.bcfv'])?.[1])).toBeCloseTo(degrees, 3);
    const { issues, warnings } = await readIssues(file, ASPECT_RATIO);
    expect(warnings).toEqual([]);
    expect(issues).toHaveLength(1);
    const [read] = issues;
    expect(read).toMatchObject({ guid: written.guid, title: 'Narrow & low door', creationAuthor: 'sam', labels: ['IDS'] });
    expect(read.comments.map(({ comment }) => comment)).toEqual(['Is it <0.8 m?']);
    expect(read.viewpoints[0].snapshot).toBe(PICTURE);
    const view = sceneViewpointOf(read.viewpoints[0], CENTER);
    expect(view.camera).toMatchObject({ kind: 'perspective', cameraViewPoint: [1, -2, 3], aspectRatio: ASPECT_RATIO });
    expect(view.camera?.kind === 'perspective' && view.camera.fieldOfView).toBeCloseTo(VERTICAL_DEGREES, 9);
    expect(view).toMatchObject({ selection: VIEW.selection, coloring: VIEW.coloring, clippingPlanes: VIEW.clippingPlanes });
    expect(view.visibility?.exceptions).toEqual(VIEW.visibility?.exceptions);
  });

  it('of version 3.0 lists the types, statuses and labels its issues use', async () => {
    const { textByName } = await filesOf([issue({ topicType: 'A & B' }), issue({ topicStatus: 'Closed' })], '3.0');

    const xml = new DOMParser().parseFromString(textByName['extensions.xml'], 'application/xml');
    const textsOf = (name: string) => [...xml.getElementsByTagName(name)].map(({ textContent }) => textContent);
    expect(textsOf('TopicType')).toEqual(['A & B', 'Issue']);
    expect(textsOf('TopicStatus')).toEqual(['Open', 'Closed']);
    expect(textsOf('TopicLabel')).toEqual(['IDS']);
  });

  it('of version 3.0 is refused with the titles of the issues that have no type', async () => {
    const untyped = issue({ topicType: undefined, title: 'From another tool' });

    await expect(filesOf([issue(), untyped], '3.0')).rejects.toThrow('"From another tool"');
    await expect(filesOf([issue(), untyped], '2.1')).resolves.toBeDefined();
  });
});

it('opened issues replace the known ones with the same guid', () => {
  const [kept, stale] = [issue({ title: 'Kept' }), issue({ title: 'Stale' })];

  const merged = withOpenedIssues([stale, kept], [{ ...stale, title: 'Newer' }, issue({ title: 'New' })]);

  expect(merged.map(({ title }) => title)).toEqual(['Kept', 'Newer', 'New']);
});

it('the issue of a failed rule has the counts and at most three reasons of each requirement', () => {
  const failed = ['0.5', '0.6', '0.7', '0.75', '0.75'].map((width, index) => ({ expressId: index, name: 'Door', reason: `It is ${width} m.` }));
  const rule = {
    id: 'rule',
    name: 'Doors are wide',
    passed: false,
    passedExpressIds: [10, 11],
    applicableCount: 7,
    note: null,
    failedRequirements: [{ id: 'width', title: 'OverallWidth', failed, addableProperty: null }],
  };

  const reported = issueOfFailedRule(rule, {
    author: 'sam',
    idsTitle: 'Door rules',
    header: [],
    viewpoint: storedViewpointOf(VIEW, CENTER),
  });

  expect(reported).toMatchObject({ title: 'Doors are wide', topicType: 'Error', topicStatus: 'Open', labels: ['IDS', 'Door rules'] });
  expect(reported.description).toBe(
    '2 of 7 elements pass.\nOverallWidth: 5 failed\n- It is 0.5 m.\n- It is 0.6 m.\n- It is 0.7 m.\n- other reasons: 1',
  );
});
