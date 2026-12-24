import { isUnreachableStatus, unreachableMessage } from '../../offline/backends';

const NO_RESPONSE = 0;
export const UNAUTHORIZED = 401;

function reasonForStatus(status: number): string {
  if (status === UNAUTHORIZED) return 'Your session has ended.';
  if (status === 403) return 'Your account may not do this.';
  if (status === 404) return 'The server has no such entry. It may have been removed.';
  if (status === 429) return 'Too many requests. Try again later.';
  return `The server answered ${status}.`;
}

export class AccountRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
  }
}

interface AccountRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

function unansweredRequest(): AccountRequestError {
  return new AccountRequestError(NO_RESPONSE, null, unreachableMessage('tiletopia', NO_RESPONSE));
}

async function refusalOf(response: Response): Promise<AccountRequestError> {
  const { status } = response;
  if (isUnreachableStatus(status)) {
    return new AccountRequestError(status, null, unreachableMessage('tiletopia', status));
  }
  const body: unknown = await response.json().catch(() => null);
  // /v1 and /v2 routes answer "message" where the others answer "error"
  const { error, message, code } = Object(body) as Record<string, unknown>;
  const reason = [error, message].find((text) => typeof text === 'string' && text !== '');
  return new AccountRequestError(
    status,
    typeof code === 'string' ? code : null,
    typeof reason === 'string' ? reason : reasonForStatus(status),
  );
}

export async function requireRedirect(path: string): Promise<void> {
  const response = await fetch(path, { redirect: 'manual' }).catch(() => {
    throw unansweredRequest();
  });
  // browsers hide the status of a redirect behind this type
  if (response.type !== 'opaqueredirect') throw await refusalOf(response);
}

export async function accountRequest<Answer>(
  path: string,
  { method = 'GET', body, token = null }: AccountRequestOptions = {},
): Promise<Answer> {
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (token !== null) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(path, { method, headers, body: JSON.stringify(body) });
  } catch {
    throw unansweredRequest();
  }
  if (!response.ok) throw await refusalOf(response);
  // 202 and 204 answers have no body
  if (response.status === 202 || response.status === 204) return undefined as Answer;
  return (await response.json()) as Answer;
}
