/**
 * The exact bytes the phone app signs for a clock-in / clock-out, and the server verifies.
 * Shared by the server and the app (mobile/ imports this file), so the two can never drift.
 * Numbers use String(n): the same text JSON.stringify produces for the values that are sent.
 */
export function clockMessage(m: { challenge: string; action: "in" | "out"; lat: number; lng: number; accuracy: number; mocked: boolean }): string {
  return [m.challenge, m.action, String(m.lat), String(m.lng), String(m.accuracy), m.mocked ? "1" : "0"].join("|");
}
