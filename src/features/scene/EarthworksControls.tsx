import { useCallback, useEffect, useState } from 'react';
import { Button, Fieldset, Group, NumberInput, ScrollArea, Select, Stack, Switch, Table, Text } from '@mantine/core';
import type { ImageryLayer } from 'cesium';
import { addRasterOverlay, removeOverlay } from '../../lib/terrainAnalysis';
import { listReadyTerrains, type ReadyTerrain } from '../../lib/tiletopiaAssets';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { exportEarthworksCsv, saveDownloadedFile } from '../coordination/api';
import { ElementSetPicker } from '../elements/ElementSetPicker';
import { CLASS_KEY } from '../elements/propertyChoices';
import type { GroupValues } from '../elements/quantities';
import type { AlignmentCurve } from './alignmentSection';
import {
  earthworksQuery,
  hasDesign,
  readEarthworks,
  type CutAndFillImage,
  type DesignSide,
  type Earthworks,
  type EarthworksRequest,
  type EarthworksVolumes,
} from './earthworks';
import { formatStation, stationValueAt } from './stationNumbers';

const IMAGE_OPACITY = 0.8;

function useCutAndFillOnMap(image: CutAndFillImage | null, onError: (failure: unknown) => void): void {
  useEffect(() => {
    if (!image) return;
    let layer: ImageryLayer | null = null;
    let cancelled = false;
    const drop = () => {
      removeOverlay(layer);
      getActiveCesiumViewer()?.scene.requestRender();
    };
    addRasterOverlay(
      `data:image/png;base64,${image.pngBase64}`,
      [image.west, image.south, image.east, image.north],
      IMAGE_OPACITY,
    )
      .then((added) => {
        layer = added;
        if (cancelled) drop();
        else getActiveCesiumViewer()?.scene.requestRender();
      })
      .catch(onError);
    return () => {
      cancelled = true;
      drop();
    };
  }, [image, onError]);
}

function cubicMetres(volume: number): string {
  return volume.toLocaleString('en', { maximumFractionDigits: 0 });
}

function VolumeCells({ volumes }: { volumes: EarthworksVolumes }) {
  return [volumes.cutCubicMetres, volumes.fillCubicMetres, volumes.netCubicMetres].map((volume, column) => (
    <Table.Td key={column} ta="right">
      {cubicMetres(volume)}
    </Table.Td>
  ));
}

function EarthworksTable({
  earthworks,
  stationText,
  onStation,
}: {
  earthworks: Earthworks;
  stationText: (distance: number) => string;
  onStation: (distance: number) => void;
}) {
  const { total, intervals, pastTheEnds } = earthworks;
  const withDesign = intervals.filter(hasDesign);
  const withoutDesignCount = intervals.length - withDesign.length;
  return (
    <>
      <ScrollArea.Autosize mah={280}>
        <Table fz="xs" verticalSpacing={2} data-testid="earthworks-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>From</Table.Th>
              <Table.Th ta="right">Cut, m³</Table.Th>
              <Table.Th ta="right">Fill, m³</Table.Th>
              <Table.Th ta="right">Net, m³</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {withDesign.map((interval) => (
              <Table.Tr key={interval.from}>
                <Table.Td>
                  <Button size="compact-xs" variant="subtle" color="violet" onClick={() => onStation(interval.from)}>
                    {stationText(interval.from)}
                  </Button>
                </Table.Td>
                <VolumeCells volumes={interval} />
              </Table.Tr>
            ))}
            {hasDesign(pastTheEnds) && (
              <Table.Tr>
                <Table.Td>Past the ends</Table.Td>
                <VolumeCells volumes={pastTheEnds} />
              </Table.Tr>
            )}
            <Table.Tr fw={600}>
              <Table.Td>Total</Table.Td>
              <VolumeCells volumes={total} />
            </Table.Tr>
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
      <Text size="xs" c="dimmed">
        Net is fill minus cut.
        {withoutDesignCount > 0 && ` ${withoutDesignCount} intervals without these elements are left out.`}
      </Text>
      {total.squareMetresWithoutGround > 0 && (
        <Text size="xs" c="yellow" data-testid="earthworks-without-ground">
          The terrain has no ground under {cubicMetres(total.squareMetresWithoutGround)} m² of the design. That area has no
          volume here.
        </Text>
      )}
    </>
  );
}

export function EarthworksControls({
  assetId,
  curve,
  lengthUnitMetres,
  onStation,
}: {
  assetId: string;
  curve: AlignmentCurve;
  lengthUnitMetres: number;
  onStation: (distance: number) => void;
}) {
  const [terrains, setTerrains] = useState<ReadyTerrain[]>([]);
  const [design, setDesign] = useState<GroupValues>({ key: CLASS_KEY, values: [] });
  const [side, setSide] = useState<DesignSide | null>(null);
  const [terrainId, setTerrainId] = useState<string | null>(null);
  const [intervalMetres, setIntervalMetres] = useState<number | string>(100);
  const [computed, setComputed] = useState<{ request: EarthworksRequest; earthworks: Earthworks } | null>(null);
  const [computing, setComputing] = useState(false);
  const [coloured, setColoured] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const showFailure = useCallback((reason: unknown) => {
    setFailure(reason instanceof Error ? reason.message : String(reason));
  }, []);

  useEffect(() => {
    listReadyTerrains().then(setTerrains).catch(showFailure);
  }, [showFailure]);

  const image = computed?.earthworks.image ?? null;
  useCutAndFillOnMap(coloured ? image : null, showFailure);

  const stationText = (distance: number) => {
    const value = stationValueAt(curve.namedStations, curve.length, distance);
    return value === null ? `${distance} m` : formatStation(value, lengthUnitMetres);
  };

  const request: EarthworksRequest | null =
    design.values.length > 0 && side !== null && terrainId !== null && Number(intervalMetres) >= 1
      ? { design, side, terrainId, alignmentId: curve.expressId, intervalMetres: Number(intervalMetres) }
      : null;

  const compute = () => {
    if (!request) return;
    setFailure(null);
    setComputed(null);
    setComputing(true);
    readEarthworks(assetId, request)
      .then((earthworks) => setComputed({ request, earthworks }))
      .catch(showFailure)
      .finally(() => setComputing(false));
  };

  const changed = <Value,>(set: (value: Value) => void) => (value: Value) => {
    setComputed(null);
    set(value);
  };

  return (
    <Fieldset legend="Earthworks" p="xs" disabled={computing} data-testid="earthworks">
      <Stack gap={4}>
        <ElementSetPicker
          assetId={assetId}
          chosen={design}
          noValuesText="Elements of the design"
          onChange={changed(setDesign)}
          onError={showFailure}
        />
        <Select
          size="xs"
          label="Design surface"
          placeholder="Top or bottom of the elements"
          data={[
            { value: 'bottom', label: 'Bottom, such as under a pavement' },
            { value: 'top', label: 'Top, such as of a fill' },
          ]}
          value={side}
          onChange={(value) => changed(setSide)(value as DesignSide | null)}
        />
        <Select
          size="xs"
          label="Existing ground"
          placeholder={terrains.length === 0 ? 'Upload a terrain first' : 'Uploaded terrain'}
          searchable
          data={terrains.map(({ id, name }) => ({ value: id, label: name }))}
          value={terrainId}
          onChange={changed(setTerrainId)}
        />
        <NumberInput
          size="xs"
          label="Interval, m"
          min={1}
          value={intervalMetres}
          onChange={changed(setIntervalMetres)}
        />
        <Button size="xs" variant="light" color="violet" disabled={!request} loading={computing} onClick={compute} fullWidth>
          Compute cut and fill
        </Button>
        {failure && (
          <Text size="xs" c="red" data-testid="earthworks-error">
            {failure}
          </Text>
        )}
        {computed && (
          <>
            <EarthworksTable earthworks={computed.earthworks} stationText={stationText} onStation={onStation} />
            <Switch
              size="xs"
              color="violet"
              label="Colour cut and fill on the terrain"
              checked={coloured}
              onChange={(event) => setColoured(event.currentTarget.checked)}
            />
            {coloured && (
              <Text size="xs" c="dimmed" data-testid="earthworks-legend">
                Red is cut and blue is fill, darkest at {computed.earthworks.image.darkestMetres.toFixed(1)} m. Hide the model to
                see what is under it.
              </Text>
            )}
            <Group gap={4}>
              <Button
                size="compact-xs"
                variant="light"
                color="violet"
                onClick={() => {
                  exportEarthworksCsv(assetId, earthworksQuery(computed.request)).then(saveDownloadedFile).catch(showFailure);
                }}
              >
                Download CSV
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Fieldset>
  );
}
