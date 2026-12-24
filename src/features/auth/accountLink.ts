const ACCOUNT_LINK_PARAMETERS = ['sso_code', 'sso_error', 'password_reset', 'invitation'] as const;

export interface AccountLink {
  parameter: (typeof ACCOUNT_LINK_PARAMETERS)[number];
  value: string;
}

export function takeAccountLink(): AccountLink | null {
  const parameters = new URLSearchParams(location.hash.slice(1));
  for (const parameter of ACCOUNT_LINK_PARAMETERS) {
    const value = parameters.get(parameter);
    if (value === null) continue;
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    return { parameter, value };
  }
  return null;
}
