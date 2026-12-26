"use client";
import { withBase } from "./base-path";

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export async function apiFetch<T = unknown>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    credentials: "same-origin",
  });
  if (res.status === 401 && typeof window !== "undefined" && !url.includes("/api/auth/login")) {
    window.location.href = withBase("/login");
  }
  const body = res.headers.get("content-type")?.includes("application/json") ? await res.json() : null;
  if (!res.ok) {
    let msg = body?.error ?? `Request failed (${res.status})`;
    const fe = body?.details?.fieldErrors as Record<string, string[]> | undefined;
    if (fe && Object.keys(fe).length) msg += ": " + Object.entries(fe).map(([k, v]) => `${k} ${v.join(", ")}`).join("; ");
    throw new ApiError(res.status, msg, body?.details);
  }
  return body as T;
}
