"use client";
// Static preview only (imported by the *.static.tsx root layout): answers /api/* from the in-browser
// demo database before any component asks, turns /api download links into local downloads, and keeps
// plain links inside the GitHub Pages sub-path.
import { handleDemo, type DemoResponse } from "./api";
import { BASE_PATH } from "@/lib/base-path";

/** Pages that exist in the static preview; other app links show a notice instead of a 404. */
const PREVIEW_ROUTES = [
  /^\/$/,
  /^\/attendance\/?$/,
  /^\/tasks\/?$/,
  /^\/control-tower\/?$/,
  /^\/control-tower\/(attendance|contracts|audit)\/?$/,
  /^\/c\/[a-z0-9-]+\/?$/,
  /^\/c\/[a-z0-9-]+\/(tasks|attendance|pr|contracts)\/?$/,
];
export const DEMO_NOTICE = "cp-demo-notice";

const strip = (p: string) => (BASE_PATH && p.startsWith(BASE_PATH) ? p.slice(BASE_PATH.length) || "/" : p);

function toResponse(r: DemoResponse) {
  if (r.text !== undefined) {
    return new Response(r.text, {
      status: r.status,
      headers: { "Content-Type": r.contentType ?? "text/plain", ...(r.filename ? { "Content-Disposition": `attachment; filename="${r.filename}"` } : {}) },
    });
  }
  return new Response(JSON.stringify(r.json ?? null), { status: r.status, headers: { "Content-Type": "application/json" } });
}

function download(path: string, search: string) {
  const r = handleDemo("GET", new URL(path + search, location.origin), undefined);
  if (r.status !== 200) {
    window.dispatchEvent(new CustomEvent(DEMO_NOTICE, { detail: (r.json as { error?: string })?.error ?? "Export failed" }));
    return;
  }
  const blob = new Blob([r.text ?? JSON.stringify(r.json, null, 2)], { type: r.contentType ?? "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = r.filename ?? "export.csv";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

function onClick(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || (a.target && a.target !== "_self")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  const path = strip(url.pathname);
  if (path.startsWith("/api/")) {
    e.preventDefault();
    e.stopPropagation();
    download(path, url.search);
    return;
  }
  if (!PREVIEW_ROUTES.some((re) => re.test(path))) {
    e.preventDefault();
    e.stopPropagation();
    window.dispatchEvent(new CustomEvent(DEMO_NOTICE, { detail: "notInPreview" }));
    return;
  }
  if (BASE_PATH && !url.pathname.startsWith(BASE_PATH)) {
    // A plain <a href="/…"> written without the base path: keep it inside the preview.
    e.preventDefault();
    location.href = BASE_PATH + url.pathname + url.search + url.hash;
  }
}

declare global {
  interface Window {
    __cpDemoInstalled?: boolean;
  }
}

if (typeof window !== "undefined" && !window.__cpDemoInstalled) {
  window.__cpDemoInstalled = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, location.href);
    const path = strip(url.pathname);
    if (url.origin !== location.origin || !path.startsWith("/api/")) return original(input, init);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    let body: unknown;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = {};
      }
    }
    await new Promise((r) => setTimeout(r, 60)); // keep loading states visible, like a real request
    return toResponse(handleDemo(method, new URL(path + url.search, location.origin), body));
  };
  document.addEventListener("click", onClick, true);
}

export {};
