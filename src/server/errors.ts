import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const unauthorized = (msg = "Authentication required") => new HttpError(401, msg);
export const forbidden = (msg = "You do not have permission for this action") => new HttpError(403, msg);
export const notFound = (msg = "Not found") => new HttpError(404, msg);
export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const locked = (msg = "Operations are paused") => new HttpError(423, msg);
export const tooMany = (msg = "Too many requests") => new HttpError(429, msg);

/**
 * True when an error means the database itself is unusable (DATABASE_URL unset, empty or malformed,
 * server unreachable, bad credentials, or migrations not applied) rather than a problem with the request.
 */
export function isDatabaseError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientInitializationError || err instanceof Prisma.PrismaClientRustPanicError) return true;
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // P1xxx: connection / auth / server problems. P2021/P2022: table or column missing (migrations not deployed).
    return err.code.startsWith("P1") || err.code === "P2021" || err.code === "P2022";
  }
  return false;
}

/** Logs a database outage once per request without dumping the whole Prisma message into the logs. */
export function logDatabaseError(where: string, err: unknown) {
  const msg = err instanceof Error ? err.message.replace(/\s+/g, " ").trim().slice(-300) : String(err);
  console.error(`[db-unavailable] ${where}: ${msg}`);
}

export function toResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json({ error: "Validation failed", details: err.flatten() }, { status: 400 });
  }
  if (isDatabaseError(err)) {
    logDatabaseError("api", err);
    return NextResponse.json(
      { error: "The service is temporarily unavailable (database not reachable). Please try again shortly.", code: "DB_UNAVAILABLE" },
      { status: 503, headers: { "Retry-After": "30" } },
    );
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return NextResponse.json({ error: "A record with these values already exists", details: err.meta }, { status: 409 });
    }
    if (err.code === "P2025") return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  console.error(err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
