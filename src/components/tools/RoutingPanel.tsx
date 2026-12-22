import { useEffect, useMemo, useState } from 'react';
import {
  Text,
  Stack,
  Group,
  TextInput,
  Button,
  Badge,
  List,
  ScrollArea,
  SegmentedControl,
  Alert,
} from '@mantine/core';
import { IconRoute, IconMapPin, IconMovie } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { PanelCard, PanelHeader } from '../PanelCard';
import { PanelSkeleton } from '../PanelStates';
import { geocode } from '../../services/geocode';
import { route, type RouteResult } from '../../services/route';
import {
  localTimeIn,
  planTransit,
  transitService,
  withoutLateArrivals,
  type TransitJourney,
  type TransitService,
} from '../../lib/transit';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { useAppStore } from '../../store/app';
import { useFlythroughStore } from '../../store/flythrough';
import { TransitJourneys } from './TransitJourneys';
import { distanceLabel } from './distanceLabel';

const ROUTE_LAYER = 'routing-route';

const routingFailed = (message: string) =>
  notifications.show({ title: 'Routing failed', message, color: 'red' });

const ROUTE_COLOR = '#7950f2';
const WALK_COLOR = '#868e96';

type Mode = 'drive' | 'transit';

interface TransitPlan {
  journeys: TransitJourney[];
  leftOut: number;
  requestedDate: string;
}

function lineLayer(name: string, features: GeoJSON.Feature[]): AgentLayer {
  return {
    id: ROUTE_LAYER,
    name,
    color: ROUTE_COLOR,
    geojson: { type: 'FeatureCollection', features },
    style: { filled: false, stroked: true, lineWidth: 4 },
  };
}

function lineFeature(
  coordinates: GeoJSON.Position[],
  properties: GeoJSON.GeoJsonProperties,
): GeoJSON.Feature {
  return { type: 'Feature', geometry: { type: 'LineString', coordinates }, properties };
}

function driveLayer(result: RouteResult): AgentLayer {
  return lineLayer('Route', [
    lineFeature(result.geometry, { distance_m: result.distance, duration_s: result.duration }),
  ]);
}

function journeyLayer(journey: TransitJourney): AgentLayer {
  return lineLayer(
    'Transit trip',
    journey.legs.map((leg) => {
      const times = { departure: leg.departure, arrival: leg.arrival };
      if (leg.kind === 'walk') {
        return lineFeature(leg.geometry, { leg: 'walk', ...times, stroke: WALK_COLOR });
      }
      const { short_name, long_name, color } = leg.route;
      return lineFeature(leg.geometry, {
        leg: short_name ?? long_name,
        ...times,
        stroke: color ? `#${color}` : ROUTE_COLOR,
      });
    }),
  );
}

export function RoutingPanel({ onClose }: { onClose: () => void }) {
  const setActivePanel = useAppStore((s) => s.setActivePanel);
  const setRouteGeometry = useFlythroughStore((s) => s.setRouteGeometry);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RouteResult | null>(null);
  const [mode, setMode] = useState<Mode>('drive');
  const [transit, setTransit] = useState<TransitService | null>(null);
  const [departure, setDeparture] = useState('');
  const [plan, setPlan] = useState<TransitPlan | null>(null);
  const [journey, setJourney] = useState<TransitJourney | null>(null);

  const timeZone = transit?.timeZone;
  const transitProblem = mode === 'transit' ? transit?.problem : null;

  useEffect(() => {
    void transitService().then(setTransit);
  }, []);

  useEffect(() => {
    if (timeZone) setDeparture(localTimeIn(timeZone));
  }, [timeZone]);

  const layer = useMemo(() => {
    if (mode === 'transit') return journey && journeyLayer(journey);
    return result && driveLayer(result);
  }, [mode, journey, result]);

  useEffect(() => {
    if (!layer) return;
    const { addLayer, removeLayer } = useAgentLayerStore.getState();
    addLayer(layer);
    return () => removeLayer(ROUTE_LAYER);
  }, [layer]);

  const chooseMode = async (chosen: Mode) => {
    setMode(chosen);
    if (chosen === 'transit' && transit?.problem) {
      setTransit((await transitService()) ?? transit);
    }
  };

  const canSearch =
    Boolean(origin.trim() && destination.trim()) &&
    (mode === 'drive' || Boolean(timeZone && departure));

  const handleRoute = async () => {
    if (!canSearch) return;
    setLoading(true);
    setResult(null);
    setPlan(null);
    setJourney(null);

    try {
      const [[orig], [dest]] = await Promise.all([
        geocode(origin, 1),
        geocode(destination, 1),
      ]);
      if (!orig || !dest) {
        routingFailed('Could not geocode one or both locations');
        return;
      }

      if (mode === 'transit') {
        const found = await planTransit(orig, dest, departure);
        const journeys = withoutLateArrivals(found);
        setPlan({
          journeys,
          leftOut: found.length - journeys.length,
          requestedDate: departure.split('T')[0],
        });
        setJourney(journeys[0]);
        return;
      }

      const r = await route(orig, dest);
      if (r) {
        setResult(r);
      } else {
        routingFailed('No route found');
      }
    } catch (err) {
      routingFailed(err instanceof Error ? err.message : 'Routing request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PanelCard width={300}>
      <PanelHeader
        icon={<IconRoute size={16} />}
        title="Routing"
        onClose={onClose}
      />

      <Stack gap="xs">
        {transit && (
          <SegmentedControl
            size="xs"
            fullWidth
            aria-label="Travel mode"
            value={mode}
            onChange={(value) => void chooseMode(value as Mode)}
            data={[
              { value: 'drive', label: 'Drive' },
              { value: 'transit', label: 'Transit' },
            ]}
          />
        )}
        {transitProblem && (
          <Alert color="red" title="Transit is unavailable" p="xs">
            <Text size="xs">{transitProblem}</Text>
          </Alert>
        )}
        <TextInput
          size="xs"
          placeholder="Origin (address or place)"
          value={origin}
          onChange={(e) => setOrigin(e.currentTarget.value)}
          leftSection={<IconMapPin size={12} />}
        />
        <TextInput
          size="xs"
          placeholder="Destination"
          value={destination}
          onChange={(e) => setDestination(e.currentTarget.value)}
          leftSection={<IconMapPin size={12} />}
          onKeyDown={(e) => e.key === 'Enter' && handleRoute()}
        />
        {mode === 'transit' && timeZone && (
          <TextInput
            size="xs"
            type="datetime-local"
            label={`Leave at (${timeZone})`}
            value={departure}
            onChange={(e) => setDeparture(e.currentTarget.value)}
          />
        )}
        <Button
          size="xs"
          color="violet"
          onClick={handleRoute}
          loading={loading}
          disabled={!canSearch}
        >
          Find Route
        </Button>

        {loading && <PanelSkeleton rows={2} />}

        {mode === 'transit' && plan && journey && (
          <ScrollArea.Autosize mah={320}>
            <TransitJourneys {...plan} chosen={journey} onChoose={setJourney} />
          </ScrollArea.Autosize>
        )}

        {mode === 'drive' && result && (
          <Stack gap={4}>
            <Group gap="xs">
              <Badge size="xs" color="violet">
                {(result.distance / 1000).toFixed(1)} km
              </Badge>
              <Badge size="xs" color="gray">
                {Math.round(result.duration / 60)} min
              </Badge>
              <Badge size="xs" color={result.source === 'itinera' ? 'teal' : 'gray'} variant="light">
                {result.source}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed">
              {result.geometry.length} waypoints
            </Text>
            <Button
              size="xs"
              variant="light"
              color="violet"
              leftSection={<IconMovie size={14} />}
              onClick={() => {
                setRouteGeometry(result.geometry);
                setActivePanel('flythrough');
              }}
            >
              Fly This Route
            </Button>
            {result.steps.length > 0 && (
              <ScrollArea.Autosize mah={240}>
                <List type="ordered" size="xs" spacing={2} aria-label="Directions">
                  {result.steps.map((step, index) => (
                    <List.Item key={index}>
                      {step.instruction}{' '}
                      {step.distance > 0 && (
                        <Text span size="xs" c="dimmed">
                          {distanceLabel(step.distance)}
                        </Text>
                      )}
                    </List.Item>
                  ))}
                </List>
              </ScrollArea.Autosize>
            )}
          </Stack>
        )}
      </Stack>
    </PanelCard>
  );
}
