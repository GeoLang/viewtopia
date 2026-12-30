import { useCallback, useEffect, useState } from 'react';
import { Button, Fieldset, Group, NumberInput, ScrollArea, Select, Stack, Switch, Table, Text } from '@mantine/core';
import { type ImageryLayer, Rectangle, SingleTileImageryProvider } from 'cesium';
import { listReadyAssets, type ReadyAsset } from '../../lib/tiletopiaAssets';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { exportEarthworksCsv, saveDownloadedFile } from '../coordination/api';
import { ElementSetPicker } from '../elements/ElementSetPicker';
import { CLASS_KEY } from '../elements/propertyChoices';
import type { GroupValues } from '../elements/quantities';
import { useSpaceTimeStore } from '../spacetime/store';
import type { AlignmentCurve } from './alignmentSection';
import {
  earthworksQuery,
  hasDesign,
  listLandXmlSurfaces,
  readEarthworks,
  type CutAndFillImage,
  type DesignSide,
  type Earthworks,
  type EarthworksRequest,
  type EarthworksVolumes,
  type LandXmlSurface,
  type UploadedSurface,
} from './earthworks';
import { formatStation, stationValueAt } from './stationNumbers';

const IMAGE_OPACITY = 0.8;
const SITE_ZOOM = 16;
const ELEMENTS_OF_THE_MODEL = 'elements';

export interface AlignedModel {
  assetId: string;
  curve: AlignmentCurve;
  lengthUnitMetres: number;
  onStation: (distance: number) => void;
}

function surfaceKey({ assetId, elementId }: LandXmlSurface): string {
  return `${assetId} ${elementId}`;
}

async function drapeOnGlobe({ pngBase64, west, south, east, north }: CutAndFillImage): Promise<ImageryLayer | null> {
  const viewer = getActiveCesiumViewer();
  if (!viewer) return null;
  const provider = await SingleTileImageryProvider.fromUrl(`data:image/png;base64,${pngBase64}`, {
    rectangle: Rectangle.fromDegrees(west, south, east, north),
  });
  const layer = viewer.imageryLayers.addImageryProvider(provider);
  layer.alpha = IMAGE_OPACITY;
  return layer;
}

function removeFromGlobe(layer: ImageryLayer | null): void {
  const viewer = getActiveCesiumViewer();
  if (!layer || !viewer || viewer.isDestroyed()) return;
  if (viewer.imageryLayers.contains(layer)) viewer.imageryLayers.remove(layer, true);
}

function useCutAndFillOnMap(image: CutAndFillImage | null, onError: (failure: unknown) => void): void {
  useEffect(() => {
    if (!image) return;
    let layer: ImageryLayer | null = null;
    let cancelled = false;
    const drop = () => {
      removeFromGlobe(layer);
      getActiveCesiumViewer()?.scene.requestRender();
    };
    drapeOnGlobe(image)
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

function wholeNumber(value: number): string {
  // Math.round returns -0 for -0.2, and toLocaleString writes that as -0
  return (Math.round(value) + 0).toLocaleString('en');
}

function VolumeCells({ volumes }: { volumes: EarthworksVolumes }) {
  return [volumes.cutCubicMetres, volumes.fillCubicMetres, volumes.netCubicMetres].map((volume, column) => (
    <Table.Td key={column} ta="right">
      {wholeNumber(volume)}
    </Table.Td>
  ));
}

function EarthworksTable({
  earthworks,
  alignedModel,
}: {
  earthworks: Earthworks;
  alignedModel: AlignedModel | null;
}) {
  const { total, intervals, pastTheEnds, groundSquareMetresWithoutDesign, verticalCrsWarning } = earthworks;
  const withDesign = intervals.filter(hasDesign);
  const withoutDesignCount = intervals.length - withDesign.length;
  const stationText = ({ curve, lengthUnitMetres }: AlignedModel, distance: number) => {
    const value = stationValueAt(curve.namedStations, curve.length, distance);
    return value === null ? `${distance} m` : formatStation(value, lengthUnitMetres);
  };
  return (
    <>
      {verticalCrsWarning && (
        <Text size="xs" c="yellow" data-testid="earthworks-vertical-crs-warning">
          {verticalCrsWarning}
        </Text>
      )}
      <ScrollArea.Autosize mah={280}>
        <Table fz="xs" verticalSpacing={2} data-testid="earthworks-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{alignedModel && 'From'}</Table.Th>
              <Table.Th ta="right">Cut, m³</Table.Th>
              <Table.Th ta="right">Fill, m³</Table.Th>
              <Table.Th ta="right">Net, m³</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {alignedModel && withDesign.map((interval) => (
              <Table.Tr key={interval.from}>
                <Table.Td>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    color="violet"
                    onClick={() => alignedModel.onStation(interval.from)}
                  >
                    {stationText(alignedModel, interval.from)}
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
          {wholeNumber(total.squareMetresWithoutGround)} m² of the new survey or design has no old survey or existing ground
          under it. That area is not in the volumes.
        </Text>
      )}
      {groundSquareMetresWithoutDesign !== null && groundSquareMetresWithoutDesign > 0 && (
        <Text size="xs" c="dimmed" data-testid="earthworks-without-design">
          {wholeNumber(groundSquareMetresWithoutDesign)} m² of the old survey or existing ground is outside the new survey or
          design, as is normal when the old survey covers a larger site. That area is not in the volumes.
        </Text>
      )}
    </>
  );
}

export function EarthworksControls({ alignedModel }: { alignedModel: AlignedModel | null }) {
  const [terrains, setTerrains] = useState<ReadyAsset[]>([]);
  const [surfaces, setSurfaces] = useState<LandXmlSurface[]>([]);
  const [designKey, setDesignKey] = useState<string | null>(alignedModel ? ELEMENTS_OF_THE_MODEL : null);
  const [elements, setElements] = useState<GroupValues>({ key: CLASS_KEY, values: [] });
  const [side, setSide] = useState<DesignSide | null>(null);
  const [groundKey, setGroundKey] = useState<string | null>(null);
  const [intervalMetres, setIntervalMetres] = useState<number | string>(100);
  const [computed, setComputed] = useState<{ request: EarthworksRequest; earthworks: Earthworks } | null>(null);
  const [computing, setComputing] = useState(false);
  const [coloured, setColoured] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const showFailure = useCallback((reason: unknown) => {
    setFailure(reason instanceof Error ? reason.message : String(reason));
  }, []);

  useEffect(() => {
    listReadyAssets()
      .then((assets) => {
        setTerrains(assets.filter(({ assetType }) => assetType === 'terrain'));
        return listLandXmlSurfaces(assets);
      })
      .then(setSurfaces)
      .catch(showFailure);
  }, [showFailure]);

  const flyTo = useSpaceTimeStore((state) => state.flyTo);
  const image = computed?.earthworks.image ?? null;
  useCutAndFillOnMap(coloured ? image : null, showFailure);

  const uploads: { key: string; label: string; surface: UploadedSurface }[] = [
    ...terrains.map(({ id, name }) => ({ key: id, label: name, surface: { terrainId: id } })),
    ...surfaces.map((surface) => ({
      key: surfaceKey(surface),
      label: `${surface.elementId}, ${surface.fileName}`,
      surface,
    })),
  ];
  const uploadedOptions = uploads.map(({ key, label }) => ({ value: key, label }));
  const uploadedPlaceholder =
    uploads.length === 0 ? 'Upload a terrain or a LandXML first' : 'Terrain or LandXML surface';
  const uploadedWithKey = (chosenKey: string | null) => uploads.find(({ key }) => key === chosenKey)?.surface ?? null;
  const modelOfElements = designKey === ELEMENTS_OF_THE_MODEL ? alignedModel : null;

  const chosenElements = (): EarthworksRequest['design'] | null => {
    if (!modelOfElements || elements.values.length === 0 || side === null || !(Number(intervalMetres) >= 1)) return null;
    const { assetId, curve } = modelOfElements;
    return { assetId, elements, side, alignmentId: curve.expressId, intervalMetres: Number(intervalMetres) };
  };

  const design = uploadedWithKey(designKey) ?? chosenElements();
  const ground = uploadedWithKey(groundKey);

  const compute = () => {
    if (!design || !ground) return;
    const request = { design, ground };
    setFailure(null);
    setComputed(null);
    setComputing(true);
    readEarthworks(request)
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
        <Select
          size="xs"
          label="New survey or design"
          placeholder={uploadedPlaceholder}
          searchable
          allowDeselect={false}
          data={[
            ...(alignedModel ? [{ value: ELEMENTS_OF_THE_MODEL, label: 'Elements of this model' }] : []),
            ...uploadedOptions,
          ]}
          value={designKey}
          onChange={changed(setDesignKey)}
        />
        {modelOfElements && (
          <>
            <ElementSetPicker
              assetIds={[modelOfElements.assetId]}
              chosen={elements}
              noValuesText="Elements of the design"
              onChange={changed(setElements)}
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
          </>
        )}
        <Select
          size="xs"
          label="Old survey or existing ground"
          placeholder={uploadedPlaceholder}
          searchable
          data={uploadedOptions}
          value={groundKey}
          onChange={changed(setGroundKey)}
        />
        {modelOfElements && (
          <NumberInput
            size="xs"
            label="Interval, m"
            min={1}
            value={intervalMetres}
            onChange={changed(setIntervalMetres)}
          />
        )}
        <Button size="xs" variant="light" color="violet" disabled={!design || !ground} loading={computing} onClick={compute} fullWidth>
          Compute cut and fill
        </Button>
        {failure && (
          <Text size="xs" c="red" data-testid="earthworks-error">
            {failure}
          </Text>
        )}
        {computed && (
          <>
            <EarthworksTable earthworks={computed.earthworks} alignedModel={modelOfElements} />
            <Switch
              size="xs"
              color="violet"
              label="Colour cut and fill on the terrain"
              checked={coloured}
              onChange={(event) => setColoured(event.currentTarget.checked)}
            />
            {coloured && (
              <Text size="xs" c="dimmed" data-testid="earthworks-legend">
                Red is cut and blue is fill, darkest at {computed.earthworks.image.darkestMetres.toFixed(1)} m.
                {!('terrainId' in computed.request.design) && ' Hide the model to see what is under it.'}
              </Text>
            )}
            <Group gap={4}>
              <Button
                size="compact-xs"
                variant="light"
                color="violet"
                onClick={() => {
                  const { west, south, east, north } = computed.earthworks.image;
                  flyTo((west + east) / 2, (south + north) / 2, SITE_ZOOM);
                }}
              >
                Fly to it
              </Button>
              {modelOfElements && (
                <Button
                  size="compact-xs"
                  variant="light"
                  color="violet"
                  onClick={() => {
                    exportEarthworksCsv(modelOfElements.assetId, earthworksQuery(computed.request))
                      .then(saveDownloadedFile)
                      .catch(showFailure);
                  }}
                >
                  Download CSV
                </Button>
              )}
            </Group>
          </>
        )}
      </Stack>
    </Fieldset>
  );
}
