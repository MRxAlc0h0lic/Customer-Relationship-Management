const ar = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith("ar");
export const isAr = ar;

const T = {
  title: ["Plan B Attendance", "حضور Plan B"],
  server: ["Server address", "عنوان السيرفر"],
  email: ["Email", "البريد الإلكتروني"],
  password: ["Password", "كلمة المرور"],
  signIn: ["Sign in", "تسجيل الدخول"],
  signOut: ["Sign out", "تسجيل الخروج"],
  network: ["Can't reach the server. Check the Wi-Fi and the server address.", "مش قادر أوصل للسيرفر. اتأكد من الواي فاي وعنوان السيرفر."],
  resetFirst: ["Change your password on the website first, then sign in here.", "غيّر كلمة المرور من الموقع الأول، وبعدين ادخل هنا."],
  enrolTitle: ["Set up your fingerprint", "سجّل بصمتك"],
  enrolBody: ["Attendance on this phone needs your fingerprint (or face). It never leaves the phone.", "الحضور من الموبايل ده محتاج بصمتك (أو وشّك). البصمة مش بتخرج من الموبايل."],
  enrolBtn: ["Use my fingerprint", "استخدم بصمتي"],
  noBiometric: ["Add a fingerprint or face unlock in the phone's settings first.", "ضيف بصمة أو فتح بالوش من إعدادات الموبايل الأول."],
  prompt: ["Confirm it's you", "أكّد إنك إنت"],
  locNeeded: ["Location permission is needed to clock in at the office.", "لازم تسمح بالموقع عشان تسجل حضور في الشركة."],
  locating: ["Finding your location…", "بنحدد مكانك…"],
  inside: ["You're at the office", "إنت جوه الشركة"],
  away: ["You're {m} m from the office", "إنت بعيد {m} متر عن الشركة"],
  imprecise: ["Location too imprecise (±{m} m)", "الموقع مش دقيق (±{m} متر)"],
  mocked: ["Fake location detected", "تم اكتشاف موقع مزيف"],
  noFence: ["No office location is set", "مفيش مكان للشركة متحدد"],
  clockIn: ["Clock in", "تسجيل حضور"],
  clockOut: ["Clock out", "تسجيل انصراف"],
  onShift: ["On shift since {t}", "في الشغل من {t}"],
  offShift: ["Not clocked in", "مش مسجل حضور"],
  done: ["Saved ✓", "اتسجل ✓"],
  history: ["Recent shifts", "آخر الورديات"],
  none: ["No shifts yet", "لسه مفيش ورديات"],
  refresh: ["Refresh", "تحديث"],
  keyLost: ["The fingerprint key changed on this phone. Set it up again.", "مفتاح البصمة اتغير على الموبايل ده. سجّلها تاني."],
} as const;

export function t(k: keyof typeof T, vars: Record<string, string | number> = {}) {
  return T[k][ar ? 1 : 0].replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? ""));
}
