import { Anchor, Badge, List, Paper, Stack, Text, UnstyledButton } from '@mantine/core';
import {
  inViewerLanguage,
  type LeftOutForWheelchair,
  type TransitAlert,
  type TransitJourney,
  type TransitLeg,
  type TransitRide,
  type TripTime,
} from '../../lib/transit';
import { webLink } from '../../lib/webLink';
import { distanceLabel } from './distanceLabel';

const CLOCK_START = 'YYYY-MM-DDT'.length;
const CLOCK_END = CLOCK_START + 'HH:MM'.length;

const BOARDING_NOTES: Record<number, string> = {
  2: 'phone the agency to be picked up',
  3: 'arrange the pick-up with the driver',
};
const ALIGHTING_NOTES: Record<number, string> = {
  2: 'phone the agency to be dropped off',
  3: 'tell the driver where to stop',
};

const clock = (time: string) => time.slice(CLOCK_START, CLOCK_END);

function clockOn(date: string, time: string): string {
  return time.startsWith(date) ? clock(time) : `${clock(time)} on ${time.slice(0, date.length)}`;
}

const minutes = (seconds: number) => `${Math.round(seconds / 60)} min`;

const count = (number: number, noun: string) => `${number} ${noun}${number === 1 ? '' : 's'}`;

function changesLabel(rides: number): string {
  if (rides === 0) return 'on foot';
  return rides === 1 ? 'no change' : count(rides - 1, 'change');
}

const LEFT_OUT_REASONS: Record<TripTime, string> = {
  departure: 'arriving over an hour later',
  arrival: 'leaving over an hour earlier',
};

function rideNotes(ride: TransitRide): string[] {
  return [
    ride.headsign,
    ride.headway_s === null ? null : `about every ${minutes(ride.headway_s)}`,
    BOARDING_NOTES[ride.from.pickup_type],
    ALIGHTING_NOTES[ride.to.drop_off_type],
  ].filter((note) => note !== null && note !== undefined);
}

function wheelchairNotes(leftOut: LeftOutForWheelchair): string[] {
  const unknown = [
    leftOut.trips_without_information && count(leftOut.trips_without_information, 'trip'),
    leftOut.stops_without_information && count(leftOut.stops_without_information, 'stop'),
    leftOut.entrances_without_information &&
      count(leftOut.entrances_without_information, 'station entrance'),
  ].filter(Boolean);
  const withoutWay = leftOut.accessible_stops_without_step_free_way;
  return [
    unknown.length > 0 && `Left out, accessibility unknown: ${unknown.join(', ')}`,
    withoutWay > 0 && `Accessible stops without a listed step-free way: ${withoutWay}`,
  ].filter((note) => note !== false);
}

export function TransitAlertText({ alert }: { alert: TransitAlert }) {
  const url = inViewerLanguage(alert.url);
  const link = url && webLink(url);
  return (
    <Stack gap={0} role="note">
      <Text size="xs" c="orange">
        {inViewerLanguage(alert.header)}
      </Text>
      <Text size="xs" c="dimmed">
        {inViewerLanguage(alert.description)}
      </Text>
      {link && (
        <Anchor size="xs" href={link} target="_blank" rel="noopener noreferrer">
          More about this alert
        </Anchor>
      )}
    </Stack>
  );
}

function TransitLegItem({ leg }: { leg: TransitLeg }) {
  if (leg.kind === 'walk') {
    return (
      <List.Item>
        Walk {distanceLabel(leg.distance_m)} to {leg.to.name ?? 'the destination'},{' '}
        {clock(leg.departure)} to {clock(leg.arrival)}
      </List.Item>
    );
  }
  const route = [leg.route.short_name, leg.route.long_name].filter(Boolean).join(' ');
  return (
    <List.Item>
      <Text span size="xs" fw={600}>
        {route}
      </Text>{' '}
      from {leg.from.name} to {leg.to.name}, {clock(leg.departure)} to {clock(leg.arrival)},{' '}
      {count(leg.stops_between.length + 1, 'stop')}{' '}
      {leg.live && (
        <Badge size="xs" color="teal" variant="light">
          Live
        </Badge>
      )}
      <Text size="xs" c="dimmed">
        {rideNotes(leg).join(', ')}
      </Text>
      {leg.alerts.map((alert, index) => (
        <TransitAlertText key={index} alert={alert} />
      ))}
    </List.Item>
  );
}

export function TransitJourneys({
  journeys,
  leftOut,
  leftOutForWheelchair,
  chosen,
  timeIs,
  requestedDate,
  onChoose,
}: {
  journeys: TransitJourney[];
  leftOut: number;
  leftOutForWheelchair: LeftOutForWheelchair | undefined;
  chosen: TransitJourney;
  timeIs: TripTime;
  requestedDate: string;
  onChoose: (journey: TransitJourney) => void;
}) {
  const agencies = new Set(
    journeys.flatMap((journey) =>
      journey.legs.flatMap((leg) => (leg.kind === 'ride' ? [leg.route.agency] : [])),
    ),
  );
  return (
    <Stack gap={6}>
      {journeys.map((journey) => (
        <Paper key={`${journey.departure} ${journey.rides}`} withBorder p={6}>
          <UnstyledButton
            w="100%"
            fz="xs"
            fw={journey === chosen ? 600 : 400}
            aria-pressed={journey === chosen}
            onClick={() => onChoose(journey)}
          >
            {clockOn(requestedDate, journey.departure)} to {clockOn(requestedDate, journey.arrival)},{' '}
            {minutes(journey.duration_s)}, {changesLabel(journey.rides)}
          </UnstyledButton>
          {journey === chosen && (
            <List type="ordered" size="xs" spacing={2} mt={4} aria-label="Trip legs">
              {journey.legs.map((leg) => (
                <TransitLegItem key={leg.departure} leg={leg} />
              ))}
            </List>
          )}
        </Paper>
      ))}
      {leftOut > 0 && (
        <Text size="xs" c="dimmed">
          {count(leftOut, 'trip')} left out, {LEFT_OUT_REASONS[timeIs]}
        </Text>
      )}
      {leftOutForWheelchair &&
        wheelchairNotes(leftOutForWheelchair).map((note) => (
          <Text key={note} size="xs" c="dimmed">
            {note}
          </Text>
        ))}
      {agencies.size > 0 && (
        <Text size="xs" c="dimmed">
          Timetable: {[...agencies].join(', ')}
        </Text>
      )}
    </Stack>
  );
}
