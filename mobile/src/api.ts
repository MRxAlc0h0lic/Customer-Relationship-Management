import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

const TOKEN = "planb.token";
const SERVER = "planb.server";
// Release builds set EXPO_PUBLIC_API_URL (eas.json); the test build falls back to app.json extra.apiUrl.
export const DEFAULT_SERVER = String(process.env.EXPO_PUBLIC_API_URL || ((Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? ""));

export async function server() {
  return (await SecureStore.getItemAsync(SERVER)) || DEFAULT_SERVER;
}
export async function setServer(url: string) {
  await SecureStore.setItemAsync(SERVER, url.trim().replace(/\/+$/, ""));
}
export const getToken = () => SecureStore.getItemAsync(TOKEN);
export const setToken = (t: string | null) => (t ? SecureStore.setItemAsync(TOKEN, t) : SecureStore.deleteItemAsync(TOKEN));

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** JSON call with the bearer token. Errors carry the server's own message. */
export async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  let res: Response;
  try {
    res = await fetch(`${await server()}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", "user-agent": "LeadGroup/1.0", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `HTTP ${res.status}`);
  return data as T;
}
