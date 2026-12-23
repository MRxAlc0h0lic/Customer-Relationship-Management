import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/**
 * Why the database cannot be used at all, judged from configuration alone (no connection attempt):
 * "missing" when DATABASE_URL is unset or blank, "invalid" when it is not a postgres:// URL.
 * Pages use this to show a setup notice instead of throwing on the first query.
 */
export function databaseUrlProblem(): "missing" | "invalid" | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return "missing";
  if (!/^postgres(ql)?:\/\//i.test(url)) return "invalid";
  return null;
}

export type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;
