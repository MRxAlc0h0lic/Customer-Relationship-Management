import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import { p256 } from "@noble/curves/nist.js";
import { fromHex, hex, toB64u } from "./b64";

/*
 * The device key: a P-256 private key kept in the phone's secure storage, readable only after the
 * phone's own fingerprint / face unlock (requireAuthentication). The server holds the public key and
 * accepts a clock action only when it is signed by this key.
 */
const KEY = "planb.deviceKey";
const ID = "planb.credentialId";

export async function credentialId(): Promise<string | null> {
  return SecureStore.getItemAsync(ID);
}

/** Makes a new key, stores it behind the biometric unlock (prompts once) and returns what the server enrols. */
export async function createKey(prompt: string) {
  const secret = p256.utils.randomSecretKey();
  await SecureStore.setItemAsync(KEY, hex(secret), { requireAuthentication: true, authenticationPrompt: prompt });
  const id = toB64u(Crypto.getRandomBytes(18));
  return { credentialId: id, publicKey: toB64u(p256.getPublicKey(secret, false)) };
}

/** Saved only after the server accepted the enrolment. */
export async function saveCredentialId(id: string) {
  await SecureStore.setItemAsync(ID, id);
}

/** Reads the key (the fingerprint prompt appears here) and signs the message. */
export async function sign(message: string, prompt: string): Promise<string> {
  const h = await SecureStore.getItemAsync(KEY, { requireAuthentication: true, authenticationPrompt: prompt });
  if (!h) throw new Error("NO_KEY");
  return toB64u(p256.sign(new TextEncoder().encode(message), fromHex(h), { prehash: true, format: "compact" }));
}

export async function forgetKey() {
  await SecureStore.deleteItemAsync(KEY);
  await SecureStore.deleteItemAsync(ID);
}
