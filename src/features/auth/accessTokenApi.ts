import { signedInRequest } from './accountApi';

const TOKENS_URL = '/v2/tokens';
// tiletopia lets an account have this many tokens and answers this many a page
const MOST_TOKENS = 1000;
export const USAGE_DAYS = 30;
const ASSETS_PER_SEARCH = 50;

export interface AccessTokenGrant {
  name: string;
  scopes: string[];
  // tiletopia reads null as no limit and refuses an empty list
  assetIds: number[] | null;
  allowedUrls: string[] | null;
  expiration: string | null;
}

export interface AccessToken {
  id: string;
  name: string;
  isDefault: boolean;
  scopes: string[];
  assetIds?: number[];
  allowedUrls?: string[];
  expiration?: string;
}

interface AnsweredToken extends AccessToken {
  // only in the answer to a request that made or renewed the value
  token?: string;
}

export interface DayOfTokenUse {
  date: string;
  requests: number;
  bytes: number;
}

export interface TokenUse {
  id: string;
  requests: number;
  bytes: number;
  days: DayOfTokenUse[];
}

export interface AssetChoice {
  id: number;
  name: string;
}

function tokenUrl(tokenId: string): string {
  return `${TOKENS_URL}/${encodeURIComponent(tokenId)}`;
}

export async function listAccessTokens(): Promise<AccessToken[]> {
  const { items } = await signedInRequest<{ items: AccessToken[] }>(
    `${TOKENS_URL}?limit=${MOST_TOKENS}`,
  );
  return items;
}

export function createAccessToken(grant: AccessTokenGrant): Promise<AnsweredToken> {
  return signedInRequest(TOKENS_URL, { method: 'POST', body: grant });
}

export function changeAccessToken(
  tokenId: string,
  changes: Partial<AccessTokenGrant>,
): Promise<AnsweredToken> {
  return signedInRequest(tokenUrl(tokenId), { method: 'PATCH', body: changes });
}

export function renewAccessToken(tokenId: string): Promise<AnsweredToken> {
  return signedInRequest(tokenUrl(tokenId), { method: 'PATCH', body: { regenerate: true } });
}

export function deleteAccessToken(tokenId: string): Promise<void> {
  return signedInRequest(tokenUrl(tokenId), { method: 'DELETE' });
}

export async function readTokenUse(): Promise<Map<string, TokenUse>> {
  const { tokens } = await signedInRequest<{ tokens: TokenUse[] }>(
    `/tiles/v1/token-usage?days=${USAGE_DAYS}`,
  );
  return new Map(tokens.map((use) => [use.id, use]));
}

export async function searchAssets(words: string): Promise<AssetChoice[]> {
  const query = new URLSearchParams({ limit: String(ASSETS_PER_SEARCH), sortBy: 'NAME' });
  if (words) query.set('search', words);
  return (await signedInRequest<{ items: AssetChoice[] }>(`/v1/assets?${query}`)).items;
}
