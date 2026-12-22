import { authHeaders, noticeRefusal } from './apiAuth';

const TOKEN_PATHS = [/^\/martin\//, /^\/ogc\//, /^\/api\/v1\/branches\/[^/]+\/tiles\//];

// nginx decodes percent escapes before it picks a location, and URL reads a backslash as a slash
export const ENCODED_PATH_SYNTAX = /\\|%(25)*(2e|2f|5c)/i;

export function absolute(url: string): string {
  return url.startsWith('/') ? `${window.location.origin}${url}` : url;
}

export function takesPlatformToken(url: string): boolean {
  const address = absolute(url);
  const { origin } = window.location;
  if (!address.startsWith(origin)) return false;
  const writtenPath = address.slice(origin.length);
  const tokenPath = TOKEN_PATHS.find((path) => path.test(writtenPath));
  if (!tokenPath) return false;
  const { pathname } = new URL(address);
  return tokenPath.test(pathname) && !ENCODED_PATH_SYNTAX.test(pathname);
}

export function platformTileRequest(url: string): {
  url: string;
  headers?: Record<string, string>;
} {
  if (!takesPlatformToken(url)) return { url };
  // maplibre fetches vector tiles in a worker, which cannot resolve a root-relative url
  return { url: absolute(url), headers: authHeaders() };
}

export async function fetchWithPlatformToken(url: string): Promise<Response> {
  if (!takesPlatformToken(url)) return fetch(url);
  const response = await fetch(url, { headers: authHeaders(), redirect: 'error' });
  noticeRefusal(response.status);
  return response;
}
