import { notifications } from '@mantine/notifications';
import { authHeaders, noticeRefusal } from '../../lib/apiAuth';
import { takesUploads } from '../../lib/deployment';
import { useChatStore } from '../../store/chat';

const UPLOAD_URL = '/agent/upload';

// the only formats geolang's /upload reads, the rest answer 500
const AGENT_UPLOAD_FORMATS = ['.geojson', '.json', '.gpkg', '.zip', '.csv'];

const extensionOf = (name: string) => `.${name.split('.').pop()?.toLowerCase()}`;

function showNotInChat(fileName: string, reason: string): void {
  notifications.show({
    title: 'Not available in chat',
    message: `${fileName} is on the map, but the chat cannot use it: ${reason}`,
    color: 'yellow',
  });
}

async function refusalReason(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
  return typeof body?.detail === 'string' ? body.detail : `HTTP ${response.status}`;
}

export async function uploadFileToAgent(file: File): Promise<void> {
  if (!takesUploads() || !AGENT_UPLOAD_FORMATS.includes(extensionOf(file.name))) return;
  const headers = authHeaders();
  if (!headers.Authorization) {
    showNotInChat(file.name, 'sign in, then import it again.');
    return;
  }

  const body = new FormData();
  body.append('file', file);
  const threadId = useChatStore.getState().activeSession()?.backendId;
  if (threadId) body.append('thread_id', threadId);

  const response = await fetch(UPLOAD_URL, { method: 'POST', headers, body }).catch(() => null);
  if (!response) {
    showNotInChat(file.name, 'the upload got no reply.');
    return;
  }
  noticeRefusal(response.status);
  if (!response.ok) {
    showNotInChat(file.name, await refusalReason(response));
    return;
  }
  const { notify_error } = (await response.json()) as { notify_error?: string };
  if (!notify_error) return;
  notifications.show({
    title: 'The chat was not told',
    message: `${file.name} was uploaded, but the chat does not know about it: ${notify_error}.`,
    color: 'yellow',
  });
}
