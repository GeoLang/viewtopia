import { isUnreachableStatus, unreachableMessage } from '../offline/backends';
import { authHeaders, noticeRefusal } from './apiAuth';
import { storageRefusal } from './userStorage';

const NO_RESPONSE = 0;

function refusalText(answer: string): string {
  try {
    const { error } = JSON.parse(answer) as { error?: unknown };
    return typeof error === 'string' ? error : answer;
  } catch {
    // the asset and tileset routes refuse with plain text
    return answer;
  }
}

export function uploadForm(
  url: string,
  form: FormData,
  onProgress: (fraction: number) => void,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    // fetch reports nothing about how much of a request body is sent
    const request = new XMLHttpRequest();
    let sentBytes = 0;
    request.open('POST', url);
    for (const [header, value] of Object.entries(authHeaders())) {
      request.setRequestHeader(header, value);
    }
    request.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      sentBytes = event.total;
      onProgress(event.loaded / event.total);
    };
    request.onerror = () => {
      void storageRefusal(sentBytes).then((refusal) =>
        reject(new Error(refusal ?? unreachableMessage('tiletopia', NO_RESPONSE))),
      );
    };
    request.onload = () => {
      noticeRefusal(request.status);
      if (isUnreachableStatus(request.status)) {
        reject(new Error(unreachableMessage('tiletopia', request.status)));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(refusalText(request.responseText.trim()) || `upload failed (HTTP ${request.status})`));
        return;
      }
      try {
        resolve(JSON.parse(request.responseText));
      } catch {
        reject(new Error('the server answered an upload with something that is not JSON'));
      }
    };
    request.send(form);
  });
}
