"use client";

/**
 * Last-resort boundary for errors thrown by the root layout itself. It replaces the whole document,
 * so it carries its own <html>/<body>, inline styles and both languages.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#131314", color: "#f1f3f4", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 480, padding: 24, border: "1px solid #333537", borderRadius: 16, background: "#1e1f20" }}>
          <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ fontSize: 14, color: "#c4c7c5", margin: "0 0 4px" }}>The page could not be loaded. Please try again.</p>
          <p dir="rtl" style={{ fontSize: 14, color: "#c4c7c5", margin: "0 0 16px" }}>تعذّر تحميل الصفحة. حاول مرة أخرى.</p>
          {error.digest && <p style={{ fontSize: 12, color: "#8e918f", fontFamily: "monospace" }}>{error.digest}</p>}
          <button type="button" onClick={() => reset()} style={{ padding: "8px 14px", borderRadius: 999, border: 0, background: "#8ab4f8", color: "#131314", cursor: "pointer" }}>
            Try again · إعادة المحاولة
          </button>
        </div>
      </body>
    </html>
  );
}
