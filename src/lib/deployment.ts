// vite replaces MODE at build time, so code behind a false HAS_SERVER is left out of the bundle
export const HAS_SERVER = import.meta.env.MODE !== 'static';

export const QUICK_START_URL = 'https://geolang.github.io/quick-start/';
