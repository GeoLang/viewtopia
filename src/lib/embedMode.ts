export function isEmbedRequested(): boolean {
  return new URLSearchParams(location.search).has('embed');
}

/** The same page outside the iframe, for the badge's open-in-full link. */
export function fullViewerUrl(): string {
  const url = new URL(location.href);
  url.searchParams.delete('embed');
  return url.toString();
}
