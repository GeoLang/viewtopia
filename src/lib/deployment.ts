import { twinPageAddress } from './twinPageAddress';

// vite replaces MODE at build time, so code behind a false HAS_SERVER is left out of the bundle
export const HAS_SERVER = import.meta.env.MODE !== 'static';

// visitors of a public page have no account to upload with
export const takesUploads = () => HAS_SERVER && twinPageAddress() === null;

export const GEOLANG_WEBSITE_URL = 'https://geolang.github.io/';
export const QUICK_START_URL = `${GEOLANG_WEBSITE_URL}quick-start/`;
