import {
  createBCFProject,
  createBCFTopic,
  readBCF,
  translateViewpoint,
  writeBCF,
  type BCFComponent,
  type BCFDirection,
  type BCFHeaderFile,
  type BCFTopic,
  type BCFViewpoint,
} from '@ifc-lite/bcf';
import { Math as CesiumMath } from 'cesium';
import { strToU8, unzipSync, zipSync } from 'fflate';
import type { BcfCamera, BcfComponent, BcfVector, BcfViewpoint } from '../features/coordination/api';
import { bcfVector } from '../features/coordination/viewpoint';
import type { IdsSpecificationCheck } from './checkIds';

export type BcfVersion = '2.1' | '3.0';

function pointOf([x, y, z]: BcfVector): BCFDirection {
  return { x, y, z };
}

function storedComponentsOf(components: BcfComponent[]): BCFComponent[] {
  return components.flatMap(({ ifcGuid }) => (ifcGuid === null ? [] : [{ ifcGuid }]));
}

function sceneComponentsOf(components: BCFComponent[] = []): BcfComponent[] {
  return components.map(({ ifcGuid, originatingSystem, authoringToolId }) => ({
    ifcGuid: ifcGuid ?? null,
    originatingSystem: originatingSystem ?? null,
    authoringToolId: authoringToolId ?? null,
  }));
}

export function horizontalDegrees(verticalDegrees: number, aspectRatio: number): number {
  return CesiumMath.toDegrees(2 * Math.atan(Math.tan(CesiumMath.toRadians(verticalDegrees) / 2) * aspectRatio));
}

export function storedViewpointOf(viewpoint: BcfViewpoint, [centerX, centerY]: number[]): BCFViewpoint {
  const { guid, camera, selection, visibility, coloring, clippingPlanes } = viewpoint;
  const pose = camera && {
    cameraViewPoint: pointOf(camera.cameraViewPoint),
    cameraDirection: pointOf(camera.cameraDirection),
    cameraUpVector: pointOf(camera.cameraUpVector),
    aspectRatio: camera.aspectRatio,
  };
  const stored: BCFViewpoint = {
    guid,
    ...(pose && camera.kind === 'perspective' && { perspectiveCamera: { ...pose, fieldOfView: camera.fieldOfView } }),
    ...(pose &&
      camera.kind === 'orthogonal' && { orthogonalCamera: { ...pose, viewToWorldScale: camera.viewToWorldScale } }),
    components: {
      selection: storedComponentsOf(selection),
      visibility: visibility
        ? {
            defaultVisibility: visibility.defaultVisibility,
            exceptions: storedComponentsOf(visibility.exceptions),
            viewSetupHints: {
              spacesVisible: visibility.spacesVisible,
              spaceBoundariesVisible: visibility.spaceBoundariesVisible,
              openingsVisible: visibility.openingsVisible,
            },
          }
        : undefined,
      coloring: coloring.map(({ color, components }) => ({ color, components: storedComponentsOf(components) })),
    },
    clippingPlanes: clippingPlanes.map(({ location, direction }) => ({
      location: pointOf(location),
      direction: pointOf(direction),
    })),
  };
  // tiletopia-wasm moves a model's middle to x 0 and y 0, and bcf coordinates are those of the IFC
  return translateViewpoint(stored, { x: centerX, y: centerY, z: 0 });
}

function sceneCameraOf({ perspectiveCamera, orthogonalCamera }: BCFViewpoint): BcfCamera | null {
  const camera = perspectiveCamera ?? orthogonalCamera;
  if (!camera) return null;
  if (camera.aspectRatio === undefined) throw new Error('This view has no aspect ratio.');
  const pose = {
    cameraViewPoint: bcfVector(camera.cameraViewPoint),
    cameraDirection: bcfVector(camera.cameraDirection),
    cameraUpVector: bcfVector(camera.cameraUpVector),
    aspectRatio: camera.aspectRatio,
  };
  return 'fieldOfView' in camera
    ? { kind: 'perspective', ...pose, fieldOfView: camera.fieldOfView }
    : { kind: 'orthogonal', ...pose, viewToWorldScale: camera.viewToWorldScale };
}

export function sceneViewpointOf(stored: BCFViewpoint, [centerX, centerY]: number[]): BcfViewpoint {
  const moved = translateViewpoint(stored, { x: -centerX, y: -centerY, z: 0 });
  const { selection, visibility, coloring = [] } = moved.components ?? {};
  return {
    guid: moved.guid,
    index: null,
    snapshotFormat: null,
    camera: sceneCameraOf(moved),
    selection: sceneComponentsOf(selection),
    visibility: visibility
      ? {
          defaultVisibility: visibility.defaultVisibility,
          spacesVisible: visibility.viewSetupHints?.spacesVisible ?? false,
          spaceBoundariesVisible: visibility.viewSetupHints?.spaceBoundariesVisible ?? false,
          openingsVisible: visibility.viewSetupHints?.openingsVisible ?? false,
          exceptions: sceneComponentsOf(visibility.exceptions),
        }
      : null,
    coloring: coloring.map(({ color, components }) => ({ color, components: sceneComponentsOf(components) })),
    lines: [],
    clippingPlanes: (moved.clippingPlanes ?? []).map(({ location, direction }) => ({
      location: bcfVector(location),
      direction: bcfVector(direction),
    })),
  };
}

const REASONS_IN_DESCRIPTION = 3;

function descriptionOf({ passedExpressIds, applicableCount, note, failedRequirements }: IdsSpecificationCheck): string {
  const requirements = failedRequirements.map(({ title, failed }) => {
    const reasons = [...new Set(failed.map(({ reason }) => reason))];
    const left = reasons.length - REASONS_IN_DESCRIPTION;
    const listed = [...reasons.slice(0, REASONS_IN_DESCRIPTION), ...(left > 0 ? [`other reasons: ${left}`] : [])];
    return [`${title}: ${failed.length} failed`, ...listed.map((reason) => `- ${reason}`)].join('\n');
  });
  return [`${passedExpressIds.length} of ${applicableCount} elements pass.`, ...(note ? [note] : []), ...requirements].join('\n');
}

export function issueOfFailedRule(
  rule: IdsSpecificationCheck,
  { author, idsTitle, header, viewpoint }: { author: string; idsTitle: string; header: BCFHeaderFile[]; viewpoint: BCFViewpoint },
): BCFTopic {
  return {
    ...createBCFTopic({
      title: rule.name,
      description: descriptionOf(rule),
      author,
      topicType: 'Error',
      labels: ['IDS', idsTitle],
    }),
    header,
    viewpoints: [viewpoint],
  };
}

function withCameras(
  viewpoint: BCFViewpoint,
  change: <Camera extends { aspectRatio?: number; fieldOfView?: number }>(camera: Camera) => Camera,
): BCFViewpoint {
  const { perspectiveCamera, orthogonalCamera } = viewpoint;
  return {
    ...viewpoint,
    perspectiveCamera: perspectiveCamera && change(perspectiveCamera),
    orthogonalCamera: orthogonalCamera && change(orthogonalCamera),
  };
}

export interface OpenedIssues {
  issues: BCFTopic[];
  warnings: string[];
}

export async function readIssues(file: File, aspectRatio: number): Promise<OpenedIssues> {
  const warnings: string[] = [];
  const { version, topics } = await readBCF(file, { onWarning: (message) => warnings.push(message) });
  const issues = [...topics.values()].map((topic) => ({
    ...topic,
    viewpoints: topic.viewpoints.map(({ snapshotData: _sameAsSnapshot, ...viewpoint }) =>
      withCameras(viewpoint, (camera) => {
        if (version === '3.0') return camera;
        // bcf 2.1 FieldOfView is the horizontal angle and comes with no aspect ratio, and in 3.0 it is the vertical angle
        const { fieldOfView } = camera;
        if (fieldOfView === undefined) return { ...camera, aspectRatio };
        return { ...camera, aspectRatio, fieldOfView: horizontalDegrees(fieldOfView, 1 / aspectRatio) };
      }),
    ),
  }));
  return { issues, warnings };
}

function extensionsXml(issues: BCFTopic[]): string {
  const lists: { list: string; item: string; values: (string | undefined)[] }[] = [
    { list: 'TopicTypes', item: 'TopicType', values: issues.map(({ topicType }) => topicType) },
    { list: 'TopicStatuses', item: 'TopicStatus', values: issues.map(({ topicStatus }) => topicStatus) },
    { list: 'Priorities', item: 'Priority', values: issues.map(({ priority }) => priority) },
    { list: 'TopicLabels', item: 'TopicLabel', values: issues.flatMap(({ labels = [] }) => labels) },
    { list: 'Users', item: 'User', values: issues.map(({ assignedTo }) => assignedTo) },
    { list: 'SnippetTypes', item: 'SnippetType', values: issues.map(({ bimSnippet }) => bimSnippet?.snippetType) },
    { list: 'Stages', item: 'Stage', values: issues.map(({ stage }) => stage) },
  ];
  const xml = document.implementation.createDocument(null, 'Extensions');
  for (const { list, item, values } of lists) {
    const listElement = xml.documentElement.appendChild(xml.createElement(list));
    for (const value of new Set(values.filter((used) => used?.trim()))) {
      listElement.appendChild(xml.createElement(item)).textContent = value ?? null;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(xml)}`;
}

export async function writeIssues(issues: BCFTopic[], { version, projectName }: { version: BcfVersion; projectName: string }): Promise<Blob> {
  const incomplete = issues.filter(({ topicType, topicStatus }) => !topicType?.trim() || !topicStatus?.trim());
  if (version === '3.0' && incomplete.length > 0) {
    const titles = incomplete.map(({ title }) => `"${title}"`).join(', ');
    throw new Error(`BCF 3.0 needs a type and a status on every issue, and these lack one: ${titles}. BCF 2.1 does not.`);
  }
  const written = issues.map((issue) => ({
    ...issue,
    viewpoints: issue.viewpoints.map((viewpoint) =>
      withCameras(viewpoint, (camera) => {
        const { fieldOfView, aspectRatio } = camera;
        if (version === '3.0' || fieldOfView === undefined || aspectRatio === undefined) return camera;
        return { ...camera, fieldOfView: horizontalDegrees(fieldOfView, aspectRatio) };
      }),
    ),
  }));
  const archive = await writeBCF({
    ...createBCFProject({ name: projectName, version }),
    topics: new Map(written.map((issue) => [issue.guid, issue])),
  });
  if (version === '2.1') return archive;
  // bcf 3.0 requires extensions.xml, and writeBCF leaves it out
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  return new Blob([zipSync({ ...files, 'extensions.xml': strToU8(extensionsXml(issues)) })]);
}

export function withOpenedIssues(known: BCFTopic[], opened: BCFTopic[]): BCFTopic[] {
  const openedGuids = new Set(opened.map(({ guid }) => guid));
  return [...known.filter(({ guid }) => !openedGuids.has(guid)), ...opened];
}
