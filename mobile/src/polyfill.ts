import * as Crypto from "expo-crypto";

// noble (P-256) reads randomness from WebCrypto; Hermes has none, so lend it expo-crypto's secure
// generator. Imported first in index.ts, before any module that uses noble.
const g = globalThis as { crypto?: { getRandomValues?: unknown } };
if (!g.crypto?.getRandomValues) g.crypto = { ...(g.crypto ?? {}), getRandomValues: Crypto.getRandomValues };
