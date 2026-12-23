import { db } from "@/server/db";
import { companyCtx, loadActor, type Actor, type CompanyCtx } from "@/server/context";
import { HttpError } from "@/server/errors";

export async function actor(email: string): Promise<Actor> {
  const u = await db.user.findUniqueOrThrow({ where: { email } });
  const a = await loadActor(u.id);
  if (!a) throw new Error(`actor ${email} is not loadable (suspended/deleted?)`);
  return a;
}

export async function ctx(email: string, slug: string): Promise<CompanyCtx> {
  return companyCtx(await actor(email), slug);
}

/** Assert that a promise rejects with the given HTTP status. */
export async function expectStatus(p: Promise<unknown>, status: number) {
  try {
    await p;
  } catch (e) {
    if (e instanceof HttpError) {
      if (e.status !== status) throw new Error(`expected HTTP ${status}, got ${e.status}: ${e.message}`);
      return e;
    }
    throw e;
  }
  throw new Error(`expected HTTP ${status}, but the call succeeded`);
}

export const FOUNDER = "dr@group.example";
export const u = (role: "admin" | "leader" | "sales" | "organizer" | "viewer", slug: string) => `${role}.${slug}@group.example`;
