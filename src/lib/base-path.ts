/**
 * Prefix for hard navigations (window.location) and plain <a> links. Empty in the normal build; set
 * to the GitHub Pages sub-path only in the static preview (STATIC_EXPORT=true). next/link adds the
 * base path by itself.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const withBase = (path: string) => `${BASE_PATH}${path}`;
