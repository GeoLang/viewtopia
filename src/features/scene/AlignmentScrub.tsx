import { useEffect, useMemo, useState } from 'react';
import { Button, Select, Slider, Stack, Text } from '@mantine/core';
import { Cartesian3, Color, Matrix4 } from 'cesium';
import type { Cesium3DTileset } from 'cesium';
import { authHeaders, noticeRefusal } from '../../lib/apiAuth';
import { randomUuid } from '../../lib/randomUuid';
import { depthTestOffUntilHorizon } from '../../viewer/horizonDepthTest';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { getAuthToken } from '../auth/store';
import { ElementApiError, errorBodyOf } from '../elements/elementService';
import { addFacePlane } from './tilesetSection';
import { alignmentsFrom, crossSectionPlane, stationAt, type ModelAlignments, type UnreadableAlignment } from './alignmentSection';

function requestRender(): void {
  getActiveCesiumViewer()?.scene.requestRender();
}

async function fetchAlignments(assetId: string, signal: AbortSignal): Promise<ModelAlignments> {
  if (!getAuthToken()) throw new ElementApiError('Sign in to read the alignments of this model.', 401, null);
  const response = await fetch(`/v1/assets/${encodeURIComponent(assetId)}/alignments`, {
    headers: authHeaders(),
    signal,
  });
  noticeRefusal(response.status);
  if (!response.ok) {
    const body = errorBodyOf(await response.text());
    throw new ElementApiError(
      body?.message ?? `tiletopia answered HTTP ${response.status}.`,
      response.status,
      body?.code ?? null,
    );
  }
  return alignmentsFrom(await response.json());
}

function UnreadableAlignments({ unreadable }: { unreadable: readonly UnreadableAlignment[] }) {
  return unreadable.map(({ expressId, reason }) => (
    <Text key={expressId} size="xs" c="dimmed" data-testid="alignment-unreadable">
      {expressId === null ? 'The alignments' : `Alignment #${expressId}`} could not be read: {reason}
    </Text>
  ));
}

export function AlignmentScrub({ assetId, tileset }: { assetId: string; tileset: Cesium3DTileset }) {
  const [found, setFound] = useState<ModelAlignments | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [curveId, setCurveId] = useState<number | null>(null);
  const [distance, setDistance] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFound(null);
    setFailure(null);
    fetchAlignments(assetId, controller.signal)
      .then((answer) => {
        setFound(answer);
        setCurveId(answer.alignments[0]?.expressId ?? null);
        setDistance(0);
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setFailure(reason instanceof Error ? reason.message : String(reason));
      });
    return () => controller.abort();
  }, [assetId]);

  const curves = found?.alignments ?? [];
  const curve = curves.find((item) => item.expressId === curveId) ?? curves[0] ?? null;
  const station = useMemo(
    () => (curve ? stationAt(curve.stations, distance) : null),
    [curve, distance],
  );

  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!viewer || !station) return;
    const world = Matrix4.multiplyByPoint(
      tileset.root.computedTransform,
      new Cartesian3(station.position[0], station.position[1], station.position[2]),
      new Cartesian3(),
    );
    const entity = viewer.entities.add({
      position: world,
      point: {
        pixelSize: 12,
        color: Color.VIOLET,
        outlineColor: Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: depthTestOffUntilHorizon(viewer),
      },
    });
    viewer.scene.requestRender();
    return () => {
      if (viewer.isDestroyed()) return;
      viewer.entities.remove(entity);
      viewer.scene.requestRender();
    };
  }, [station, tileset]);

  if (failure) {
    return (
      <Text size="xs" c="red" data-testid="alignment-error">
        {failure}
      </Text>
    );
  }
  if (!found) return null;
  if (!curve) return <UnreadableAlignments unreadable={found.unreadable} />;

  const plane = crossSectionPlane(station ?? curve.stations[0]);

  return (
    <Stack gap={4} data-testid="alignment-scrub">
      {curves.length > 1 && (
        <Select
          size="xs"
          label="Alignment"
          allowDeselect={false}
          data={curves.map((item) => ({ value: String(item.expressId), label: item.name || `#${item.expressId}` }))}
          value={String(curve.expressId)}
          onChange={(value) => {
            setCurveId(Number(value));
            setDistance(0);
          }}
        />
      )}
      <Text size="xs" c="dimmed">
        {curve.name || `#${curve.expressId}`}: {distance.toFixed(1)} m of {curve.length.toFixed(1)} m
      </Text>
      <Slider
        size="xs"
        color="violet"
        min={0}
        max={Math.max(curve.length, 0)}
        step={0.1}
        value={Math.min(distance, curve.length)}
        onChange={setDistance}
        label={null}
        disabled={curve.length <= 0}
      />
      <Button
        size="xs"
        variant="light"
        color="violet"
        disabled={plane === null}
        onClick={() => {
          if (!plane) return;
          addFacePlane(tileset, { id: randomUuid(), normal: plane.normal, offset: plane.offset }, requestRender);
        }}
        fullWidth
      >
        Cut a cross-section here
      </Button>
      <UnreadableAlignments unreadable={found.unreadable} />
    </Stack>
  );
}
