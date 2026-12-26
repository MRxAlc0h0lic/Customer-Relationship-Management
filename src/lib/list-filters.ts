/**
 * Deep links into filtered lists: `?f.<field>=<value>`. Only pre-fills the list's filter UI; the list
 * endpoint applies its own RBAC exactly as for filters a user picks by hand.
 */
const MAX = 100;

export function filtersFromParams(params: { get(name: string): string | null }, allowed: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of allowed) {
    const v = params.get(`f.${name}`)?.trim();
    if (v) out[name] = v.slice(0, MAX);
  }
  return out;
}

export function filterHref(base: string, field: string, value: string): string {
  return `${base}${base.includes("?") ? "&" : "?"}f.${field}=${encodeURIComponent(value)}`;
}
