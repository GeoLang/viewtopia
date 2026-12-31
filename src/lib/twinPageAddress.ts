export const twinPageAddress = (): string | null => /^\/twin\/([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1] ?? null;

export const twinPageUrl = (address: string) => `${location.origin}/twin/${address}`;
