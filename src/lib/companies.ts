// Static, client-safe metadata about the six tenants and which modules each one runs.
export type CompanyKind = "PLAN_B" | "LEAD_ORG" | "PIXEL_STUDIO" | "LEAD_EVENTS" | "HIS" | "VIBES";

/** Bump when canonical company metadata below changes; the seed then re-applies it once. */
export const PROFILE_REVISION = 2;

export const COMPANY_KINDS: CompanyKind[] = ["PLAN_B", "LEAD_ORG", "PIXEL_STUDIO", "LEAD_EVENTS", "HIS", "VIBES"];

export type TargetSegment = "B2B" | "B2C" | "B2B_AND_B2C";
export type LifecycleStatus = "ACTIVE" | "PRE_LAUNCH";
export type ScaleTier = "STANDARD" | "LARGE_DB";

export const TARGET_SEGMENTS: TargetSegment[] = ["B2B", "B2C", "B2B_AND_B2C"];
export const LIFECYCLE_STATUSES: LifecycleStatus[] = ["ACTIVE", "PRE_LAUNCH"];
export const SCALE_TIERS: ScaleTier[] = ["STANDARD", "LARGE_DB"];

export const SEGMENT_LABELS: Record<TargetSegment, string> = { B2B: "B2B", B2C: "B2C", B2B_AND_B2C: "B2B + B2C" };
export const LIFECYCLE_LABELS: Record<LifecycleStatus, string> = { ACTIVE: "Active", PRE_LAUNCH: "Pre-launch · upcoming" };
export const SCALE_LABELS: Record<ScaleTier, string> = { STANDARD: "Standard", LARGE_DB: "Large database" };

/** Canonical company profile. The seed writes it once per `PROFILE_REVISION`; afterwards the Founder owns it. */
export interface CompanyProfile {
  legalName: string;
  foundedYear: number | null;
  targetSegment: TargetSegment;
  lifecycleStatus: LifecycleStatus;
  scaleTier: ScaleTier;
  scope: string;
  scopeAr: string;
}

export interface CompanyMeta extends CompanyProfile {
  kind: CompanyKind;
  slug: string;
  name: string;
  nameAr: string;
  tagline: string;
  color: string;
  /** Company-specific module resource keys (in addition to the shared CRM / PR / contracts modules). */
  modules: string[];
}

export const COMPANY_META: Record<CompanyKind, CompanyMeta> = {
  PLAN_B: {
    kind: "PLAN_B",
    legalName: "Plan B",
    foundedYear: 2017,
    targetSegment: "B2B",
    lifecycleStatus: "ACTIVE",
    scaleTier: "LARGE_DB",
    scope: "Offline B2B corporate training: corporate accounts, cohorts, invoices and B2B deals.",
    scopeAr: "تدريب الشركات الحضوري: حسابات الشركات والدفعات التدريبية والفواتير وصفقات B2B.",
    slug: "plan-b",
    name: "Plan B",
    nameAr: "بلان بي",
    tagline: "Offline B2B corporate training · since 2017",
    color: "#38bdf8",
    modules: ["accounts", "cohorts", "invoices"],
  },
  LEAD_ORG: {
    kind: "LEAD_ORG",
    legalName: "Lead Organization",
    foundedYear: null,
    targetSegment: "B2C",
    lifecycleStatus: "ACTIVE",
    scaleTier: "STANDARD",
    scope: "Online courses and network marketing: affiliates, referral tiers, conversions and commissions.",
    scopeAr: "الدورات الأونلاين والتسويق الشبكي: الشركاء ومستويات الإحالة والتحويلات والعمولات.",
    slug: "lead-organization",
    name: "Lead Organization",
    nameAr: "ليد أورجانيزيشن",
    tagline: "Online courses & network marketing",
    color: "#a78bfa",
    modules: ["affiliates", "conversions", "commissions"],
  },
  PIXEL_STUDIO: {
    kind: "PIXEL_STUDIO",
    legalName: "Pixel Studio",
    foundedYear: null,
    targetSegment: "B2B_AND_B2C",
    lifecycleStatus: "ACTIVE",
    scaleTier: "STANDARD",
    scope: "Creative & media production for corporate accounts and individual clients: briefs, revisions, deliverables and milestones.",
    scopeAr: "إنتاج إبداعي وإعلامي للشركات والعملاء الأفراد: الطلبات والتعديلات والتسليمات والمراحل.",
    slug: "pixel-studio",
    name: "Pixel Studio",
    nameAr: "بيكسل ستوديو",
    tagline: "Creative & media production · corporate and individual clients",
    color: "#f472b6",
    modules: ["accounts", "briefs", "deliverables", "revisions", "milestones"],
  },
  LEAD_EVENTS: {
    kind: "LEAD_EVENTS",
    legalName: "Lead Events",
    foundedYear: null,
    targetSegment: "B2B_AND_B2C",
    lifecycleStatus: "ACTIVE",
    scaleTier: "STANDARD",
    scope: "Events management: sponsors, vendors, attendees, checklists and post-event follow-ups.",
    scopeAr: "إدارة الفعاليات: الرعاة والموردون والحضور وقوائم المهام ومتابعات ما بعد الفعالية.",
    slug: "lead-events",
    name: "Lead Events",
    nameAr: "ليد إيفنتس",
    tagline: "Events management",
    color: "#fbbf24",
    modules: ["events", "sponsors", "vendors", "attendees", "checklist"],
  },
  HIS: {
    kind: "HIS",
    legalName: "HIS Habib Institution Solutions",
    foundedYear: null,
    targetSegment: "B2B_AND_B2C",
    lifecycleStatus: "PRE_LAUNCH",
    scaleTier: "STANDARD",
    scope: "Consulting academy & courses focused on integrated identity and integrated administrative identity.",
    scopeAr: "أكاديمية استشارات ودورات متخصصة في الهوية المتكاملة / الهوية الإدارية المتكاملة.",
    slug: "his",
    name: "HIS",
    nameAr: "إتش آي إس — حبيب لحلول المؤسسات",
    tagline: "Integrated-identity consulting academy & courses · pre-launch",
    color: "#34d399",
    modules: ["accounts", "cohorts", "invoices"],
  },
  VIBES: {
    kind: "VIBES",
    legalName: "Vibes",
    foundedYear: null,
    targetSegment: "B2B",
    lifecycleStatus: "ACTIVE",
    scaleTier: "STANDARD",
    scope: "Marketing agency: client accounts, campaigns, monthly retainers and ROI / KPI tracking.",
    scopeAr: "وكالة تسويق: حسابات العملاء والحملات والاشتراكات الشهرية ومتابعة العائد ومؤشرات الأداء.",
    slug: "vibes",
    name: "Vibes",
    nameAr: "فايبز",
    tagline: "Marketing agency — campaigns & retainers",
    color: "#fb7185",
    modules: ["accounts", "campaigns", "retainers", "kpis", "invoices"],
  },
};

export function metaBySlug(slug: string): CompanyMeta | undefined {
  return Object.values(COMPANY_META).find((m) => m.slug === slug);
}

// ───────────── Normalizers shared by forms, the importer and the seed ─────────────

const flat = (v: unknown) =>
  String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, "")
    .replace(/[\s_\-/&+،,.]+/g, " ")
    .trim();

/** "B2B & B2C", "both", "كلاهما", "b2b_and_b2c" → B2B_AND_B2C. Returns null when unrecognised. */
export function normalizeSegment(v: unknown): TargetSegment | null {
  const s = flat(v);
  if (!s) return null;
  const compact = s.replace(/\s+/g, "");
  if (["b2b", "business", "corporate", "شركات", "مؤسسات", "قطاعالأعمال"].includes(compact)) return "B2B";
  if (["b2c", "consumer", "individual", "individuals", "retail", "أفراد", "افراد", "فردي"].includes(compact)) return "B2C";
  if (/^(b2bandb2c|b2bb2c|b2cb2b|b2bandc|both|mixed|hybrid|all|كلاهما|الاثنين|شركاتوأفراد|شركاتوافراد|أفرادوشركات)$/.test(compact)) return "B2B_AND_B2C";
  return null;
}

/** "pre-launch", "upcoming", "coming soon", "قريبا", "قيد الإطلاق" → PRE_LAUNCH; "active", "live", "نشط" → ACTIVE. */
export function normalizeLifecycle(v: unknown): LifecycleStatus | null {
  const s = flat(v).replace(/\s+/g, "");
  if (!s) return null;
  if (/^(prelaunch|upcoming|comingsoon|planned|notlaunched|soon|قريبا|قريباً|قيدالإطلاق|قيدالاطلاق|قبلالإطلاق|قبلالاطلاق|لميطلقبعد)$/.test(s)) return "PRE_LAUNCH";
  if (/^(active|live|launched|operating|running|نشط|فعال|قائم|يعمل)$/.test(s)) return "ACTIVE";
  return null;
}

export function normalizeScaleTier(v: unknown): ScaleTier | null {
  const s = flat(v).replace(/\s+/g, "");
  if (!s) return null;
  if (/^(largedb|large|largedatabase|bigdata|enterprise|كبير|قاعدةبياناتكبيرة)$/.test(s)) return "LARGE_DB";
  if (/^(standard|normal|small|default|عادي)$/.test(s)) return "STANDARD";
  return null;
}

/**
 * Founded year from a spreadsheet cell: 2017, "2017", "2017.0", "est. 2017", "تأسست 2017",
 * Arabic-Indic digits "٢٠١٧", a JS Date or an Excel date serial (e.g. 42736 = 2017-01-01).
 */
export function parseFoundedYear(v: unknown, now = new Date()): number | null {
  if (v === null || v === undefined || v === "") return null;
  const max = now.getUTCFullYear();
  const ok = (y: number) => (Number.isInteger(y) && y >= 1800 && y <= max ? y : NaN);
  // SheetJS builds date cells in local time, so read the local year (UTC could roll Jan 1 back a year).
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? NaN : ok(v.getFullYear());
  if (typeof v === "number") {
    if (Number.isInteger(v) && v >= 1800 && v <= 2200) return ok(v);
    if (v > 2200 && v < 2958466) return ok(new Date(Math.round((v - 25569) * 86400000)).getUTCFullYear()); // Excel serial
    return NaN;
  }
  const s = String(v)
    .trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  if (/^\d{4}(\.0+)?$/.test(s)) return ok(Number(s));
  const m = s.match(/(?:^|\D)(1[89]\d{2}|2[01]\d{2})(?:\D|$)/);
  return m ? ok(Number(m[1])) : NaN;
}

/** Whether a company targeting `company` may hold a record for `record` (B2B / B2C). */
export function segmentAllowed(company: TargetSegment, record: TargetSegment): boolean {
  return company === "B2B_AND_B2C" || company === record;
}
