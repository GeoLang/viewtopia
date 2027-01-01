export const NO_ANSWER = 'The server does not answer, or it does not allow requests from other websites.';

export const SOME_LAYERS_NOT_AVAILABLE = 'Some layers are not available at the moment';

export function notAvailableText(what: 'layer' | 'list' | 'file', failure: unknown): string {
  const text = `This ${what} is not available at the moment.`;
  // fetch throws a TypeError without a reason when a server does not answer
  if (failure instanceof TypeError) return text;
  return `${text} ${failure instanceof Error ? failure.message : String(failure)}`;
}
