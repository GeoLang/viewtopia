import { authHeaders, noticeRefusal } from './apiAuth';

const TOKEN_PATHS = ['/martin/', '/ogc/'];

// nginx decodes percent escapes before it picks a location, and URL reads a backslash as a slash
export const ENCODED_PATH_SYNTAX = /\\|%(25)*(2e|2f|5c)/i;

export function absolute(url: string): string {
  return url.startsWith('/') ? `${window.location.origin}${url}` : url;
}

export function takesPlatformToken(url: string): boolean {
  const address = absolute(url);
  return TOKEN_PATHS.some((path) => {
    if (!address.startsWith(`${window.location.origin}${path}`)) return false;
    const { pathname } = new URL(address);
    return pathname.startsWith(path) && !ENCODED_PATH_SYNTAX.test(pathname);
  });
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
