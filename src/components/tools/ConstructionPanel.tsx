import { useState } from 'react';
import {
  Paper,
  Text,
  Stack,
  Group,
  ActionIcon,
  Button,
  Badge,
  ScrollArea,
  Table,
  Progress,
  Divider,
} from '@mantine/core';
import { IconX, IconCrane, IconCamera } from '@tabler/icons-react';
import {
  discoverBranch,
  listSurveys,
  listMilestones,
  CONSTRUCTION_DATASET,
  missingDatasetMessage,
} from '../../lib/verticals';
import { SIGN_IN_HINT } from '../../lib/terrainAnalysis';
import { BRANCH_TRUNCATED_NOTE, fetchBranchGeometry, type BranchDataset } from '../../lib/branchFeatures';
import { useAuthStore } from '../../features/auth/store';
import { EarthworksControls } from '../../features/scene/EarthworksControls';
import { useAppStore } from '../../store/app';

interface Survey extends BranchDataset {
  id: string;
  name: string;
  date: string;
  pointCount: number;
  meanElevation: number | null;
  geometry: GeoJSON.Geometry | null;
}

/** What the map side needs to draw a survey. */
export interface SurveySelection extends BranchDataset {
  id: string;
  name: string;
  geometry: GeoJSON.Geometry | null;
}

interface ProgressMilestone {
  id: string;
  name: string;
  planned: number;
  actual: number;
  status: string;
  date: string;
}

interface ConstructionPanelProps {
  onLoadSurvey: (survey: SurveySelection) => void;
  onClose: () => void;
}

function CutAndFillSection() {
  const signedIn = useAuthStore((state) => state.loggedIn);
  const renderer = useAppStore((state) => state.renderer);
  if (!signedIn) return <Text size="xs" c="dimmed">{SIGN_IN_HINT}</Text>;
  if (renderer !== 'cesium') {
    return (
      <Text size="xs" c="dimmed">
        Cut and fill needs the Cesium globe. Switch to the CesiumJS renderer.
      </Text>
    );
  }
  return (
    <>
      <Text size="xs" c="dimmed">
        Compares two drone surveys, or a survey with a planned surface. Upload both in Assets first, each as a GeoTIFF of
        heights or a LandXML file. Cut is where the new one is lower, fill is where it is higher.
      </Text>
      <EarthworksControls alignedModel={null} />
    </>
  );
}

export function ConstructionPanel({ onLoadSurvey, onClose }: ConstructionPanelProps) {
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [milestones, setMilestones] = useState<ProgressMilestone[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLoadSurveys = async () => {
    setLoading(true);
    setError(null);
    try {
      const branch = await discoverBranch(CONSTRUCTION_DATASET);
      if (!branch) {
        setError(missingDatasetMessage(CONSTRUCTION_DATASET, 'construction'));
        setSurveys([]);
        setMilestones([]);
        return;
      }
      const [surveyRows, milestoneRows, { geometry, isTruncated }] = await Promise.all([
        listSurveys(branch.id),
        listMilestones(branch.id),
        fetchBranchGeometry(branch.id),
      ]);
      if (isTruncated) setError(`${BRANCH_TRUNCATED_NOTE} Surveys among the rest have no shape here.`);
      setSurveys(
        surveyRows.map((s) => ({
          id: s.id,
          name: s.name ?? s.id.slice(0, 8),
          date: s.date ?? '',
          pointCount: s.point_count ?? 0,
          meanElevation: s.mean_elevation,
          geometry: geometry.get(s.id) ?? null,
          datasetIds: branch.datasetIds,
          attribution: branch.attribution,
        })),
      );
      setMilestones(
        milestoneRows.map((m) => {
          const actual = m.completion_pct ?? 0;
          return {
            id: m.id,
            name: m.name ?? m.id.slice(0, 8),
            actual,
            planned: m.planned_pct ?? actual,
            status: m.status ?? '',
            date: m.due_date ?? '',
          };
        }),
      );
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load surveys');
    } finally {
      setLoading(false);
    }
  };

  const overallProgress = milestones.length > 0
    ? milestones.reduce((s, m) => s + m.actual, 0) / milestones.length
    : 0;

  return (
    <Paper p="sm" radius="md" withBorder w={340}>
      <Stack gap="xs">
        <Group justify="space-between">
          <Group gap="xs">
            <IconCrane size={18} />
            <Text fw={600} size="sm">Construction</Text>
          </Group>
          <ActionIcon title="Close construction" aria-label="Close construction" size="sm" variant="subtle" onClick={onClose}><IconX size={14} /></ActionIcon>
        </Group>

        <Divider label="Cut and fill" labelPosition="left" />
        <CutAndFillSection />

        <Divider label="Survey records and milestones" labelPosition="left" />
        <Button size="xs" onClick={handleLoadSurveys} loading={loading} leftSection={<IconCamera size={14} />}>
          Load Surveys
        </Button>

        {error && <Text size="xs" c="dimmed" ta="center">{error}</Text>}
        {loaded && !error && surveys.length === 0 && milestones.length === 0 && (
          <Text size="xs" c="dimmed" ta="center">No surveys or milestones found</Text>
        )}

        {milestones.length > 0 && (
          <>
            <Divider label="Progress" labelPosition="left" />
            <Group justify="space-between">
              <Text size="xs">Overall</Text>
              <Text size="xs" fw={600}>{overallProgress.toFixed(0)}%</Text>
            </Group>
            <Progress value={overallProgress} size="md" color={overallProgress >= 90 ? 'green' : overallProgress >= 50 ? 'blue' : 'orange'} />
            <ScrollArea h={120}>
              {milestones.map((m) => (
                <Group key={m.id} justify="space-between" py={2}>
                  <Text size="xs">{m.name}</Text>
                  <Group gap={4}>
                    <Badge size="xs" variant="light" color={m.actual >= m.planned ? 'green' : 'red'}>
                      {m.actual.toFixed(0)}% / {m.planned.toFixed(0)}%
                    </Badge>
                  </Group>
                </Group>
              ))}
            </ScrollArea>
          </>
        )}

        {surveys.length > 0 && (
          <>
            <Divider label="Surveys" labelPosition="left" />
            <ScrollArea h={150}>
              <Table striped>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Survey</Table.Th>
                    <Table.Th>Points</Table.Th>
                    <Table.Th>Mean Elev</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {surveys.map((s) => (
                    <Table.Tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => onLoadSurvey(s)}>
                      <Table.Td><Text size="xs">{s.name}</Text></Table.Td>
                      <Table.Td><Text size="xs">{s.pointCount.toLocaleString()}</Text></Table.Td>
                      <Table.Td><Text size="xs">{s.meanElevation != null ? `${s.meanElevation.toFixed(1)} m` : '—'}</Text></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea>
          </>
        )}
      </Stack>
    </Paper>
  );
}
