import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useAuthStore } from '../../src/features/auth/store';
import { useElementStore } from '../../src/features/elements/store';
import { ModelSchedule } from '../../src/features/schedule/ModelSchedule';
import { buildStateOf, dayOf, taskDays, type ScheduleTask } from '../../src/features/schedule/schedule';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { FakeElementServer } from './stubs/fakeElementServer';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = vi.fn();

const SCHEDULE_PATH = '/v1/assets/a1b2/schedule';

const task = (code: string, start: string, finish: string, actual: Partial<ScheduleTask> = {}): ScheduleTask => ({
  id: code,
  code,
  name: `Task ${code}`,
  outline: [],
  plannedStart: `${start}T08:00:00`,
  plannedFinish: `${finish}T17:00:00`,
  actualStart: null,
  actualFinish: null,
  ...actual,
});

const stateOn = (date: string, ...tasks: ScheduleTask[]) => buildStateOf(tasks.map(taskDays), dayOf(date));

describe('the build state of an element', () => {
  const walls = task('W', '2027-03-01', '2027-03-05');

  it('is being built from the first to the last planned day', () => {
    expect(stateOn('2027-02-28', walls)).toBe('notStarted');
    expect(stateOn('2027-03-01', walls)).toBe('building');
    expect(stateOn('2027-03-05', walls)).toBe('building');
    expect(stateOn('2027-03-06', walls)).toBe('finished');
  });

  it('follows the actual dates, and is late after the planned finish', () => {
    const late = task('W', '2027-03-01', '2027-03-05', { actualStart: '2027-03-03T08:00:00' });
    expect(stateOn('2027-03-02', late)).toBe('notStarted');
    expect(stateOn('2027-03-05', late)).toBe('building');
    expect(stateOn('2027-03-07', late)).toBe('late');
    expect(stateOn('2027-03-08', late)).toBe('finished');

    const early = task('W', '2027-03-01', '2027-03-05', {
      actualStart: '2027-03-01T08:00:00',
      actualFinish: '2027-03-02T17:00:00',
    });
    expect(stateOn('2027-03-03', early)).toBe('finished');
  });

  it('lasts from the first of several tasks to the last', () => {
    const paint = task('P', '2027-03-10', '2027-03-11');
    expect(stateOn('2027-03-01', walls, paint)).toBe('building');
    expect(stateOn('2027-03-08', walls, paint)).toBe('building');
    expect(stateOn('2027-03-12', walls, paint)).toBe('finished');
  });
});

const TASKS = [task('W', '2027-03-01', '2027-03-05'), task('R', '2027-03-08', '2027-03-09')];
const LINKED = {
  elementsByTask: { W: ['wall'], R: ['roof'] },
  tasksWithoutElements: [],
  elementsWithoutTask: ['door'],
  missingTaskIds: ['GONE'],
};
const LINKS = { taskCodeProperty: null, filters: [{ taskId: 'W', filter: { '@classFullName': { $in: ['IfcWall'] } } }] };

const send = vi.fn();
const onError = vi.fn();
let server: FakeElementServer;
let schedule: object | null;

async function renderSchedule(canEdit: boolean) {
  render(
    <MantineProvider env="test">
      <ModelSchedule assetId="a1b2" canShowInScene canEdit={canEdit} onError={onError} clearError={() => {}} />
    </MantineProvider>,
  );
  await act(async () => {});
}

const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });

const shown = () => {
  const { notBuilt, colorById } = useElementStore.getState();
  return { notBuilt: [...notBuilt], colored: [...(colorById?.keys() ?? [])] };
};

beforeEach(() => {
  schedule = { fileName: 'house.xer', tasks: TASKS };
  server = new FakeElementServer();
  server.answer = ({ path, url }) => {
    if (path === SCHEDULE_PATH) return { body: { schedule, links: LINKS } };
    if (path === `${SCHEDULE_PATH}/elements`) return { body: LINKED };
    if (path === '/v1/assets/a1b2/elements/properties') return { body: { items: [{ name: 'Pset.Code' }], total: 1 } };
    const value = url.searchParams.get('groupBy') === '@storey' ? 'Level 2' : 'IfcDoor';
    return { body: { total: 1, aggregations: [], groups: [{ value, total: 1, aggregations: [] }] } };
  };
  server.install();
  send.mockReset();
  send.mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', send);
  onError.mockReset();
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
  useElementStore.setState(useElementStore.getInitialState(), true);
  useElementStore.getState().openModel({
    id: 'house',
    name: 'house.ifc',
    url: '/tiles/v1/assets/a1b2/tileset.json',
    visible: true,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  server.restore();
});

describe('ModelSchedule', () => {
  it('plays the build from before the first task to after the last', async () => {
    await renderSchedule(false);
    expect(shown()).toEqual({ notBuilt: [], colored: [] });
    expect(screen.queryByRole('button', { name: 'Replace schedule' })).toBeNull();

    vi.useFakeTimers();
    await press('Play');
    expect(screen.getByTestId('schedule-date')).toHaveTextContent('28 Feb 2027');
    expect(shown()).toEqual({ notBuilt: ['wall', 'roof'], colored: [] });

    await act(async () => vi.advanceTimersByTime(250));
    expect(shown()).toEqual({ notBuilt: ['roof'], colored: ['wall'] });
    expect(screen.getByTestId('schedule-counts')).toHaveTextContent('Being built: 1');
    expect(screen.getByTestId('schedule-counts')).toHaveTextContent('always shown: 1');

    await act(async () => vi.advanceTimersByTime(60_000));
    expect(shown()).toEqual({ notBuilt: [], colored: [] });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });

  it('shows the whole model again when the tab closes', async () => {
    await renderSchedule(false);
    vi.useFakeTimers();
    await press('Play');
    expect(shown().notBuilt).not.toEqual([]);
    cleanup();
    expect(useElementStore.getState().notBuilt.size).toBe(0);
    expect(useElementStore.getState().colorById).toBeNull();
  });

  it('uploads a file under its name', async () => {
    schedule = null;
    await renderSchedule(true);
    const file = new File(['ERMHDR'], 'new house.xer');
    await act(async () => {
      fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
    });
    expect(send).toHaveBeenCalledWith(
      `${SCHEDULE_PATH}?fileName=new+house.xer`,
      expect.objectContaining({ method: 'PUT', body: file }),
    );
  });

  it('saves the code property and keeps the filters', async () => {
    await renderSchedule(true);
    expect(screen.getByTestId('schedule-missing-tasks')).toHaveTextContent('GONE');
    await press('Link elements');
    expect(screen.getByTestId('schedule-filter')).toHaveTextContent('W Task W: IfcWall');

    fireEvent.click(screen.getByRole('combobox', { name: 'Property with the task code' }));
    // the element picker below lists the same property
    const [codeOption] = await screen.findAllByText('Pset.Code');
    fireEvent.click(codeOption);
    await press('Save');
    const [path, request] = send.mock.calls[0];
    expect(path).toBe(`${SCHEDULE_PATH}/links`);
    expect(JSON.parse(request.body)).toEqual({ ...LINKS, taskCodeProperty: 'Pset.Code' });
  });

  it('links the elements of one class on one storey to a task', async () => {
    await renderSchedule(true);
    await press('Link elements');
    for (const [field, option] of [
      ['Task', 'R Task R'],
      ['Values', 'IfcDoor'],
      ['On storey', 'Level 2'],
    ]) {
      fireEvent.click(screen.getByRole('combobox', { name: field }));
      fireEvent.click(await screen.findByText(option));
    }
    await press('Add link');
    expect(screen.getAllByTestId('schedule-filter')[1]).toHaveTextContent('R Task R: IfcDoor on Level 2');
    await press('Save');
    expect(JSON.parse(send.mock.calls[0][1].body).filters).toEqual([
      ...LINKS.filters,
      { taskId: 'R', filter: { '@classFullName': { $in: ['IfcDoor'] }, '@storey': { $in: ['Level 2'] } } },
    ]);
  });
});
