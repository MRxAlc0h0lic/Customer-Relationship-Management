import { api } from "@/server/http";
import { db } from "@/server/db";
import { APP_TRANSPORT, myAttendance, officeFences } from "@/server/services/attendance";

/** GET → { name, open, history (last 14 shifts), enrolled (this person's app device ids), fences } */
export const GET = api(async ({ actor }) => {
  const [mine, fences, creds] = await Promise.all([
    myAttendance(actor, null),
    officeFences(),
    db.attendanceCredential.findMany({ where: { userId: actor.id, transports: { has: APP_TRANSPORT } }, select: { credentialId: true } }),
  ]);
  return { name: actor.name, open: mine.open, history: mine.history.slice(0, 14), enrolled: creds.map((c) => c.credentialId), fences, timeZone: mine.timeZone };
});
