import "server-only";
import { db } from "./db";
import { isDatabaseError, logDatabaseError } from "./errors";
import { COMPANY_META, type CompanyKind } from "@/lib/companies";
import type { PublicCompany } from "@/components/auth-forms";

/** Public-profile fields only (safe for unauthenticated pages). */
export async function publicCompany(slug: string | undefined): Promise<PublicCompany | null> {
  if (!slug || !/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  let c;
  try {
    c = await db.company.findUnique({ where: { slug }, select: { slug: true, name: true, legalName: true, color: true, kind: true } });
  } catch (e) {
    // Sign-in / sign-up pages still render (generic form); submitting then reports 503.
    if (!isDatabaseError(e)) throw e;
    logDatabaseError("publicCompany", e);
    return null;
  }
  if (!c) return null;
  return { slug: c.slug, name: c.legalName && c.legalName !== c.name ? c.legalName : c.name, shortName: c.name, kind: c.kind, color: c.color, tagline: COMPANY_META[c.kind as CompanyKind].tagline };
}
