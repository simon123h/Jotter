/** True for the static GitHub Pages demo, which stores everything in localStorage. */
const isDemoHost = (hostname: string) =>
  hostname === 'github.io' ||
  hostname.endsWith('.github.io') ||
  hostname === 'githubpreview.dev' ||
  hostname.endsWith('.githubpreview.dev');

export const isDemoMode =
  import.meta.env.VITE_DEMO_MODE === 'true' || (typeof window !== 'undefined' && isDemoHost(window.location.hostname));

/** Build version injected by Vite from the git tag; 'dev' when the injection is missing. */
export const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
