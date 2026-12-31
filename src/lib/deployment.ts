// vite replaces MODE at build time, so code behind a false HAS_SERVER is left out of the bundle
export const HAS_SERVER = import.meta.env.MODE !== 'static';

export const GEOLANG_WEBSITE_URL = 'https://geolang.github.io/';
export const QUICK_START_URL = `${GEOLANG_WEBSITE_URL}quick-start/`;
