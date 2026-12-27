import { useEffect, useMemo, useState } from 'react';
import { Button, Select, Slider, Stack, Text, TextInput } from '@mantine/core';
import { Cartesian2, Cartesian3, Color, DistanceDisplayCondition, LabelStyle, Matrix4, VerticalOrigin } from 'cesium';
import type { Cesium3DTileset } from 'cesium';
import { authHeaders, noticeRefusal } from '../../lib/apiAuth';
import { randomUuid } from '../../lib/randomUuid';
import { depthTestOffUntilHorizon } from '../../viewer/horizonDepthTest';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { getAuthToken } from '../auth/store';
import { ElementApiError, errorBodyOf } from '../elements/elementService';
import { EarthworksControls } from './EarthworksControls';
import { addFacePlane } from './tilesetSection';
import {
  alignmentsFrom,
  crossSectionPlane,
  stationAt,
  type AlignmentCurve,
  type AlignmentStation,
  type ModelAlignments,
  type UnreadableAlignment,
} from './alignmentSection';
import { distanceOfStationValue, formatStation, lastNamedStation, parseStation, stationValueAt } from './stationNumbers';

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

function worldPosition(tileset: Cesium3DTileset, station: AlignmentStation): Cartesian3 {
  return Matrix4.multiplyByPoint(
    tileset.root.computedTransform,
    new Cartesian3(station.position[0], station.position[1], station.position[2]),
    new Cartesian3(),
  );
}

const STATION_LABEL_RANGE_METRES = 5000;

function useNamedStationsOnMap(tileset: Cesium3DTileset, curve: AlignmentCurve | null): void {
  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!viewer || !curve) return;
    const entities = curve.namedStations.flatMap(({ name, distance }) => {
      const at = distance === null ? null : stationAt(curve.stations, distance);
      if (!at) return [];
      return [
        viewer.entities.add({
          position: worldPosition(tileset, at),
          point: {
            pixelSize: 7,
            color: Color.WHITE,
            outlineColor: Color.VIOLET,
            outlineWidth: 2,
            disableDepthTestDistance: depthTestOffUntilHorizon(viewer),
          },
          label: {
            text: name,
            font: '13px sans-serif',
            fillColor: Color.WHITE,
            outlineColor: Color.BLACK,
            outlineWidth: 2,
            style: LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: VerticalOrigin.BOTTOM,
            pixelOffset: new Cartesian2(0, -10),
            distanceDisplayCondition: new DistanceDisplayCondition(0, STATION_LABEL_RANGE_METRES),
            disableDepthTestDistance: depthTestOffUntilHorizon(viewer),
          },
        }),
      ];
    });
    viewer.scene.requestRender();
    return () => {
      if (viewer.isDestroyed()) return;
      for (const entity of entities) viewer.entities.remove(entity);
      viewer.scene.requestRender();
    };
  }, [curve, tileset]);
}

function StationSearch({
  curve,
  lengthUnitMetres,
  onFound,
}: {
  curve: AlignmentCurve;
  lengthUnitMetres: number;
  onFound: (distance: number) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const placed = curve.namedStations.filter((station) => station.distance !== null);
  const unplacedCount = curve.namedStations.length - placed.length;
  const numbered = placed.some((station) => station.value !== null);

  const search = () => {
    const value = parseStation(text, lengthUnitMetres);
    if (value === null) {
      setError(`Type a station such as ${formatStation(stationValueAt(curve.namedStations, curve.length, 0) ?? 0, lengthUnitMetres)}`);
      return;
    }
    const distance = distanceOfStationValue(curve.namedStations, curve.length, value);
    if (distance === null) {
      setError('This station is not on the alignment.');
      return;
    }
    setError(null);
    onFound(distance);
  };

  return (
    <>
      {placed.length > 0 && (
        <Select
          size="xs"
          label="Named station"
          placeholder="Search by name"
          searchable
          value={null}
          data={placed.map((station) => ({ value: String(station.expressId), label: station.name }))}
          onChange={(id) => {
            const chosen = placed.find((station) => String(station.expressId) === id);
            if (chosen?.distance != null) onFound(chosen.distance);
          }}
        />
      )}
      {numbered && (
        <TextInput
          size="xs"
          label="Go to station"
          value={text}
          error={error}
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') search();
          }}
        />
      )}
      {unplacedCount > 0 && (
        <Text size="xs" c="dimmed" data-testid="stations-unplaced">
          {unplacedCount} named {unplacedCount === 1 ? 'station has' : 'stations have'} no distance in the file.
        </Text>
      )}
    </>
  );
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
  useNamedStationsOnMap(tileset, curve);

  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!viewer || !station) return;
    const entity = viewer.entities.add({
      position: worldPosition(tileset, station),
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
  const stationValue = stationValueAt(curve.namedStations, curve.length, distance);
  const lastNamed = lastNamedStation(curve.namedStations, distance);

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
      {stationValue !== null && (
        <Text size="xs" data-testid="alignment-station">
          Station {formatStation(stationValue, found.lengthUnitMetres)}
        </Text>
      )}
      {lastNamed && (
        <Text size="xs" c="dimmed" data-testid="alignment-last-named">
          {lastNamed.beyond < 0.05 ? `At ${lastNamed.name}` : `${lastNamed.beyond.toFixed(1)} m after ${lastNamed.name}`}
        </Text>
      )}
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
      <StationSearch key={curve.expressId} curve={curve} lengthUnitMetres={found.lengthUnitMetres} onFound={setDistance} />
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
      <EarthworksControls
        key={`${assetId} ${curve.expressId}`}
        assetId={assetId}
        curve={curve}
        lengthUnitMetres={found.lengthUnitMetres}
        onStation={setDistance}
      />
      <UnreadableAlignments unreadable={found.unreadable} />
    </Stack>
  );
}
