import { LIVE_DOCUMENT_PARAM, SHARE_LINK_PARAM } from '../live/api';
import { isEmbedRequested } from './embedMode';

const PROMPT_PARAM = 'prompt';
export const MAXIMUM_LINKED_PROMPT_LENGTH = 500;

export function readLinkedPrompt(): string {
  const parameters = new URLSearchParams(location.search);
  // embeds and view-only live maps hide the chat, and Enter anywhere sends what is in the box
  const chatMayBeHidden =
    isEmbedRequested() || parameters.has(SHARE_LINK_PARAM) || parameters.has(LIVE_DOCUMENT_PARAM);
  if (chatMayBeHidden) return '';
  return (parameters.get(PROMPT_PARAM) ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAXIMUM_LINKED_PROMPT_LENGTH);
}

export function removeLinkedPromptFromUrl(): void {
  const url = new URL(location.href);
  if (!url.searchParams.has(PROMPT_PARAM)) return;
  url.searchParams.delete(PROMPT_PARAM);
  history.replaceState(history.state, '', url);
}
