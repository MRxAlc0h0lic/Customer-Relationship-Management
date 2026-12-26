import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { toB64u } from "../mobile/src/b64";

const read = (p: string) => readFileSync(path.resolve(__dirname, "..", p), "utf8").replace(/\r\n/g, "\n");

describe("phone app ↔ server contract", () => {
  it("the app signs exactly the message format the server verifies", () => {
    expect(read("mobile/src/attendance-message.ts")).toBe(read("src/lib/attendance-message.ts"));
  });

  it("the app's base64url matches Node's for every length", () => {
    for (let n = 0; n < 70; n++) {
      const bytes = crypto.getRandomValues(new Uint8Array(n));
      expect(toB64u(bytes)).toBe(Buffer.from(bytes).toString("base64url"));
    }
  });
});
