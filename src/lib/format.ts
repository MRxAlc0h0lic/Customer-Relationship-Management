export function money(v: unknown, currency = "EGP") {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n)) return "—";
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n)} ${currency}`;
}

export function compact(v: unknown) {
  const n = Number(v ?? 0);
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function date(v: unknown) {
  if (!v) return "—";
  const d = new Date(v as string);
  return Number.isNaN(d.getTime()) ? "—" : d.toISOString().slice(0, 10);
}

/**
 * Business time zone for rendered timestamps. Fixed (not the host's zone) so a server on UTC — e.g.
 * Vercel — prints the same local time as the browser, and server/client renders match.
 */
export const APP_TIME_ZONE = process.env.NEXT_PUBLIC_APP_TIME_ZONE || "Africa/Cairo";

export function dateTime(v: unknown) {
  if (!v) return "—";
  const d = new Date(v as string);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIME_ZONE });
}

export function ago(v: unknown) {
  if (!v) return "never";
  const s = Math.round((Date.now() - new Date(v as string).getTime()) / 1000);
  if (s < 60) return "just now"; // no per-second text: it would differ between server and client renders
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function humanize(s: string) {
  return s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}
