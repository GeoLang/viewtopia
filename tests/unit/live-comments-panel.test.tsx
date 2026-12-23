import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { useAuthStore } from '../../src/features/auth/store';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { setSharedCamera } from '../../src/hooks/sharedCamera';
import { LiveComments } from '../../src/live/LiveComments';
import { LiveCommentsPanel } from '../../src/live/LiveCommentsPanel';
import { useLiveStore } from '../../src/live/liveStore';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';
import {
  OWN_ACTOR,
  comment,
  draw,
  jsonResponse,
  joinWith,
  stubFetchWithUserNames,
  stubMantineBrowserGlobals,
} from './stubs/liveTestHelpers';

let server: FakeAgoraServer;

describe('live comments panel', () => {
  beforeEach(() => {
    stubMantineBrowserGlobals();
    server = new FakeAgoraServer();
    server.install();
    useAuthStore.setState({ user: null, token: 'jwt-token' });
    setSharedCamera({ longitude: 0, latitude: 20, zoom: 2 });
    useSpaceTimeStore.setState({ flyToTarget: null });
  });

  afterEach(() => {
    cleanup();
    useLiveStore.getState().disconnect();
    useAuthStore.setState({ user: null, token: null });
    server.restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders each thread with its replies under it', () => {
    joinWith(server, [
      comment(),
      comment({ id: 'reply-1', parentId: 'root-1', authorName: 'Grace Hopper', text: 'yes it is' }),
      comment({ id: 'root-2', createdAt: 50, text: 'move this label' }),
    ]);
    draw(<LiveCommentsPanel onClose={() => {}} />);

    expect(screen.getAllByTestId('comment-thread')).toHaveLength(2);
    expect(screen.getByTestId('comment-count')).toHaveTextContent('2');
    expect(screen.getByText('is this the right coastline')).toBeInTheDocument();
    expect(screen.getByText('yes it is')).toBeInTheDocument();
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
  });

  const authorStoredAsId = [
    comment({ actor: 'user-7', authorName: 'user-7' }),
    comment({ id: 'reply-1', parentId: 'root-1', actor: 'user-8', authorName: 'user-8' }),
    comment({ id: 'root-2', createdAt: 50, actor: 'user-9', authorName: 'Name At Write Time' }),
  ];
  const documentWithMembers = async () =>
    jsonResponse({ id: 'doc-1', name: 'coastline', members: [{ userId: 'user-7', role: 'edit' }] });

  it('names the authors stored as a user id with one request for all threads', async () => {
    const nameRequests = stubFetchWithUserNames({ 'user-7': 'Grace Hopper' }, documentWithMembers);
    joinWith(server, authorStoredAsId, 'view');
    draw(<LiveCommentsPanel onClose={() => {}} />);

    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.queryByText('user-7')).not.toBeInTheDocument();
    expect(screen.getByText('user-8')).toBeInTheDocument();
    expect(screen.getByText('Name At Write Time')).toBeInTheDocument();
    expect(nameRequests).toEqual(['/tiles/v1/users/names?ids=user-7,user-8']);
  });

  it('asks for no names without a platform session', () => {
    const nameRequests = stubFetchWithUserNames({ 'user-7': 'Grace Hopper' }, documentWithMembers);
    joinWith(server, authorStoredAsId, 'view');
    useAuthStore.setState({ token: null });
    draw(<LiveCommentsPanel onClose={() => {}} />);

    expect(screen.getByText('user-7')).toBeInTheDocument();
    expect(nameRequests).toEqual([]);
  });

  it('offers a member who is offline by name in a mention', async () => {
    stubFetchWithUserNames({ 'user-7': 'Grace Hopper' }, documentWithMembers);
    joinWith(server, []);
    draw(<LiveCommentsPanel onClose={() => {}} />);

    fireEvent.change(screen.getByLabelText('Leave a comment'), { target: { value: '@' } });
    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.getByTestId('mention-option-user-7')).toHaveTextContent('user-7');
  });

  it('hides a resolved thread until the filter is switched on', () => {
    joinWith(server, [comment(), comment({ id: 'root-2', createdAt: 50, resolved: true })]);
    draw(<LiveCommentsPanel onClose={() => {}} />);

    expect(screen.getAllByTestId('comment-thread')).toHaveLength(1);
    fireEvent.click(screen.getByLabelText('Show 1 resolved'));
    expect(screen.getAllByTestId('comment-thread')).toHaveLength(2);
  });

  it('says so when there is nothing to read', () => {
    joinWith(server, []);
    draw(<LiveCommentsPanel onClose={() => {}} />);
    expect(screen.getByText('No comments yet.')).toBeInTheDocument();
  });

  it('posts what the compose box holds and clears it', () => {
    const connection = joinWith(server, []);
    draw(<LiveCommentsPanel onClose={() => {}} />);

    const box = screen.getByLabelText('Leave a comment');
    fireEvent.change(box, { target: { value: 'check this coastline' } });
    fireEvent.click(screen.getByTestId('comment-submit'));

    const [sent] = connection.operationsSent;
    expect(sent.key).toMatch(/^comments\//);
    expect(sent.value).toMatchObject({
      actor: OWN_ACTOR,
      authorName: 'Ada Lovelace',
      text: 'check this coastline',
      resolved: false,
    });
    expect(box).toHaveValue('');
    expect(screen.getByText('check this coastline')).toBeInTheDocument();
  });

  it('attaches the map view when the compose button asks for it', () => {
    const connection = joinWith(server, []);
    setSharedCamera({ longitude: 12.5, latitude: -3.25, zoom: 8 });
    draw(<LiveCommentsPanel onClose={() => {}} />);

    fireEvent.click(screen.getByTestId('comment-anchor-toggle'));
    fireEvent.change(screen.getByLabelText('Leave a comment'), { target: { value: 'look here' } });
    fireEvent.click(screen.getByTestId('comment-submit'));

    expect(connection.operationsSent[0].value).toMatchObject({
      anchor: { lng: 12.5, lat: -3.25, zoom: 8 },
    });
    expect(screen.getByTestId('comment-anchor-toggle')).toHaveTextContent('Attach view');
  });

  it('flies the map to an anchored comment', () => {
    joinWith(server, [comment({ anchor: { lng: 4, lat: 5, zoom: 9 } })]);
    draw(<LiveCommentsPanel onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Fly to this spot'));
    expect(useSpaceTimeStore.getState().flyToTarget).toEqual({ lng: 4, lat: 5, zoom: 9 });
  });

  it('offers no fly to on a comment with no anchor', () => {
    joinWith(server, [comment()]);
    draw(<LiveCommentsPanel onClose={() => {}} />);
    expect(screen.queryByLabelText('Fly to this spot')).not.toBeInTheDocument();
  });

  it('replies into the thread it was opened from', () => {
    const connection = joinWith(server, [comment()]);
    draw(<LiveCommentsPanel onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    fireEvent.change(screen.getByLabelText('Reply to Ada Lovelace'), {
      target: { value: 'checked, it is' },
    });
    fireEvent.click(screen.getByTestId('comment-reply-submit'));

    expect(connection.operationsSent[0].value).toMatchObject({
      parentId: 'root-1',
      text: 'checked, it is',
    });
    expect(screen.queryByLabelText('Reply to Ada Lovelace')).not.toBeInTheDocument();
    expect(screen.getByText('checked, it is')).toBeInTheDocument();
  });

  it('resolves and reopens a thread from its own button', () => {
    const connection = joinWith(server, [comment()]);
    draw(<LiveCommentsPanel onClose={() => {}} />);

    fireEvent.click(screen.getByTestId('comment-resolve'));
    expect(connection.operationsSent[0]).toMatchObject({
      key: 'comments/root-1',
      value: { resolved: true },
    });

    fireEvent.click(screen.getByLabelText('Show 1 resolved'));
    fireEvent.click(screen.getByTestId('comment-resolve'));
    expect(connection.operationsSent[1]).toMatchObject({
      key: 'comments/root-1',
      value: { resolved: false },
    });
  });

  it('deletes a whole thread, replies by other people included', () => {
    const connection = joinWith(server, [
      comment(),
      comment({
        id: 'reply-1',
        parentId: 'root-1',
        actor: 'grace',
        authorName: 'Grace Hopper',
        text: 'yes it is',
      }),
    ]);
    draw(<LiveCommentsPanel onClose={() => {}} />);

    fireEvent.click(screen.getByLabelText('Delete comment by Ada Lovelace'));
    expect(connection.batchesSent[0].ops).toEqual([
      { key: 'comments/root-1', value: null },
      { key: 'comments/reply-1', value: null },
    ]);
    expect(screen.queryByTestId('comment-thread')).not.toBeInTheDocument();
  });

  it('offers delete only on comments this actor wrote', () => {
    joinWith(server, [comment({ actor: 'grace', authorName: 'Grace Hopper' })]);
    draw(<LiveCommentsPanel onClose={() => {}} />);
    expect(screen.queryByLabelText('Delete comment by Grace Hopper')).not.toBeInTheDocument();
    expect(screen.getByTestId('comment-resolve')).toBeInTheDocument();
  });

  it('reads only with the view role', () => {
    const connection = joinWith(server, [comment()], 'view');
    draw(<LiveCommentsPanel onClose={() => {}} />);

    expect(screen.getByTestId('comments-read-only')).toBeInTheDocument();
    expect(screen.queryByLabelText('Leave a comment')).not.toBeInTheDocument();
    expect(screen.queryByTestId('comment-resolve')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delete comment by Ada Lovelace')).not.toBeInTheDocument();
    expect(screen.getByText('is this the right coastline')).toBeInTheDocument();
    expect(connection.editsSent).toHaveLength(0);
  });

  it('closes on request', () => {
    joinWith(server, []);
    const onClose = vi.fn();
    draw(<LiveCommentsPanel onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('Close comments'));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('live comments toggle', () => {
  beforeEach(() => {
    stubMantineBrowserGlobals();
    server = new FakeAgoraServer();
    server.install();
  });

  afterEach(() => {
    cleanup();
    useLiveStore.getState().disconnect();
    server.restore();
    vi.unstubAllGlobals();
  });

  it('counts the open threads and opens the panel on click', () => {
    joinWith(server, [comment(), comment({ id: 'root-2', createdAt: 50, resolved: true })]);
    draw(<LiveComments />);

    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.queryByTestId('live-comments-panel')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Comments on this live map'));
    expect(screen.getByTestId('live-comments-panel')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Comments on this live map'));
    expect(screen.queryByTestId('live-comments-panel')).not.toBeInTheDocument();
  });
});

describe('comments button on a read-only map', () => {
  beforeEach(() => {
    stubMantineBrowserGlobals();
    server = new FakeAgoraServer();
    server.install();
  });

  afterEach(() => {
    cleanup();
    useLiveStore.getState().disconnect();
    server.restore();
    vi.unstubAllGlobals();
  });

  it('is greyed out with the reason while there is nothing to read', async () => {
    joinWith(server, [], 'view');
    draw(<LiveComments />);
    const button = screen.getByLabelText('Comments on this live map');

    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);
    expect(screen.queryByTestId('live-comments-panel')).not.toBeInTheDocument();
    fireEvent.mouseEnter(button);
    expect(await screen.findByText(/read only, so you cannot add one/)).toBeInTheDocument();
  });

  it('opens when there are comments to read', () => {
    joinWith(server, [comment()], 'view');
    draw(<LiveComments />);

    fireEvent.click(screen.getByLabelText('Comments on this live map'));
    expect(screen.getByTestId('live-comments-panel')).toBeInTheDocument();
  });
});

describe('comment deep link focus and export controls', () => {
  beforeEach(() => {
    stubMantineBrowserGlobals();
    server = new FakeAgoraServer();
    server.install();
    useAuthStore.setState({ user: null, token: 'jwt-token' });
    setSharedCamera({ longitude: 0, latitude: 20, zoom: 2 });
    useSpaceTimeStore.setState({ flyToTarget: null });
  });

  afterEach(() => {
    cleanup();
    useLiveStore.getState().disconnect();
    useAuthStore.setState({ user: null, token: null });
    server.restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rings the deep linked thread, reveals resolved and flies to its anchor', () => {
    joinWith(server, [
      comment({ resolved: true, anchor: { lng: 7.4, lat: 43.7, zoom: 11 } }),
      comment({ id: 'reply-1', parentId: 'root-1', text: 'the reply the link names' }),
    ]);
    useLiveStore.getState().focusComment('reply-1');
    draw(<LiveCommentsPanel onClose={() => {}} />);

    expect(screen.getByTestId('comment-thread')).toHaveAttribute('data-highlighted');
    expect(useLiveStore.getState().focusedCommentId).toBeNull();
    expect(useSpaceTimeStore.getState().flyToTarget).toEqual({ lng: 7.4, lat: 43.7, zoom: 11 });
  });

  it('offers link copy and export to a view role, but no reply or resolve', () => {
    joinWith(server, [comment()], 'view');
    draw(<LiveCommentsPanel onClose={() => {}} />);

    expect(screen.getByTestId('comment-copy-link')).toBeInTheDocument();
    expect(screen.getByTestId('comment-export')).toBeInTheDocument();
    expect(screen.queryByText('Reply')).not.toBeInTheDocument();
    expect(screen.queryByTestId('comment-resolve')).not.toBeInTheDocument();
  });
});
