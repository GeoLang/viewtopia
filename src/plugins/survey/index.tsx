import { Fragment, useEffect, useRef, useState } from 'react';
import {
  Accordion,
  ActionIcon,
  Alert,
  Button,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { IconMapPin, IconPlus, IconRulerMeasure, IconTrash } from '@tabler/icons-react';
import {
  coordinatesFromLonLat,
  coordinatesToLonLat,
  coursesBetweenPoints,
} from '../../overlay/projicio';
import { randomUuid } from '../../lib/randomUuid';
import { type DrawnFeature, useDrawStore } from '../../store/draw';
import type { PluginContext, PluginDefinition } from '../sdk';
import {
  blankCourse,
  type CourseRow,
  type Deed,
  GRID_DISTANCES,
  isBlank,
  missingFromDeed,
  type Parcel,
  parcelOf,
  type PlottedDeed,
  plotDeed,
  rowOfCourse,
  unitText,
} from './deed';
import { DescriptionFields } from './DescriptionFields';
import { IntersectFields } from './IntersectFields';
import { HAS_SERVER } from '../../lib/deployment';
import { ParcelFields } from './ParcelFields';
import { SettingsFields } from './SettingsFields';
import { errorText, useAction } from './useAction';

const UNITS = [
  { value: 'us-survey-foot', label: 'US survey foot', plural: 'US ft' },
  { value: 'foot', label: 'International foot', plural: 'ft' },
  { value: 'metre', label: 'Metre', plural: 'm' },
  { value: 'chain', label: 'Chain (66 US ft)', plural: 'chains' },
  { value: 'rod', label: 'Rod (16.5 US ft)', plural: 'rods' },
  { value: 'vara', label: 'Vara', plural: 'varas' },
];

const COURSE_TYPES: { value: CourseRow['type']; label: string }[] = [
  { value: 'line', label: 'Line' },
  { value: 'tangentCurve', label: 'Tangent curve' },
  { value: 'curve', label: 'Curve' },
];

const CURVE_FIELDS = [
  { field: 'radius', label: 'Radius' },
  { field: 'centralAngle', label: 'Central angle' },
  { field: 'arc', label: 'Arc' },
  { field: 'chord', label: 'Chord' },
  { field: 'tangent', label: 'Tangent' },
  { field: 'degreeOfCurve', label: 'Degree of curve' },
] as const;

function lineFeature(coordinates: [number, number][]): GeoJSON.Feature {
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } };
}

interface CourseFieldsProps {
  course: CourseRow;
  number: number;
  onChange: (change: Partial<CourseRow>) => void;
  onRemove: () => void;
}

function CourseFields({ course, number, onChange, onRemove }: CourseFieldsProps) {
  const isLine = course.type === 'line';
  const unreadBecause = isBlank(course) ? course.clause?.unreadBecause : null;
  return (
    <Fragment>
      <Table.Tr>
        <Table.Td>{number}</Table.Td>
        <Table.Td>
          <Select
            size="xs"
            aria-label={`Course ${number} type`}
            data={COURSE_TYPES}
            value={course.type}
            allowDeselect={false}
            onChange={(value) => onChange({ type: value as CourseRow['type'] })}
          />
        </Table.Td>
        <Table.Td>
          {course.type !== 'tangentCurve' && (
            <TextInput
              size="xs"
              aria-label={`Course ${number} ${isLine ? 'direction' : 'chord direction'}`}
              placeholder={isLine ? 'S 0°16\'00" W' : 'Chord direction'}
              value={course.direction}
              onChange={(event) => onChange({ direction: event.currentTarget.value })}
            />
          )}
        </Table.Td>
        <Table.Td>
          {isLine ? (
            <TextInput
              size="xs"
              aria-label={`Course ${number} distance`}
              placeholder="450.78"
              value={course.distance}
              onChange={(event) => onChange({ distance: event.currentTarget.value })}
            />
          ) : (
            <Select
              size="xs"
              aria-label={`Course ${number} turn`}
              data={[
                { value: 'right', label: 'Right' },
                { value: 'left', label: 'Left' },
              ]}
              value={course.turn}
              allowDeselect={false}
              onChange={(value) => onChange({ turn: value as CourseRow['turn'] })}
            />
          )}
        </Table.Td>
        <Table.Td>
          <ActionIcon
            size="sm"
            variant="subtle"
            color="red"
            aria-label={`Remove course ${number}`}
            onClick={onRemove}
          >
            <IconTrash size={14} />
          </ActionIcon>
        </Table.Td>
      </Table.Tr>
      {!isLine && (
        <Table.Tr>
          <Table.Td />
          <Table.Td colSpan={4}>
            <SimpleGrid cols={3} spacing="xs" verticalSpacing={4}>
              {CURVE_FIELDS.map(({ field, label }) => (
                <TextInput
                  key={field}
                  size="xs"
                  label={label}
                  aria-label={`Course ${number} ${label.toLowerCase()}`}
                  value={course[field]}
                  onChange={(event) => onChange({ [field]: event.currentTarget.value })}
                />
              ))}
            </SimpleGrid>
            {course.degreeOfCurve.trim() !== '' && (
              <Select
                size="xs"
                mt={4}
                label="Degree of curve is measured over"
                data={[
                  { value: 'arc', label: 'A 100 ft arc' },
                  { value: 'chord', label: 'A 100 ft chord' },
                ]}
                value={course.degreeDefinition}
                allowDeselect={false}
                onChange={(value) =>
                  onChange({ degreeDefinition: value as CourseRow['degreeDefinition'] })
                }
              />
            )}
          </Table.Td>
        </Table.Tr>
      )}
      {course.clause && (
        <Table.Tr data-testid={`course-${number}-clause`}>
          <Table.Td />
          <Table.Td colSpan={4}>
            {unreadBecause && (
              <Text size="xs" c="orange" fw={600}>
                Not read: {unreadBecause}
              </Text>
            )}
            <Text
              size="xs"
              c="dimmed"
              lineClamp={unreadBecause ? undefined : 2}
              title={course.clause.text}
            >
              {course.clause.text}
            </Text>
          </Table.Td>
        </Table.Tr>
      )}
    </Fragment>
  );
}

function ClosureReport({ plotted, unit }: { plotted: PlottedDeed; unit: string }) {
  const { misclosure, closureRatio, perimeter, area, courses, startFactors } = plotted.traverse;
  const areaRows =
    'noAreaBecause' in area
      ? [['Area', `No area: ${area.noAreaBecause}`]]
      : [
          ['Area', `${area.acres.toFixed(3)} acres`],
          ['', `${area.squareUnits.toFixed(1)} square ${unit}, ${area.squareMetres.toFixed(1)} m²`],
        ];
  const rows = [
    ['Misclosure', `${misclosure.length.toFixed(3)} ${unit} ${misclosure.direction ?? ''}`],
    [
      'Closure ratio',
      closureRatio === null ? 'No misclosure' : `1:${Math.round(closureRatio).toLocaleString('en-US')}`,
    ],
    ['Perimeter', `${perimeter.toFixed(2)} ${unit}`],
    ...areaRows,
    ...(plotted.deed.ground.distances === 'grid'
      ? []
      : [['Ground to grid', `${courses[0].scale.toFixed(7)} on course 1`]]),
    ...(startFactors
      ? [
          ['Grid scale', startFactors.gridScale.toFixed(7)],
          ['Elevation factor', startFactors.elevation.toFixed(7)],
          ['Convergence', `${startFactors.convergenceDegrees.toFixed(5)}°`],
        ]
      : []),
  ];
  return (
    <Table withRowBorders={false} verticalSpacing={2} data-testid="survey-report">
      <Table.Tbody>
        {rows.map(([label, value]) => (
          <Table.Tr key={label}>
            <Table.Td>
              <Text size="xs" c="dimmed">
                {label}
              </Text>
            </Table.Td>
            <Table.Td>
              <Text size="xs">{value}</Text>
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function SurveyPanel({ ctx }: { ctx: PluginContext }) {
  const { addGeoJsonLayer, removeLayer, onMapClick } = ctx.map;
  const [deed, setDeed] = useState<Deed>(() => ({
    crs: '',
    unit: null,
    varaMetres: '',
    easting: '',
    northing: '',
    azimuthsFrom: 'north',
    packedAngles: false,
    rotation: '',
    ground: GRID_DISTANCES,
    adjustment: 'none',
    courses: [blankCourse()],
  }));
  const [plotted, setPlotted] = useState<PlottedDeed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPickingStart, setIsPickingStart] = useState(false);
  const framedStart = useRef('');
  // members of a live map with the same layer ids overwrite each other's deed
  const [deedLayerId] = useState(() => `survey-deed-${randomUuid()}`);
  const [gapLayerId] = useState(() => `survey-closing-gap-${randomUuid()}`);

  const change = (changes: Partial<Deed>) => setDeed((current) => ({ ...current, ...changes }));
  const changeCourse = (id: string, changes: Partial<CourseRow>) =>
    setDeed((current) => ({
      ...current,
      courses: current.courses.map((course) =>
        course.id === id ? { ...course, ...changes } : course,
      ),
    }));

  const missing = missingFromDeed(deed);

  useEffect(() => {
    let cancelled = false;
    const show = (nextPlotted: PlottedDeed | null, nextError: string | null) => {
      if (cancelled) return;
      setPlotted(nextPlotted);
      setError(nextError);
    };
    if (missingFromDeed(deed)) {
      show(null, null);
    } else {
      plotDeed(deed).then(
        (next) => show(next, null),
        (reason: unknown) => show(null, errorText(reason)),
      );
    }
    return () => {
      cancelled = true;
    };
  }, [deed]);

  useEffect(() => {
    if (!plotted) {
      removeLayer(deedLayerId);
      removeLayer(gapLayerId);
      return;
    }
    const line = plotted.drawnLine;
    const { crs, easting, northing, adjustment } = plotted.deed;
    const start = `${crs} ${easting} ${northing}`;
    addGeoJsonLayer(deedLayerId, lineFeature(line), {
      name: 'Deed',
      color: '#2563eb',
      lineWidth: 3,
      fit: framedStart.current !== start,
    });
    framedStart.current = start;
    if (adjustment === 'none') {
      addGeoJsonLayer(gapLayerId, lineFeature([line[line.length - 1], line[0]]), {
        name: 'Closing gap',
        color: '#e03131',
        lineWidth: 4,
        fit: false,
      });
    } else {
      removeLayer(gapLayerId);
    }
  }, [plotted, addGeoJsonLayer, removeLayer, deedLayerId, gapLayerId]);

  useEffect(
    () => () => {
      removeLayer(deedLayerId);
      removeLayer(gapLayerId);
    },
    [removeLayer, deedLayerId, gapLayerId],
  );

  useEffect(() => {
    if (!isPickingStart) return;
    return onMapClick(({ lng, lat }) => {
      setIsPickingStart(false);
      coordinatesFromLonLat(deed.crs.trim(), new Float64Array([lng, lat])).then(
        ([startEasting, startNorthing]) =>
          setDeed((current) => ({
            ...current,
            easting: startEasting.toFixed(3),
            northing: startNorthing.toFixed(3),
          })),
        (reason: unknown) => setError(errorText(reason)),
      );
    });
  }, [isPickingStart, onMapClick, deed.crs]);

  const parcel = plotted && parcelOf(plotted);
  const addToMap = (added: Parcel) => {
    const { color, lineWidth } = useDrawStore.getState();
    const feature = { id: randomUuid(), type: 'Polygon' as const, color, lineWidth, ...added };
    useDrawStore.setState((state) => ({ features: [...state.features, feature] }));
  };
  const addPointToMap = async (point: [number, number]) => {
    const [longitude, latitude] = await coordinatesToLonLat(
      deed.crs.trim(),
      new Float64Array(point),
    );
    const { color, lineWidth } = useDrawStore.getState();
    const coords: [number, number][] = [[longitude, latitude]];
    const feature = { id: randomUuid(), type: 'Point' as const, color, lineWidth, coords };
    useDrawStore.setState((state) => ({ features: [...state.features, feature] }));
  };

  const drawnPolygon = useDrawStore(({ features }) =>
    features.filter(({ type }) => type === 'Polygon').at(-1),
  );
  const takingPolygon = useAction();
  const takeDrawnPolygon = async (polygon: DrawnFeature) => {
    const crs = deed.crs.trim();
    const ring = [...polygon.coords, polygon.coords[0]];
    const flat = await coordinatesFromLonLat(crs, new Float64Array(ring.flat()));
    const corners = ring.map((_, index): [number, number] => [flat[2 * index], flat[2 * index + 1]]);
    const courses = await coursesBetweenPoints(crs, unitText(deed), corners);
    change({
      easting: corners[0][0].toFixed(3),
      northing: corners[0][1].toFixed(3),
      packedAngles: false,
      rotation: '',
      ground: GRID_DISTANCES,
      courses: courses.map(rowOfCourse),
    });
  };

  const unit = UNITS.find(({ value }) => value === deed.unit);

  return (
    <Paper p="md" withBorder style={{ width: 500 }}>
      <Stack gap="sm">
        <Text fw={600} size="lg">
          Survey
        </Text>

        <Group grow align="flex-start">
          <Select
            size="xs"
            label="Deed unit"
            placeholder="Pick a unit"
            data={UNITS.map(({ value, label }) => ({ value, label }))}
            value={deed.unit}
            onChange={(value) => change({ unit: value })}
          />
          {deed.unit === 'vara' && (
            <TextInput
              size="xs"
              label="Vara in metres"
              placeholder="0.846667 in Texas"
              value={deed.varaMetres}
              onChange={(event) => change({ varaMetres: event.currentTarget.value })}
            />
          )}
          <TextInput
            size="xs"
            label="Projected CRS"
            placeholder="EPSG:26850"
            value={deed.crs}
            onChange={(event) => change({ crs: event.currentTarget.value })}
          />
        </Group>

        <Group grow align="flex-end">
          <TextInput
            size="xs"
            label="Start easting"
            value={deed.easting}
            onChange={(event) => change({ easting: event.currentTarget.value })}
          />
          <TextInput
            size="xs"
            label="Start northing"
            value={deed.northing}
            onChange={(event) => change({ northing: event.currentTarget.value })}
          />
          <Button
            size="xs"
            variant={isPickingStart ? 'filled' : 'light'}
            leftSection={<IconMapPin size={14} />}
            disabled={!deed.crs.trim()}
            onClick={() => setIsPickingStart((picking) => !picking)}
          >
            {isPickingStart ? 'Click the map' : 'Pick on map'}
          </Button>
        </Group>

        <Table.ScrollContainer minWidth={430}>
          <Table verticalSpacing={4} horizontalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={20}>#</Table.Th>
                <Table.Th w={125}>Course</Table.Th>
                <Table.Th>Direction</Table.Th>
                <Table.Th w={95}>Distance</Table.Th>
                <Table.Th w={30} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {deed.courses.map((course, index) => (
                <CourseFields
                  key={course.id}
                  course={course}
                  number={index + 1}
                  onChange={(changes) => changeCourse(course.id, changes)}
                  onRemove={() =>
                    change({ courses: deed.courses.filter(({ id }) => id !== course.id) })
                  }
                />
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>

        <Group grow>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconPlus size={14} />}
            onClick={() => change({ courses: [...deed.courses, blankCourse()] })}
          >
            Add course
          </Button>
          <Button
            size="xs"
            variant="light"
            disabled={!drawnPolygon || !deed.unit || !deed.crs.trim()}
            onClick={() =>
              drawnPolygon && void takingPolygon.run(() => takeDrawnPolygon(drawnPolygon))
            }
          >
            Take drawn polygon
          </Button>
        </Group>
        {takingPolygon.failure}

        <SettingsFields deed={deed} onChange={change} />

        {missing && !error && (
          <Text size="xs" c="dimmed">
            {missing}
          </Text>
        )}
        {error && (
          <Alert color="red" p="xs">
            <Text size="xs">{error}</Text>
          </Alert>
        )}
        {plotted && unit && <ClosureReport plotted={plotted} unit={unit.plural} />}

        <Button
          size="xs"
          disabled={!parcel}
          onClick={() => parcel && addToMap(parcel)}
        >
          Add to map
        </Button>

        <Accordion variant="contained" multiple chevronSize={14}>
          <Accordion.Item value="description">
            <Accordion.Control>
              <Text size="xs">Legal description</Text>
            </Accordion.Control>
            <Accordion.Panel>
              <DescriptionFields
                deed={deed}
                plotted={plotted}
                onRead={(courses) => change({ courses, packedAngles: false })}
              />
            </Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item value="intersect">
            <Accordion.Control>
              <Text size="xs">Intersect</Text>
            </Accordion.Control>
            <Accordion.Panel>
              <Stack gap="xs">
                <IntersectFields
                  deed={deed}
                  onStartHere={([easting, northing]) =>
                    change({ easting: String(easting), northing: String(northing) })
                  }
                  onAddToMap={addPointToMap}
                />
              </Stack>
            </Accordion.Panel>
          </Accordion.Item>
          {HAS_SERVER && (
            <Accordion.Item value="parcels">
              <Accordion.Control>
                <Text size="xs">Saved parcels</Text>
              </Accordion.Control>
              <Accordion.Panel>
                <Stack gap="xs">
                  <ParcelFields
                    plotted={parcel && plotted.deed === deed ? plotted : null}
                    onOpen={setDeed}
                  />
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          )}
        </Accordion>
      </Stack>
    </Paper>
  );
}

const plugin: PluginDefinition = {
  id: 'survey',
  name: 'Survey',
  description: 'Plot a deed from its bearings, distances and curves, and check that it closes',
  version: '1.0.0',
  author: 'TileTopia-HQ',
  icon: <IconRulerMeasure size={14} />,
  Panel: SurveyPanel,
};

export default plugin;
