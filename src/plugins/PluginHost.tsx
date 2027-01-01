/**
 * PluginHost — React component that renders plugin panels and provides context.
 *
 * Usage in ToolPanels.tsx:
 *   import { PluginPanel } from '../plugins/PluginHost';
 *   // In the switch statement default case:
 *   default:
 *     return <PluginPanel pluginId={activePanel} onClose={close} />;
 */

import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { PANEL_TOP, PANEL_Z_INDEX, PanelCloseButton, usePanelDock } from '../components/PanelCard';
import { useAppStore } from '../store/app';
import { flyToBounds } from '../lib/flyToBounds';
import { addGeoJsonLayer, removeGeoJsonLayer } from '../lib/mapLayers';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { pluginSettingsKey } from './pluginSettingsKey';
import { getPlugin } from './registry';
import type { PluginContext, PluginMapContext, PluginStoreContext, PluginApiContext, PluginSettingsContext } from './sdk';

interface PluginPanelProps {
  pluginId: string;
  onClose: () => void;
}

export function PluginPanel({ pluginId, onClose }: PluginPanelProps) {
  const plugin = getPlugin(pluginId);
  const store = useAppStore();
  const flyTo = useSpaceTimeStore((s) => s.flyTo);
  const { dock, isPhone } = usePanelDock();

  const ctx: PluginContext = useMemo(() => {
    const mapCtx: PluginMapContext = {
      flyTo: (lng, lat, zoom) => flyTo(lng, lat, zoom ?? 14),
      getCursorCoords: () => store.cursorCoords,
      onMapClick: (cb) => {
        const handler = (e: Event) => cb((e as CustomEvent<{ lat: number; lng: number }>).detail);
        window.addEventListener('viewtopia:map:click', handler);
        return () => window.removeEventListener('viewtopia:map:click', handler);
      },
      addGeoJsonLayer,
      removeLayer: removeGeoJsonLayer,
      fitBounds: flyToBounds,
    };

    const storeCtx: PluginStoreContext = {
      getLayers: () => store.layers,
      getActivePanel: () => store.activePanel,
      getBasemap: () => store.basemap,
      setCustomBasemap: (basemap) => store.setCustomBasemap(basemap),
      getRenderer: () => store.renderer,
      getSettings: () => store.settings as unknown as Record<string, unknown>,
    };

    const apiCtx: PluginApiContext = {
      fetch: (path, options) => {
        const base = store.settings.tiletopiaUrl || '/api/v1';
        const url = path.startsWith('http') ? path : `${base}${path}`;
        return fetch(url, {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            ...(options?.headers || {}),
          },
        });
      },
      baseUrl: store.settings.tiletopiaUrl || '/api/v1',
    };

    const storageKey = pluginSettingsKey(pluginId);
    const settingsCtx: PluginSettingsContext = {
      get: <T = unknown>(key: string, defaultValue?: T): T => {
        try {
          const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
          return key in data ? data[key] : (defaultValue as T);
        } catch {
          return defaultValue as T;
        }
      },
      set: (key: string, value: unknown) => {
        try {
          const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
          data[key] = value;
          localStorage.setItem(storageKey, JSON.stringify(data));
        } catch { /* ignore */ }
      },
      getAll: () => {
        try {
          return JSON.parse(localStorage.getItem(storageKey) || '{}');
        } catch {
          return {};
        }
      },
    };

    return { map: mapCtx, store: storeCtx, api: apiCtx, settings: settingsCtx, close: onClose };
  }, [store, flyTo, onClose]);

  if (!plugin) {
    return null;
  }

  const { Panel } = plugin;
  const panel = (
    <>
      <div className="plugin-panel-bar">
        <PanelCloseButton onClose={onClose} />
      </div>
      <Panel ctx={ctx} />
    </>
  );
  if (isPhone && dock) return createPortal(<div className="plugin-panel">{panel}</div>, dock);
  // float like the built-in tool panels: plugins render plain Papers and would
  // otherwise join AppShell.Main's flex column and push the map out of view
  return (
    <div
      className="plugin-panel"
      style={{
        position: 'absolute',
        top: PANEL_TOP,
        right: 48,
        maxWidth: 'calc(100% - 56px)',
        zIndex: PANEL_Z_INDEX,
        maxHeight: `calc(100% - ${PANEL_TOP} - 16px)`,
        overflowY: 'auto',
      }}
    >
      {panel}
    </div>
  );
}
