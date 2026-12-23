/**
 * Real Estate Plugin — Parcel search, comparable sales, and parcel editing.
 */

import { useEffect, useRef, useState } from 'react';
import { IconBuildingEstate, IconX } from '@tabler/icons-react';
import { ParcelPanel } from '../../components/tools/ParcelPanel';
import { CompsPanel, type CompSale } from '../../components/tools/CompsPanel';
import { ParcelEditPanel } from '../../components/tools/ParcelEditPanel';
import { DealPanel } from '../../features/deals/DealPanel';
import { Tabs, ActionIcon } from '@mantine/core';
import type { PluginDefinition, PluginContext, PluginMapContext } from '../sdk';
import {
  discoverBranch,
  mergeParcels,
  splitParcel,
  discoverParcelSource,
  type ParcelRecord,
} from '../../lib/realEstate';
import { fetchBranchDataset, type CreditedBranch } from '../../lib/branchFeatures';
import { siteShortlist } from '../../features/siteRanking/siteRanking';
import { useAgentLayerStore } from '../../store/agentLayers';
import { SiteWeightsPanel } from './SiteWeightsPanel';

const PARCEL_LAYER = 'real-estate-parcel';
const COMPS_LAYER = 'real-estate-comps';
const SELECTION_LAYER = 'real-estate-selection';
const SPLIT_LINE_LAYER = 'real-estate-split-line';

async function creditedBranch(branchId: string): Promise<CreditedBranch> {
  return { id: branchId, ...(await fetchBranchDataset(branchId)) };
}

function RealEstatePanel({ ctx }: { ctx: PluginContext }) {
  const [parcelsBranch, setParcelsBranch] = useState<CreditedBranch | null>(null);
  const [salesBranch, setSalesBranch] = useState<CreditedBranch | null>(null);
  const [salesDataset, setSalesDataset] = useState<string | null>(null);
  const [subject, setSubject] = useState<{ lat: number; lng: number } | null>(null);
  const [selected, setSelected] = useState<ParcelRecord[]>([]);
  const [comps, setComps] = useState<CompSale[]>([]);
  const [firstTab] = useState(() =>
    siteShortlist(useAgentLayerStore.getState().layers) ? 'sites' : 'parcels',
  );

  // the plugin context is rebuilt on every app-store change, so map calls made
  // outside render go through a ref instead of an effect dependency
  const mapRef = useRef<PluginMapContext>(ctx.map);
  mapRef.current = ctx.map;
  const [splitLine, setSplitLine] = useState<GeoJSON.LineString | null>(null);
  const splitClicksRef = useRef<Array<[number, number]>>([]);
  const stopClicksRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    // a settings override wins over discovery
    const overrideParcels = ctx.settings.get<string>('parcelBranchId', '');
    const overrideSales = ctx.settings.get<string>('salesBranchId', '');
    (async () => {
      const source = overrideParcels ? null : await discoverParcelSource();
      const parcels = overrideParcels
        ? await creditedBranch(overrideParcels)
        : (source?.parcelsBranch ?? null);
      const sales = source?.salesDataset ?? null;
      const discoveredSales = sales && !overrideSales ? await discoverBranch(sales) : null;
      const salesSource = overrideSales ? await creditedBranch(overrideSales) : discoveredSales;
      if (!active) return;
      setParcelsBranch(parcels);
      setSalesDataset(sales);
      setSalesBranch(salesSource);
    })().catch(() => {
      /* leave branches null; panels show a load hint */
    });
    return () => {
      active = false;
    };
  }, [ctx.settings]);

  useEffect(() => () => stopClicksRef.current?.(), []);

  const drawSelection = (parcels: ParcelRecord[]) => {
    const features = parcels
      .filter((p) => p.geometry)
      .map((p): GeoJSON.Feature => ({
        type: 'Feature',
        geometry: p.geometry as GeoJSON.Geometry,
        properties: { apn: p.apn, address: p.address },
      }));
    if (features.length === 0) {
      mapRef.current.removeLayer(SELECTION_LAYER);
      return;
    }
    mapRef.current.addGeoJsonLayer(
      SELECTION_LAYER,
      { type: 'FeatureCollection', features },
      { color: '#be4bdb', opacity: 0.35, lineWidth: 2, datasetId: parcelsBranch?.datasetId, attribution: parcelsBranch?.attribution },
    );
  };

  const clearSplitLine = () => {
    stopClicksRef.current?.();
    stopClicksRef.current = null;
    splitClicksRef.current = [];
    setSplitLine(null);
    mapRef.current.removeLayer(SPLIT_LINE_LAYER);
  };

  const addToSelection = (parcel: ParcelRecord) => {
    if (selected.some((p) => p.id === parcel.id)) return;
    const next = [...selected, parcel];
    setSelected(next);
    drawSelection(next);
  };

  const clearSelection = () => {
    setSelected([]);
    drawSelection([]);
    clearSplitLine();
  };

  const handleStartSplit = () => {
    clearSplitLine();
    stopClicksRef.current = ctx.map.onMapClick(({ lat, lng }) => {
      splitClicksRef.current.push([lng, lat]);
      if (splitClicksRef.current.length < 2) return;
      const line: GeoJSON.LineString = {
        type: 'LineString',
        coordinates: splitClicksRef.current.slice(0, 2),
      };
      setSplitLine(line);
      mapRef.current.addGeoJsonLayer(SPLIT_LINE_LAYER, line, {
        color: '#fa5252',
        lineWidth: 3,
        filled: false,
      });
      stopClicksRef.current?.();
      stopClicksRef.current = null;
    });
  };

  const handleStartMerge = () => {
    clearSplitLine();
    drawSelection(selected);
  };

  const handleMerge = async () => {
    if (!parcelsBranch || selected.length < 2) return { success: false };
    const { newApn } = await mergeParcels(parcelsBranch.id, selected);
    clearSelection();
    return { success: true, newApn };
  };

  const handleSplit = async () => {
    if (!parcelsBranch || selected.length !== 1 || !splitLine) return { success: false };
    const { newApns } = await splitParcel(parcelsBranch.id, selected[0], splitLine);
    clearSelection();
    return { success: true, newApns };
  };

  const highlightParcel = (geometry: GeoJSON.Geometry | null) => {
    if (!geometry) {
      ctx.map.removeLayer(PARCEL_LAYER);
      return;
    }
    ctx.map.addGeoJsonLayer(
      PARCEL_LAYER,
      { type: 'Feature', geometry, properties: {} },
      { color: '#f76707', opacity: 0.25, lineWidth: 2, datasetId: parcelsBranch?.datasetId, attribution: parcelsBranch?.attribution },
    );
  };

  const showComps = (found: CompSale[]) => {
    setComps(found);
    // sales without coordinates in their properties can't be mapped
    const located = found.filter((c) => c.lat !== 0 || c.lng !== 0);
    if (located.length === 0) {
      ctx.map.removeLayer(COMPS_LAYER);
      return;
    }
    ctx.map.addGeoJsonLayer(
      COMPS_LAYER,
      {
        type: 'FeatureCollection',
        features: located.map((c): GeoJSON.Feature => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
          properties: {},
        })),
      },
      { color: '#2f9e44', lineWidth: 2, datasetId: salesBranch?.datasetId, attribution: salesBranch?.attribution },
    );
  };

  // fixed width so the panel doesn't resize when switching tabs
  return (
    <Tabs defaultValue={firstTab} w={400}>
      <Tabs.List>
        <Tabs.Tab value="parcels" size="xs">Parcels</Tabs.Tab>
        <Tabs.Tab value="comps" size="xs">Comps</Tabs.Tab>
        <Tabs.Tab value="edit" size="xs">Edit</Tabs.Tab>
        <Tabs.Tab value="deal" size="xs">Deal</Tabs.Tab>
        <Tabs.Tab value="sites" size="xs">Sites</Tabs.Tab>
        <ActionIcon size="sm" variant="subtle" ml="auto" title="Close" aria-label="Close" onClick={ctx.close}>
          <IconX size={14} />
        </ActionIcon>
      </Tabs.List>
      <Tabs.Panel value="parcels">
        <ParcelPanel
          branchId={parcelsBranch?.id ?? null}
          onFlyTo={(lat, lng, zoom) => ctx.map.flyTo(lng, lat, zoom)}
          onHighlightParcel={highlightParcel}
          onSubjectFound={(lat, lng) => setSubject({ lat, lng })}
          onAddToSelection={addToSelection}
        />
      </Tabs.Panel>
      <Tabs.Panel value="comps">
        <CompsPanel
          branchId={salesBranch?.id ?? null}
          salesDataset={salesDataset}
          subjectLat={subject?.lat ?? null}
          subjectLng={subject?.lng ?? null}
          onFlyTo={(lat, lng, zoom) => ctx.map.flyTo(lng, lat, zoom)}
          onCompsFound={showComps}
        />
      </Tabs.Panel>
      <Tabs.Panel value="edit">
        <ParcelEditPanel
          selectedParcels={selected.map((p) => p.apn)}
          splitLineDrawn={splitLine !== null}
          onStartSplit={handleStartSplit}
          onStartMerge={handleStartMerge}
          onConfirmSplit={handleSplit}
          onConfirmMerge={handleMerge}
          onCancel={clearSelection}
        />
      </Tabs.Panel>
      <Tabs.Panel value="deal">
        <DealPanel selectedParcels={selected} />
      </Tabs.Panel>
      <Tabs.Panel value="sites">
        <SiteWeightsPanel comps={comps} />
      </Tabs.Panel>
    </Tabs>
  );
}

const plugin: PluginDefinition = {
  id: 'real-estate',
  name: 'Real Estate',
  description: 'Parcel search, comparable sales analysis, parcel split/merge tools, and site weights with a PDF site report',
  version: '1.0.0',
  author: 'TileTopia-HQ',
  icon: <IconBuildingEstate size={14} />,
  Panel: RealEstatePanel,
  settings: [
    { key: 'parcelBranchId', label: 'Parcels Branch ID', type: 'text', description: 'UUID of the branch containing parcel data (blank = auto-discover parcels, then demo_parcels)' },
    { key: 'salesBranchId', label: 'Sales Branch ID', type: 'text', description: 'UUID of the branch containing sales data (blank = the sales dataset paired with the parcels dataset, sales for parcels and demo_sales for demo_parcels)' },
    { key: 'defaultRadius', label: 'Default Comp Radius (m)', type: 'number', defaultValue: 1600, min: 100, max: 50000 },
    { key: 'maxDays', label: 'Max Comp Age (days)', type: 'number', defaultValue: 365, min: 30, max: 1825 },
  ],
};

export default plugin;
