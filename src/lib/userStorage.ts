import { authHeaders } from './apiAuth';

const STORAGE_URL = '/tiles/v1/storage';
const GIBIBYTE = 1024 ** 3;
const MEBIBYTE = 1024 ** 2;

export const STORAGE_FULL = 507;

export interface UserStorage {
  usedBytes: number;
  limitBytes: number;
}

export async function readUserStorage(): Promise<UserStorage | null> {
  try {
    const response = await fetch(STORAGE_URL, { headers: authHeaders() });
    const { used_bytes: usedBytes, limit_bytes: limitBytes } = (await response.json()) as Record<string, unknown>;
    return typeof usedBytes === 'number' && typeof limitBytes === 'number' ? { usedBytes, limitBytes } : null;
  } catch {
    // the server is unreachable or nginx answered with a page
    return null;
  }
}

export function storageSize(bytes: number): string {
  if (bytes >= GIBIBYTE) return `${(bytes / GIBIBYTE).toFixed(2)} GiB`;
  return `${(bytes / MEBIBYTE).toFixed(1)} MiB`;
}

// a server that refuses a large file closes the connection, and the browser can lose its answer with it
export async function storageRefusal(uploadBytes: number): Promise<string | null> {
  const storage = await readUserStorage();
  if (!storage || uploadBytes <= storage.limitBytes - storage.usedBytes) return null;
  return (
    `${storageSize(storage.usedBytes)} of your ${storageSize(storage.limitBytes)} of storage are used, ` +
    `so a file of ${storageSize(uploadBytes)} does not fit. Delete assets or results you no longer need, then try again`
  );
}
