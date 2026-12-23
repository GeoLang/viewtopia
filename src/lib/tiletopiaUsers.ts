import { useEffect, useState } from 'react';
import { authHeaders, noticeRefusal } from './apiAuth';

const USER_NAMES_URL = '/tiles/v1/users/names';
// tiletopia answers 400 to a request with more ids
const USER_IDS_PER_REQUEST = 100;

export type UserNames = ReadonlyMap<string, string>;

const NO_NAMES: UserNames = new Map();

async function readUserNames(userIds: string[]): Promise<UserNames> {
  const headers = authHeaders();
  if (!headers.Authorization) return NO_NAMES;
  const names = new Map<string, string>();
  for (let start = 0; start < userIds.length; start += USER_IDS_PER_REQUEST) {
    const ids = userIds.slice(start, start + USER_IDS_PER_REQUEST).map(encodeURIComponent).join(',');
    const response = await fetch(`${USER_NAMES_URL}?ids=${ids}`, { headers });
    noticeRefusal(response.status);
    if (!response.ok) throw new Error(`the user names could not be read (HTTP ${response.status})`);
    const answered = (await response.json()) as Record<string, string>;
    for (const [userId, name] of Object.entries(answered)) names.set(userId, name);
  }
  return names;
}

export function useUserNames(userIds: string[]): UserNames {
  const [names, setNames] = useState(NO_NAMES);
  const idList = JSON.stringify([...new Set(userIds)].sort());

  useEffect(() => {
    const wanted = JSON.parse(idList) as string[];
    if (wanted.length === 0) return;
    let stale = false;
    readUserNames(wanted)
      .then((read) => {
        if (!stale) setNames(read);
      })
      .catch((failure: unknown) => {
        console.warn('user ids are shown without names:', failure);
      });
    return () => {
      stale = true;
    };
  }, [idList]);

  return names;
}
