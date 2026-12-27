/**
 * Construction Plugin — Surveys, cut and fill, milestones.
 */

import { useState } from 'react';
import { Stack, Text } from '@mantine/core';
import { IconCrane } from '@tabler/icons-react';
import { ConstructionPanel } from '../../components/tools/ConstructionPanel';
import type { SurveySelection } from '../../components/tools/ConstructionPanel';
import { geometryCentroid } from '../../lib/wkb';
import type { PluginDefinition, PluginContext } from '../sdk';

const SURVEY_LAYER = 'survey-extent';
const SURVEY_COLOR = '#228be6';

const EXTENT_STYLE = { opacity: 0.4, lineWidth: 2, filled: true, stroked: true };

function surveyFeature(name: string, geometry: GeoJSON.Geometry): GeoJSON.Feature {
  return { type: 'Feature', geometry, properties: { survey: name } };
}

function ConstructionPluginPanel({ ctx }: { ctx: PluginContext }) {
  const [note, setNote] = useState<string | null>(null);

  const flyToGeometry = (geometry: GeoJSON.Geometry) => {
    const centre = geometryCentroid(geometry);
    if (centre) ctx.map.flyTo(centre[0], centre[1], 15);
  };

  const loadSurvey = (survey: SurveySelection) => {
    const geometry = survey.geometry;
    if (!geometry) {
      ctx.map.removeLayer(SURVEY_LAYER);
      setNote(`${survey.name}: no geometry in API`);
      return;
    }
    setNote(null);
    ctx.map.addGeoJsonLayer(SURVEY_LAYER, surveyFeature(survey.name, geometry), {
      color: SURVEY_COLOR,
      datasetIds: survey.datasetIds,
      attribution: survey.attribution,
      ...EXTENT_STYLE,
    });
    flyToGeometry(geometry);
  };

  return (
    <Stack gap={4}>
      <ConstructionPanel onClose={ctx.close} onLoadSurvey={loadSurvey} />
      {note && <Text size="xs" c="dimmed" ta="center">{note}</Text>}
    </Stack>
  );
}

const plugin: PluginDefinition = {
  id: 'construction',
  name: 'Construction',
  description: 'Cut and fill between two drone surveys or a survey and a design, survey records and milestones',
  version: '1.0.0',
  author: 'TileTopia-HQ',
  icon: <IconCrane size={14} />,
  Panel: ConstructionPluginPanel,
  settings: [
    { key: 'surveyBranchId', label: 'Survey Branch ID', type: 'text', description: 'Branch with survey point cloud features' },
    { key: 'volumeUnit', label: 'Volume Unit', type: 'select', defaultValue: 'm3', options: [{ value: 'm3', label: 'Cubic Meters' }, { value: 'yd3', label: 'Cubic Yards' }] },
  ],
};

export default plugin;
