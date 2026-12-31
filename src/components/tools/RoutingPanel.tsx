import { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  Text,
  Stack,
  Group,
  TextInput,
  Button,
  Badge,
  List,
  ScrollArea,
  SegmentedControl,
  Switch,
  Alert,
} from '@mantine/core';
import { IconRoute, IconMapPin, IconMovie } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { PanelCard, PanelHeader } from '../PanelCard';
import { PanelSkeleton } from '../PanelStates';
import { MAXIMUM_PLACE_CHOICES, PlaceChoices } from '../PlaceChoices';
import { HAS_SERVER } from '../../lib/deployment';
import { geocode, type GeoHit } from '../../services/geocode';
import { route, type RouteResult } from '../../services/route';
import {
  planTransit,
  tripsWorthShowing,
  withNextHour,
  type TransitJourney,
  type TripPlan,
  type TripTime,
} from '../../lib/transit';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { useAppStore } from '../../store/app';
import { randomUuid } from '../../lib/randomUuid';
import { useSpaceTimeStore } from '../../features/spacetime/store';
import { useFlythroughStore } from '../../store/flythrough';
import { TransitAlertText, TransitJourneys } from './TransitJourneys';
import { useTransitTime } from './useTransitTime';
import { distanceLabel } from './distanceLabel';

const routingFailed = (message: string) =>
  notifications.show({ title: 'Routing failed', message, color: 'red' });

const ROUTE_COLOR = '#7950f2';
const WALK_COLOR = '#868e96';
const STEP_ZOOM = 16;

type Mode = 'drive' | 'transit';

const TIME_LABELS: Record<TripTime, string> = { departure: 'Leave at', arrival: 'Arrive by' };

function lineLayer(name: string, features: GeoJSON.Feature[]): Omit<AgentLayer, 'id'> {
  return {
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

function driveLayer(result: RouteResult): Omit<AgentLayer, 'id'> {
  return lineLayer('Route', [
    lineFeature(result.geometry, { distance_m: result.distance, duration_s: result.duration }),
  ]);
}

function journeyLayer(journey: TransitJourney): Omit<AgentLayer, 'id'> {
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

interface PlaceField {
  text: string;
  place: GeoHit | null;
  choices: GeoHit[];
}

const typed = (text: string): PlaceField => ({ text, place: null, choices: [] });

const chosen = (place: GeoHit): PlaceField => ({ text: place.label, place, choices: [] });

async function lookUp(field: PlaceField): Promise<PlaceField> {
  if (field.place) return field;
  const hits = await geocode(field.text, MAXIMUM_PLACE_CHOICES);
  if (hits[0]?.matchType === 'exact') return { ...field, place: hits[0], choices: [] };
  return { ...field, choices: hits };
}

export function RoutingPanel({ onClose }: { onClose: () => void }) {
  const setActivePanel = useAppStore((s) => s.setActivePanel);
  const setRouteGeometry = useFlythroughStore((s) => s.setRouteGeometry);
  const flyTo = useSpaceTimeStore((s) => s.flyTo);
  const [origin, setOrigin] = useState(typed(''));
  const [destination, setDestination] = useState(typed(''));
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RouteResult | null>(null);
  const [mode, setMode] = useState<Mode>('drive');
  const { transit, time, setTime, retryAfterProblem } = useTransitTime();
  const [timeIs, setTimeIs] = useState<TripTime>('departure');
  const [wheelchair, setWheelchair] = useState(false);
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [picked, setPicked] = useState<TransitJourney | null>(null);
  const [loadingLater, setLoadingLater] = useState(false);

  const timeZone = transit?.timeZone;
  const journeys = useMemo(() => (plan ? tripsWorthShowing(plan) : []), [plan]);
  const journey = journeys.find((shown) => shown === picked) ?? journeys[0];
  const transitProblem = mode === 'transit' ? transit?.problem : null;

  // members of a live map with the same layer id overwrite each other's route
  const [layerId] = useState(() => `routing-route-${randomUuid()}`);
  const layer = useMemo(() => {
    if (mode === 'transit') return journey ? journeyLayer(journey) : null;
    return result && driveLayer(result);
  }, [mode, journey, result]);

  useEffect(() => {
    if (!layer) return;
    const { addLayer, removeLayer } = useAgentLayerStore.getState();
    addLayer({ ...layer, id: layerId });
    return () => removeLayer(layerId);
  }, [layer, layerId]);

  const chooseMode = async (chosen: Mode) => {
    setMode(chosen);
    if (chosen === 'transit') await retryAfterProblem();
  };

  const canSearch =
    Boolean(origin.text.trim() && destination.text.trim()) &&
    (mode === 'drive' || Boolean(timeZone && time));

  const handleRoute = async () => {
    if (!canSearch) return;
    setLoading(true);
    setResult(null);
    setPlan(null);
    setPicked(null);

    try {
      const fields = await Promise.all([lookUp(origin), lookUp(destination)]);
      setOrigin(fields[0]);
      setDestination(fields[1]);
      if (fields.some(({ place, choices }) => !place && choices.length === 0)) {
        routingFailed('Could not geocode one or both locations');
        return;
      }
      const [orig, dest] = fields.map(({ place }) => place);
      if (!orig || !dest) return;

      if (mode === 'transit') {
        const planned = await planTransit({ from: orig, to: dest, timeIs, time, wheelchair });
        setPlan(planned);
        if (planned.reasonForNoTrip) routingFailed(planned.reasonForNoTrip);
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

  const addLaterDepartures = async () => {
    if (!plan) return;
    setLoadingLater(true);
    try {
      const extended = await withNextHour(plan);
      setPlan((current) => (current === plan ? extended : current));
    } catch (err) {
      routingFailed(err instanceof Error ? err.message : 'Routing request failed');
    } finally {
      setLoadingLater(false);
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
          placeholder={HAS_SERVER ? 'Origin (address or place)' : 'Origin, like 48.85, 2.35'}
          value={origin.text}
          readOnly={loading}
          onChange={(e) => setOrigin(typed(e.currentTarget.value))}
          leftSection={<IconMapPin size={12} />}
        />
        {origin.choices.length > 0 && (
          <PlaceChoices places={origin.choices} onChoose={(place) => setOrigin(chosen(place))} />
        )}
        <TextInput
          size="xs"
          placeholder={HAS_SERVER ? 'Destination' : 'Destination, like 48.86, 2.29'}
          value={destination.text}
          readOnly={loading}
          onChange={(e) => setDestination(typed(e.currentTarget.value))}
          leftSection={<IconMapPin size={12} />}
          onKeyDown={(e) => e.key === 'Enter' && handleRoute()}
        />
        {destination.choices.length > 0 && (
          <PlaceChoices
            places={destination.choices}
            onChoose={(place) => setDestination(chosen(place))}
          />
        )}
        {mode === 'transit' && timeZone && (
          <>
            <SegmentedControl
              size="xs"
              fullWidth
              aria-label="Time is for"
              value={timeIs}
              onChange={(value) => setTimeIs(value as TripTime)}
              data={Object.entries(TIME_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <TextInput
              size="xs"
              type="datetime-local"
              label={`${TIME_LABELS[timeIs]} (${timeZone})`}
              value={time}
              onChange={(e) => setTime(e.currentTarget.value)}
            />
            <Switch
              size="xs"
              label="Wheelchair"
              checked={wheelchair}
              onChange={(e) => setWheelchair(e.currentTarget.checked)}
            />
            {wheelchair && (
              <Text size="xs" c="dimmed">
                Uses trips and stops marked accessible, and walks without steps. Slope, kerbs,
                surface and width are not checked.
              </Text>
            )}
          </>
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

        {mode === 'transit' && plan && (
          <>
            <ScrollArea.Autosize mah={320}>
              <Stack gap={6}>
                {plan.agencyAlerts.map((alert, index) => (
                  <TransitAlertText key={index} alert={alert} />
                ))}
                {journey && (
                  <TransitJourneys
                    journeys={journeys}
                    leftOut={plan.found.length - journeys.length}
                    leftOutForWheelchair={plan.leftOutForWheelchair}
                    chosen={journey}
                    timeIs={plan.request.timeIs}
                    requestedDate={plan.request.time.split('T')[0]}
                    onChoose={setPicked}
                  />
                )}
              </Stack>
            </ScrollArea.Autosize>
            {journey && plan.request.timeIs === 'departure' && (
              <Button
                size="xs"
                variant="light"
                color="violet"
                loading={loadingLater}
                onClick={addLaterDepartures}
              >
                Later departures, from {plan.departuresUntil.split('T')[1]}
              </Button>
            )}
          </>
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
                  {result.steps.map(({ instruction, distance, location }, index) => (
                    <List.Item key={index}>
                      {location ? (
                        <Anchor
                          component="button"
                          type="button"
                          size="xs"
                          ta="left"
                          onClick={() => flyTo(...location, STEP_ZOOM)}
                        >
                          {instruction}
                        </Anchor>
                      ) : (
                        instruction
                      )}{' '}
                      {distance > 0 && (
                        <Text span size="xs" c="dimmed">
                          {distanceLabel(distance)}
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
