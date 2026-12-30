import { Select } from '@mantine/core';
import { useState } from 'react';
import { listLayers, tileUrl } from '../../lib/geoplumb';
import { useOgcLayerStore } from '../../store/ogcLayers';

export function LiveLayerSelect() {
  const [names, setNames] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const readNames = () => {
    setProblem(null);
    listLayers()
      .then((layers) => setNames(layers.filter(({ kind }) => kind === 'raster').map(({ name }) => name)))
      .catch((failure: Error) => setProblem(failure.message));
  };
  return (
    <Select
      size="xs"
      label="Live layer of this server"
      placeholder="Hillshade, slope or vegetation of any place"
      nothingFoundMessage="No layers"
      data={names}
      value={null}
      error={problem}
      onDropdownOpen={readNames}
      onChange={(name) => name && useOgcLayerStore.getState().addXyzLayer(name, tileUrl(name))}
    />
  );
}
