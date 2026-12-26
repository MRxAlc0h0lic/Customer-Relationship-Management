// Browser-only persistence for the static preview: the demo database lives in localStorage so a
// visitor's clicks (tasks done, clock-ins, contract renewals …) survive reloads. A new business day,
// a new data version or "Reset demo" regenerates it.
import { DEMO_VERSION, generateDemo, localParts, type DemoDB } from "./data";

const KEY = "cp_demo_db";
let cache: DemoDB | null = null;

export function loadDemo(): DemoDB {
  if (cache && cache.day === localParts(new Date()).ymd) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw) as DemoDB;
      if (db.version === DEMO_VERSION && db.day === localParts(new Date()).ymd) return (cache = db);
    }
  } catch {
    /* unreadable or disabled storage: fall through to a fresh dataset */
  }
  cache = generateDemo();
  saveDemo(cache);
  return cache;
}

export function saveDemo(db: DemoDB) {
  cache = db;
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage full or disabled: the session keeps working from memory */
  }
}

export function resetDemo() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  cache = null;
}
