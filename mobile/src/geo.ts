import * as Location from "expo-location";

export type Fix = { lat: number; lng: number; accuracy: number; mocked: boolean };
export type Fence = { name: string; lat: number; lng: number; radius: number };

export async function locationAllowed(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === "granted";
}

/** A fresh, precise fix. `mocked` is true on Android when a fake-GPS app supplies the location. */
export async function currentFix(): Promise<Fix> {
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
  return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy ?? 9999), mocked: !!p.mocked };
}

/** Metres between two points (display only: the server makes the real decision). */
export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The nearest fence and whether the fix is inside it. */
export function nearest(fix: Fix, fences: Fence[]) {
  let best: { fence: Fence; d: number } | null = null;
  for (const f of fences) {
    const d = distanceM(f.lat, f.lng, fix.lat, fix.lng);
    if (!best || d - f.radius < best.d - best.fence.radius) best = { fence: f, d };
  }
  return best ? { ...best, inside: best.d <= best.fence.radius && fix.accuracy <= best.fence.radius && !fix.mocked } : null;
}
