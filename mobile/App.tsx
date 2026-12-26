import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as LocalAuthentication from "expo-local-authentication";
import { ApiError, call, DEFAULT_SERVER, getToken, server, setServer, setToken } from "./src/api";
import { createKey, credentialId, forgetKey, saveCredentialId, sign } from "./src/device-key";
import { currentFix, locationAllowed, nearest, type Fence, type Fix } from "./src/geo";
import { clockMessage } from "./src/attendance-message";
import { isAr, t } from "./src/i18n";

// Plan B identity (matches the web app's theme tokens).
const C = { page: "#0c1220", card: "rgba(255,255,255,0.06)", line: "rgba(255,255,255,0.10)", text: "#eef2f8", muted: "#9aa6ba", teal: "#0e9f8f", brand: "#0b3a82", blue: "#2563eb", red: "#f43f5e", green: "#34d399" };
const dir = { writingDirection: isAr ? ("rtl" as const) : ("ltr" as const), textAlign: isAr ? ("right" as const) : ("left" as const) };

type Shift = { id: string; clockInAt: string; clockOutAt: string | null; durationMinutes: number | null; status: string; company: { name: string } | null };
type Me = { name: string; open: Shift | null; history: Shift[]; enrolled: string[]; fences: Fence[]; timeZone: string };

const errText = (e: unknown) => (e instanceof ApiError && e.status === 0 ? t("network") : e instanceof Error ? e.message : String(e));
const time = (iso: string, tz: string) => new Date(iso).toLocaleString(isAr ? "ar-EG" : "en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function App() {
  const [stage, setStage] = useState<"boot" | "login" | "enrol" | "home">("boot");
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await call<Me>("/api/mobile/me");
      setMe(data);
      const id = await credentialId();
      setStage(id && data.enrolled.includes(id) ? "home" : "enrol");
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await setToken(null);
        setStage("login");
      } else {
        setError(errText(e));
        setStage((s) => (s === "boot" ? "login" : s));
      }
    }
  }, []);

  useEffect(() => {
    getToken().then((tok) => (tok ? load() : setStage("login")));
  }, [load]);

  const signOut = async () => {
    await call("/api/mobile/logout", {}).catch(() => undefined);
    await setToken(null);
    setMe(null);
    setStage("login");
  };

  return (
    <SafeAreaView style={s.page}>
      <StatusBar style="light" />
      {stage === "boot" && <ActivityIndicator color={C.teal} style={{ marginTop: 120 }} />}
      {stage === "login" && <Login onDone={load} initialError={error} />}
      {stage === "enrol" && me && <Enrol name={me.name} onDone={load} onSignOut={signOut} />}
      {stage === "home" && me && <Home me={me} reload={load} onSignOut={signOut} onKeyLost={() => setStage("enrol")} />}
    </SafeAreaView>
  );
}

function Login({ onDone, initialError }: { onDone: () => void; initialError: string | null }) {
  const [srv, setSrv] = useState(DEFAULT_SERVER);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    server().then(setSrv);
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await setServer(srv);
      const r = await call<{ token: string; mustResetPassword: boolean }>("/api/mobile/login", { email: email.trim(), password });
      if (r.mustResetPassword) throw new Error(t("resetFirst"));
      await setToken(r.token);
      onDone();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Brand />
      <View style={s.card}>
        <Field label={t("server")} value={srv} onChange={setSrv} keyboard="url" />
        <Field label={t("email")} value={email} onChange={setEmail} keyboard="email-address" />
        <Field label={t("password")} value={password} onChange={setPassword} secure />
        {error && <Text style={[s.error, dir]}>{error}</Text>}
        <Button label={t("signIn")} onPress={submit} busy={busy} disabled={!email || !password || !srv} />
      </View>
    </ScrollView>
  );
}

function Enrol({ name, onDone, onSignOut }: { name: string; onDone: () => void; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enrol = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) throw new Error(t("noBiometric"));
      await forgetKey();
      const key = await createKey(t("prompt"));
      await call("/api/mobile/enrol", { ...key, deviceName: `${Platform.OS === "ios" ? "iPhone" : "Android"} app` });
      await saveCredentialId(key.credentialId);
      onDone();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Brand />
      <View style={s.card}>
        <Text style={[s.h2, dir]}>{name}</Text>
        <Text style={[s.h1, dir]}>{t("enrolTitle")}</Text>
        <Text style={[s.muted, dir]}>{t("enrolBody")}</Text>
        {error && <Text style={[s.error, dir]}>{error}</Text>}
        <Button label={t("enrolBtn")} onPress={enrol} busy={busy} />
      </View>
      <Pressable onPress={onSignOut} style={s.link}>
        <Text style={s.linkText}>{t("signOut")}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Home({ me, reload, onSignOut, onKeyLost }: { me: Me; reload: () => Promise<void>; onSignOut: () => void; onKeyLost: () => void }) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);

  const locate = useCallback(async () => {
    try {
      if (!(await locationAllowed())) return setLocError(t("locNeeded"));
      const f = await currentFix();
      if (alive.current) {
        setFix(f);
        setLocError(null);
      }
    } catch (e) {
      if (alive.current) setLocError(errText(e));
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    locate();
    const id = setInterval(locate, 15_000);
    return () => {
      alive.current = false;
      clearInterval(id);
    };
  }, [locate]);

  const near = fix ? nearest(fix, me.fences) : null;
  const action: "in" | "out" = me.open ? "out" : "in";
  const canClock = !busy && !!fix && (me.fences.length === 0 || !!near?.inside);

  const clock = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const f = await currentFix(); // a fresh fix for the signed request
      setFix(f);
      const id = await credentialId();
      if (!id) return onKeyLost();
      const { challenge } = await call<{ challenge: string }>("/api/mobile/challenge", {});
      let signature: string;
      try {
        signature = await sign(clockMessage({ challenge, action, ...f }), t("prompt"));
      } catch (e) {
        // The key is invalidated when the phone's fingerprints change: enrol again.
        if (e instanceof Error && /NO_KEY|invalidated|KeyPermanentlyInvalidated/i.test(e.message)) {
          await forgetKey();
          setMsg({ ok: false, text: t("keyLost") });
          return onKeyLost();
        }
        throw e;
      }
      await call("/api/mobile/clock", { action, credentialId: id, signature, geo: f, company: null });
      setMsg({ ok: true, text: t("done") });
      await reload();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  let status: { text: string; color: string };
  if (locError) status = { text: locError, color: C.red };
  else if (!fix) status = { text: t("locating"), color: C.muted };
  else if (!me.fences.length) status = { text: t("noFence"), color: C.muted };
  else if (fix.mocked) status = { text: t("mocked"), color: C.red };
  else if (near && near.d > near.fence.radius) status = { text: t("away", { m: Math.round(near.d) }), color: C.red };
  else if (near && fix.accuracy > near.fence.radius) status = { text: t("imprecise", { m: fix.accuracy }), color: C.red };
  else status = { text: t("inside"), color: C.green };

  return (
    <ScrollView
      contentContainerStyle={s.pad}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.teal} onRefresh={async () => { setRefreshing(true); await Promise.all([reload(), locate()]); setRefreshing(false); }} />}
    >
      <Brand />
      <View style={s.card}>
        <Text style={[s.h2, dir]}>{me.name}</Text>
        <Text style={[s.muted, dir]}>{me.open ? t("onShift", { t: time(me.open.clockInAt, me.timeZone) }) : t("offShift")}</Text>
        <View style={[s.status, { borderColor: status.color }]}>
          <View style={[s.dot, { backgroundColor: status.color }]} />
          <Text style={[s.statusText, { color: status.color }, dir]}>{status.text}</Text>
        </View>
        <Pressable onPress={clock} disabled={!canClock} style={({ pressed }) => [s.big, { backgroundColor: action === "in" ? C.teal : C.blue, opacity: !canClock ? 0.4 : pressed ? 0.85 : 1 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.bigText}>{action === "in" ? t("clockIn") : t("clockOut")}</Text>}
        </Pressable>
        {msg && <Text style={[msg.ok ? s.ok : s.error, dir]}>{msg.text}</Text>}
      </View>

      <View style={s.card}>
        <Text style={[s.h2, dir]}>{t("history")}</Text>
        {me.history.length === 0 && <Text style={[s.muted, dir]}>{t("none")}</Text>}
        {me.history.map((h) => (
          <View key={h.id} style={s.row}>
            <Text style={[s.rowText, dir]}>{time(h.clockInAt, me.timeZone)}</Text>
            <Text style={[s.muted, dir]}>
              {h.clockOutAt ? `→ ${time(h.clockOutAt, me.timeZone)} · ${Math.floor((h.durationMinutes ?? 0) / 60)}h ${(h.durationMinutes ?? 0) % 60}m` : "…"}
              {h.status === "LATE" ? " · LATE" : ""}
            </Text>
          </View>
        ))}
      </View>

      <Pressable onPress={onSignOut} style={s.link}>
        <Text style={s.linkText}>{t("signOut")}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Brand() {
  return (
    <View style={s.brand}>
      <View style={s.logo}>
        <Text style={s.logoText}>B</Text>
      </View>
      <Text style={s.brandText}>{t("title")}</Text>
    </View>
  );
}

function Field({ label, value, onChange, secure, keyboard }: { label: string; value: string; onChange: (v: string) => void; secure?: boolean; keyboard?: "email-address" | "url" }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={[s.label, dir]}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} secureTextEntry={secure} keyboardType={keyboard} autoCapitalize="none" autoCorrect={false} placeholderTextColor={C.muted} style={[s.input, { textAlign: keyboard ? "left" : dir.textAlign }]} />
    </View>
  );
}

function Button({ label, onPress, busy, disabled }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={busy || disabled} style={({ pressed }) => [s.btn, { opacity: busy || disabled ? 0.5 : pressed ? 0.85 : 1 }]}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>{label}</Text>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page },
  pad: { padding: 18, paddingTop: Platform.OS === "android" ? 44 : 18, gap: 16 },
  brand: { flexDirection: isAr ? "row-reverse" : "row", alignItems: "center", gap: 10, marginBottom: 4 },
  logo: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.brand, alignItems: "center", justifyContent: "center" },
  logoText: { color: "#fff", fontWeight: "800", fontSize: 20 },
  brandText: { color: C.text, fontSize: 20, fontWeight: "700" },
  card: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 22, padding: 18, gap: 10 },
  h1: { color: C.text, fontSize: 22, fontWeight: "700" },
  h2: { color: C.text, fontSize: 18, fontWeight: "700" },
  muted: { color: C.muted, fontSize: 14, lineHeight: 20 },
  label: { color: C.muted, fontSize: 13, marginBottom: 6 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: "rgba(255,255,255,0.04)", color: C.text, paddingHorizontal: 14, fontSize: 16 },
  btn: { minHeight: 50, borderRadius: 12, backgroundColor: C.teal, alignItems: "center", justifyContent: "center", marginTop: 4 },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  big: { minHeight: 120, borderRadius: 22, alignItems: "center", justifyContent: "center", marginTop: 6 },
  bigText: { color: "#fff", fontSize: 26, fontWeight: "800" },
  status: { flexDirection: isAr ? "row-reverse" : "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  statusText: { flex: 1, fontSize: 15, fontWeight: "600" },
  error: { color: C.red, fontSize: 14, lineHeight: 20 },
  ok: { color: C.green, fontSize: 15, fontWeight: "700" },
  row: { borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 10, gap: 2 },
  rowText: { color: C.text, fontSize: 15 },
  link: { alignItems: "center", padding: 12 },
  linkText: { color: C.muted, fontSize: 15, textDecorationLine: "underline" },
});
