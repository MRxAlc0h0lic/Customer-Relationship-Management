/* Idempotent seed: deterministic ids + upsert(update: {}) so re-running never duplicates rows
 * and never overwrites edits made through the app. Used by `npm run db:seed` and the test suite. */
import { PrismaClient, Prisma, type CompanyKind, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { COMPANY_KINDS, COMPANY_META, PROFILE_REVISION } from "../src/lib/companies";

const COMPANIES = COMPANY_KINDS.map((kind) => {
  const m = COMPANY_META[kind];
  return { kind: kind as CompanyKind, slug: m.slug, name: m.name, nameAr: m.nameAr, tagline: m.tagline, color: m.color };
});

/** Canonical metadata (founded year, target segment, lifecycle, scale tier, scope). */
function profileOf(kind: CompanyKind) {
  const m = COMPANY_META[kind];
  return {
    name: m.name,
    nameAr: m.nameAr,
    tagline: m.tagline,
    legalName: m.legalName,
    foundedYear: m.foundedYear,
    targetSegment: m.targetSegment,
    lifecycleStatus: m.lifecycleStatus,
    scaleTier: m.scaleTier,
    scope: m.scope,
    scopeAr: m.scopeAr,
    profileRevision: PROFILE_REVISION,
  };
}

const ROLE_ORDER: Role[] = ["COMPANY_ADMIN", "LEADER", "SALES", "ORGANIZER", "VIEWER"];
const ROLE_SLUG: Record<Role, string> = { COMPANY_ADMIN: "admin", LEADER: "leader", SALES: "sales", ORGANIZER: "organizer", VIEWER: "viewer" };

// [English, Arabic] staff names; 5 per company in ROLE_ORDER.
const STAFF: Record<CompanyKind, [string, string][]> = {
  PLAN_B: [["Hany Saleh", "هاني صالح"], ["Rania Adel", "رانيا عادل"], ["Omar Khaled", "عمر خالد"], ["Salma Fathy", "سلمى فتحي"], ["Tarek Nabil", "طارق نبيل"]],
  LEAD_ORG: [["Yasmine Hamdy", "ياسمين حمدي"], ["Mostafa Gamal", "مصطفى جمال"], ["Aya Samir", "آية سمير"], ["Karim Lotfy", "كريم لطفي"], ["Hoda Ibrahim", "هدى إبراهيم"]],
  PIXEL_STUDIO: [["Ziad Farouk", "زياد فاروق"], ["Nadine Wael", "نادين وائل"], ["Sherif Magdy", "شريف مجدي"], ["Laila Hassan", "ليلى حسن"], ["Adham Reda", "أدهم رضا"]],
  LEAD_EVENTS: [["Mai Ashraf", "مي أشرف"], ["Hossam Zaki", "حسام زكي"], ["Dina Mahmoud", "دينا محمود"], ["Amr Shawky", "عمرو شوقي"], ["Farida Kamal", "فريدة كمال"]],
  HIS: [["Walid Anwar", "وليد أنور"], ["Ingy Sobhy", "إنجي صبحي"], ["Bassem Youssef", "باسم يوسف"], ["Reem Tawfik", "ريم توفيق"], ["Sameh Fouad", "سامح فؤاد"]],
  VIBES: [["Nour Hesham", "نور هشام"], ["Youssef Atef", "يوسف عاطف"], ["Malak Sherif", "ملك شريف"], ["Ali Badr", "علي بدر"], ["Jana Osama", "جنى أسامة"]],
};

type Db = PrismaClient | Prisma.TransactionClient;
const day = 86400000;
const now = () => Date.now();
const d = (offsetDays: number) => new Date(now() + offsetDays * day);

async function up(db: Db, model: string, id: string, data: Record<string, unknown>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (db as any)[model].upsert({ where: { id }, create: { id, ...data }, update: {} });
}

export interface SeedResult {
  founderEmail: string;
  password: string;
  companies: Record<string, string>; // slug -> id
  users: Record<string, string>; // email -> id
}

export interface SeedAdmin {
  email: string;
  password: string;
  name?: string;
  nameAr?: string;
  /** Force a password change at first sign-in (use for any shared/initial password). */
  mustResetPassword?: boolean;
}

export async function seed(db: PrismaClient, opts: { password?: string; log?: boolean; planBBulkRows?: number; admin?: SeedAdmin | null; founders?: SeedAdmin[]; demoFounder?: boolean } = {}): Promise<SeedResult> {
  const password = opts.password ?? process.env.SEED_PASSWORD ?? "ControlTower#2026";
  const hash = await bcrypt.hash(password, 10);
  const log = (m: string) => opts.log && console.log(m);

  // ── Companies ──
  const companyIds: Record<string, string> = {};
  for (const c of COMPANIES) {
    const profile = profileOf(c.kind);
    const row = await db.company.upsert({ where: { kind: c.kind }, create: { ...c, ...profile }, update: {} });
    companyIds[c.slug] = row.id;
    // Existing databases receive a metadata change exactly once; later Founder edits are kept.
    if (row.profileRevision < PROFILE_REVISION) {
      await db.company.update({ where: { id: row.id }, data: profile });
      if (c.kind === "HIS") await upgradeHisSegments(db, row.id);
    }
  }
  const cid = (kind: CompanyKind) => companyIds[COMPANIES.find((c) => c.kind === kind)!.slug];
  log("companies ✓");

  // ── Users & memberships ──
  const users: Record<string, string> = {};
  const mkUser = async (email: string, name: string, nameAr: string, extra: Partial<Prisma.UserCreateInput> = {}) => {
    const u = await db.user.upsert({ where: { email }, create: { email, name, nameAr, passwordHash: hash, ...extra }, update: {} });
    users[email] = u.id;
    return u.id;
  };
  // Demo founder (dr@group.example). Skip it with demoFounder: false (SEED_DEMO_FOUNDER="false") when a
  // real founder account is configured; seeded records are then attributed to that account instead.
  const skipDemo = opts.demoFounder === false && !!opts.admin?.email && !!opts.admin.password;
  let founderEmail = "dr@group.example";
  if (!skipDemo) await mkUser(founderEmail, "Dr. Ahmed Mansour", "د. أحمد منصور", { systemRole: "FOUNDER_ADMIN" });

  // Super admin from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD (.env, never committed). Same powers as
  // the Founder: every company, no re-login when switching. Created once; later changes are kept.
  // Additional founder-level accounts (e.g. a co-founder) come from SEED_COFOUNDER_* the same way.
  // A newly created account is recorded in audit_logs as a system action.
  for (const a of [opts.admin, ...(opts.founders ?? [])]) {
    if (!a?.email || !a.password) continue;
    const email = a.email.trim().toLowerCase();
    const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
    const u = await db.user.upsert({
      where: { email },
      create: {
        email,
        name: a.name?.trim() || "Super Admin",
        nameAr: a.nameAr?.trim() || null,
        passwordHash: await bcrypt.hash(a.password, 12),
        systemRole: "FOUNDER_ADMIN",
        mustResetPassword: a.mustResetPassword ?? false,
      },
      update: {},
    });
    users[email] = u.id;
    if (!existing) {
      await db.auditLog.create({
        data: {
          actorId: null,
          action: "seed_founder",
          entity: "User",
          entityId: u.id,
          after: { email, name: u.name, nameAr: u.nameAr, systemRole: "FOUNDER_ADMIN", scope: "all companies", mustResetPassword: u.mustResetPassword },
        },
      });
    }
    log(`founder-level account ${email} ${existing ? "(already present, unchanged)" : "created"} ✓`);
  }
  if (skipDemo) founderEmail = opts.admin!.email.trim().toLowerCase();

  const staffId: Record<CompanyKind, Record<Role, string>> = {} as never;
  for (const c of COMPANIES) {
    staffId[c.kind] = {} as Record<Role, string>;
    for (const [i, role] of ROLE_ORDER.entries()) {
      const [en, ar] = STAFF[c.kind][i];
      const email = `${ROLE_SLUG[role]}.${c.slug}@group.example`;
      const uid = await mkUser(email, en, ar);
      staffId[c.kind][role] = uid;
      await db.userCompanyMembership.upsert({
        where: { userId_companyId: { userId: uid, companyId: companyIds[c.slug] } },
        create: { userId: uid, companyId: companyIds[c.slug], role, canViewContracts: role === "COMPANY_ADMIN" && c.kind === "PLAN_B" },
        update: {},
      });
    }
  }
  // A cross-company operator with different roles per company.
  const multi = await mkUser("sara.multi@group.example", "Sara Abdelrahman", "سارة عبد الرحمن");
  for (const [kind, role] of [["VIBES", "COMPANY_ADMIN"], ["PIXEL_STUDIO", "SALES"], ["PLAN_B", "VIEWER"]] as [CompanyKind, Role][]) {
    await db.userCompanyMembership.upsert({ where: { userId_companyId: { userId: multi, companyId: cid(kind) } }, create: { userId: multi, companyId: cid(kind), role }, update: {} });
  }
  // A suspended account and a member with paused operations, to demonstrate enforcement.
  const susp = await mkUser("suspended.user@group.example", "Hesham Morsy", "هشام مرسي", { isSuspended: true, suspendedReason: "Policy review" });
  await db.userCompanyMembership.upsert({ where: { userId_companyId: { userId: susp, companyId: cid("HIS") } }, create: { userId: susp, companyId: cid("HIS"), role: "SALES" }, update: {} });
  const paused = await mkUser("paused.sales@group.example", "Mariam Gaber", "مريم جابر");
  await db.userCompanyMembership.upsert({ where: { userId_companyId: { userId: paused, companyId: cid("LEAD_EVENTS") } }, create: { userId: paused, companyId: cid("LEAD_EVENTS"), role: "SALES", pausedOperations: true }, update: {} });
  log("users ✓");

  // ── Shared contacts (the cross-company graph) ──
  const contacts: { id: string; firstName: string; lastName: string; fullNameAr: string; email: string; phone: string; organization: string; jobTitle: string; city: string; tags: string[]; links: [CompanyKind, Prisma.CompanyContactCreateManyInput["relationship"]][] }[] = [
    { id: "seed_ct_mona", firstName: "Mona", lastName: "El-Sayed", fullNameAr: "منى السيد", email: "mona.elsayed@vodafone.example", phone: "+20 100 111 2233", organization: "Vodafone Egypt", jobTitle: "HR Director", city: "Cairo", tags: ["enterprise", "vip"], links: [["PLAN_B", "CLIENT"], ["LEAD_EVENTS", "SPONSOR"], ["VIBES", "CLIENT"]] },
    { id: "seed_ct_karim", firstName: "Karim", lastName: "Fawzy", fullNameAr: "كريم فوزي", email: "karim.fawzy@ahram.example", phone: "+20 122 456 7788", organization: "Al-Ahram", jobTitle: "Business Editor", city: "Cairo", tags: ["press"], links: [["PLAN_B", "MEDIA"], ["LEAD_ORG", "MEDIA"], ["LEAD_EVENTS", "MEDIA"], ["VIBES", "MEDIA"]] },
    { id: "seed_ct_ahmed", firstName: "Ahmed", lastName: "Shalaby", fullNameAr: "أحمد شلبي", email: "a.shalaby@cib.example", phone: "+20 111 222 3344", organization: "CIB", jobTitle: "L&D Manager", city: "Cairo", tags: ["banking"], links: [["PLAN_B", "CLIENT"], ["HIS", "LEAD"]] },
    { id: "seed_ct_nermeen", firstName: "Nermeen", lastName: "Halim", fullNameAr: "نرمين حليم", email: "nermeen@talabat.example", phone: "+20 109 876 5432", organization: "Talabat", jobTitle: "Brand Manager", city: "Cairo", tags: ["fmcg"], links: [["PIXEL_STUDIO", "CLIENT"], ["VIBES", "CLIENT"]] },
    { id: "seed_ct_hazem", firstName: "Hazem", lastName: "Abdallah", fullNameAr: "حازم عبد الله", email: "hazem@orange.example", phone: "+20 127 333 4455", organization: "Orange Egypt", jobTitle: "Sponsorship Lead", city: "Giza", tags: ["telecom"], links: [["LEAD_EVENTS", "SPONSOR"], ["PIXEL_STUDIO", "LEAD"]] },
    { id: "seed_ct_rana", firstName: "Rana", lastName: "Mostafa", fullNameAr: "رنا مصطفى", email: "rana.m@gmail.example", phone: "+20 101 555 6677", organization: "Freelance", jobTitle: "Growth Coach", city: "Alexandria", tags: ["affiliate"], links: [["LEAD_ORG", "AFFILIATE"]] },
    { id: "seed_ct_osama", firstName: "Osama", lastName: "Ragab", fullNameAr: "أسامة رجب", email: "osama@edu.example", phone: "+20 115 777 8899", organization: "Nile University", jobTitle: "Student", city: "Giza", tags: ["b2c"], links: [["LEAD_ORG", "STUDENT"], ["HIS", "LEAD"]] },
    { id: "seed_ct_heba", firstName: "Heba", lastName: "Galal", fullNameAr: "هبة جلال", email: "heba.galal@juhayna.example", phone: "+20 100 999 0011", organization: "Juhayna", jobTitle: "Marketing Director", city: "Cairo", tags: ["fmcg", "vip"], links: [["VIBES", "CLIENT"], ["PIXEL_STUDIO", "CLIENT"], ["LEAD_EVENTS", "LEAD"]] },
    { id: "seed_ct_tamer", firstName: "Tamer", lastName: "Said", fullNameAr: "تامر سعيد", email: "tamer@cairofest.example", phone: "+20 128 111 0000", organization: "Cairo Venues Co.", jobTitle: "Venue Manager", city: "New Cairo", tags: ["venue"], links: [["LEAD_EVENTS", "VENDOR"]] },
    { id: "seed_ct_dalia", firstName: "Dalia", lastName: "Naguib", fullNameAr: "داليا نجيب", email: "dalia@fawry.example", phone: "+20 106 222 1111", organization: "Fawry", jobTitle: "People Partner", city: "Smart Village", tags: ["fintech"], links: [["PLAN_B", "LEAD"], ["HIS", "CLIENT"]] },
    { id: "seed_ct_sherine", firstName: "Sherine", lastName: "Wahba", fullNameAr: "شيرين وهبة", email: "sherine@enterprise.example", phone: "+20 120 444 5555", organization: "Enterprise Mag", jobTitle: "Tech Reporter", city: "Cairo", tags: ["press"], links: [["PIXEL_STUDIO", "MEDIA"], ["HIS", "MEDIA"], ["LEAD_ORG", "MEDIA"]] },
    { id: "seed_ct_youssef", firstName: "Youssef", lastName: "Nasr", fullNameAr: "يوسف نصر", email: "youssef.nasr@outlook.example", phone: "+20 112 888 9999", organization: "—", jobTitle: "Prospective learner", city: "Sheikh Zayed", tags: ["b2c"], links: [["HIS", "CLIENT"]] },
  ];
  const founderId = users[founderEmail];
  for (const c of contacts) {
    const { links, ...data } = c;
    await up(db, "contact", c.id, { ...data, country: "Egypt", createdById: founderId });
    for (const [kind, relationship] of links) {
      const companyId = cid(kind);
      await db.companyContact.upsert({
        where: { companyId_contactId: { companyId, contactId: c.id } },
        create: { companyId, contactId: c.id, relationship, ownerId: staffId[kind].SALES },
        update: {},
      });
    }
  }
  const contactsOf = (kind: CompanyKind) => contacts.filter((c) => c.links.some(([k]) => k === kind)).map((c) => c.id);
  log("contacts ✓");

  // ── Custom fields (HIS is fully custom-field driven; others get a few) ──
  const cfs: [CompanyKind, string, string, string, "TEXT" | "NUMBER" | "DATE" | "SELECT" | "BOOLEAN", string[], boolean][] = [
    // Lead segment (B2B / B2C) is a built-in field now; HIS keeps its academy-specific fields.
    ["HIS", "leads", "interest_track", "Interest track", "SELECT", ["Integrated Identity", "Integrated Administrative Identity", "Consulting engagement"], true],
    ["HIS", "leads", "budget_range", "Budget range", "SELECT", ["< 50K", "50K–250K", "250K–1M", "> 1M"], false],
    ["HIS", "leads", "preferred_channel", "Preferred channel", "SELECT", ["Phone", "WhatsApp", "Email", "Visit"], false],
    ["HIS", "deals", "engagement_type", "Engagement type", "SELECT", ["Institutional consulting", "Course seats", "Executive program"], false],
    ["HIS", "deals", "contract_term_months", "Contract term (months)", "NUMBER", [], false],
    ["HIS", "contacts", "national_id_verified", "ID verified", "BOOLEAN", [], false],
    ["PLAN_B", "contacts", "training_needs", "Training needs", "TEXT", [], false],
    ["PLAN_B", "deals", "headcount", "Trainee headcount", "NUMBER", [], false],
    ["VIBES", "deals", "service_line", "Service line", "SELECT", ["Social", "Performance", "Branding", "Influencer"], false],
  ];
  for (const [i, [kind, entity, key, label, type, options, required]] of cfs.entries()) {
    await db.customFieldDef.upsert({
      where: { companyId_entity_key: { companyId: cid(kind), entity, key } },
      create: { companyId: cid(kind), entity, key, label, type, options, required, order: i },
      update: {},
    });
  }

  // ── Pipelines ──
  const PIPELINES: Record<CompanyKind, { name: string; stages: [string, number, "won" | "lost" | null][] }[]> = {
    PLAN_B: [{ name: "B2B Corporate Training", stages: [["Prospect", 10, null], ["Needs Analysis", 25, null], ["Proposal Sent", 50, null], ["Negotiation", 75, null], ["Contract Signed", 100, "won"], ["Lost", 0, "lost"]] }],
    LEAD_ORG: [{ name: "Partner & Bulk Enrollment", stages: [["New", 10, null], ["Demo Booked", 30, null], ["Trial", 60, null], ["Enrolled", 100, "won"], ["Lost", 0, "lost"]] }],
    PIXEL_STUDIO: [{ name: "Creative Projects", stages: [["Brief Received", 15, null], ["Quotation", 40, null], ["Pitch / Concept", 65, null], ["Approved", 100, "won"], ["Lost", 0, "lost"]] }],
    LEAD_EVENTS: [{ name: "Sponsorships & Bookings", stages: [["Lead", 10, null], ["Deck Sent", 30, null], ["Negotiation", 60, null], ["Confirmed", 100, "won"], ["Declined", 0, "lost"]] }],
    HIS: [
      { name: "Institutional consulting (B2B)", stages: [["Qualification", 15, null], ["Identity Assessment", 35, null], ["Proposal", 60, null], ["Closing", 85, null], ["Won", 100, "won"], ["Lost", 0, "lost"]] },
      { name: "Academy courses (B2C)", stages: [["Waitlist", 20, null], ["Consultation", 50, null], ["Seat Offer", 75, null], ["Enrolled", 100, "won"], ["Dropped", 0, "lost"]] },
    ],
    VIBES: [{ name: "Retainer Sales", stages: [["Discovery", 15, null], ["Strategy Pitch", 40, null], ["Proposal", 65, null], ["Signed", 100, "won"], ["Lost", 0, "lost"]] }],
  };
  const stagesOf: Record<CompanyKind, { pipelineId: string; stages: string[] }[]> = {} as never;
  const colors = ["#38bdf8", "#818cf8", "#a78bfa", "#f472b6", "#34d399", "#fb7185"];
  for (const c of COMPANIES) {
    stagesOf[c.kind] = [];
    for (const [pi, p] of PIPELINES[c.kind].entries()) {
      const pid = `seed_pl_${c.slug}_${pi}`;
      await up(db, "pipeline", pid, { companyId: companyIds[c.slug], name: p.name, isDefault: pi === 0 });
      const ids: string[] = [];
      for (const [si, [name, prob, flag]] of p.stages.entries()) {
        const sid = `${pid}_s${si}`;
        await up(db, "pipelineStage", sid, { pipelineId: pid, name, order: si, probability: prob, isWon: flag === "won", isLost: flag === "lost", color: flag === "won" ? "#34d399" : flag === "lost" ? "#fb7185" : colors[si % colors.length] });
        ids.push(sid);
      }
      stagesOf[c.kind].push({ pipelineId: pid, stages: ids });
    }
  }
  log("pipelines ✓");

  // ── Accounts (Plan B corporate accounts, Pixel/Vibes/HIS clients) ──
  type AccountSeed = [string, string, string, number | null, ("CORPORATE" | "INDIVIDUAL")?];
  const ACCOUNTS: Partial<Record<CompanyKind, AccountSeed[]>> = {
    PLAN_B: [["Vodafone Egypt", "فودافون مصر", "Telecom", 8000], ["CIB", "البنك التجاري الدولي", "Banking", 7000], ["Fawry", "فوري", "Fintech", 2500], ["Elsewedy Electric", "السويدي إليكتريك", "Industrial", 15000]],
    // Pixel Studio serves corporate accounts and individual clients (B2B + B2C).
    PIXEL_STUDIO: [["Talabat", "طلبات", "Food delivery", 3000], ["Juhayna", "جهينة", "FMCG", 6000], ["Orange Egypt", "أورنج مصر", "Telecom", 9000], ["Heba Galal", "هبة جلال", "Individual client — portrait & wedding", null, "INDIVIDUAL"]],
    HIS: [["Palm Hills Developments", "بالم هيلز للتعمير", "Real estate — institutional identity", 1200], ["Ministry Training Center", "مركز تدريب الوزارة", "Public sector", 900], ["Youssef Nasr", "يوسف نصر", "Individual learner", null, "INDIVIDUAL"]],
    VIBES: [["Juhayna", "جهينة", "FMCG", 6000], ["Talabat", "طلبات", "Food delivery", 3000], ["Vodafone Egypt", "فودافون مصر", "Telecom", 8000], ["Cairo Festival City", "كايرو فستيفال سيتي", "Retail", 1500]],
  };
  const accountIds: Partial<Record<CompanyKind, string[]>> = {};
  for (const [kind, list] of Object.entries(ACCOUNTS) as [CompanyKind, AccountSeed[]][]) {
    accountIds[kind] = [];
    for (const [i, [name, nameAr, industry, size, clientType = "CORPORATE"]] of list.entries()) {
      const id = `seed_acc_${kind}_${i}`;
      const website = clientType === "CORPORATE" ? `https://${name.toLowerCase().replace(/[^a-z]/g, "")}.example` : null;
      await up(db, "account", id, { companyId: cid(kind), name, nameAr, industry, size, clientType, website, ownerId: staffId[kind].SALES, createdById: staffId[kind].COMPANY_ADMIN });
      accountIds[kind]!.push(id);
    }
  }

  // ── Leads, deals, activities per company ──
  const DEALS: Record<CompanyKind, [string, number][]> = {
    PLAN_B: [["Vodafone — Leadership Academy 2027", 1_450_000], ["CIB — Sales Excellence Program", 820_000], ["Fawry — Middle Management Bootcamp", 360_000], ["Elsewedy — Safety & Compliance", 540_000], ["Orange — Customer Service Mastery", 290_000]],
    LEAD_ORG: [["Nile University — 200 seats Digital Marketing", 300_000], ["Bulk enrollment — AUC Alumni", 180_000], ["Corporate license — Fawry", 240_000], ["Partner tier upgrade — Alex hub", 75_000]],
    PIXEL_STUDIO: [["Talabat Ramadan TVC", 950_000], ["Juhayna brand refresh", 620_000], ["Orange product launch video", 410_000], ["Heba Galal — photo campaign", 120_000]],
    LEAD_EVENTS: [["Vodafone — Summit platinum sponsorship", 1_200_000], ["Orange — Youth Fest gold", 650_000], ["Juhayna — Family Day booking", 480_000], ["CIB — Annual gala", 900_000]],
    HIS: [["Palm Hills — integrated administrative identity program", 1_300_000], ["Ministry Training Center — identity consulting", 780_000], ["Youssef Nasr — Integrated Identity course seat", 18_000], ["Fawry — leadership identity workshop", 420_000]],
    VIBES: [["Juhayna — 12-month social retainer", 1_800_000], ["Talabat — performance marketing", 1_350_000], ["Cairo Festival City — Eid campaign", 420_000], ["Vodafone — influencer program", 960_000]],
  };
  const LEADS = ["Inbound website inquiry", "Referral from existing client", "LinkedIn outreach", "Exhibition contact", "WhatsApp campaign reply"];
  const SOURCES = ["Website", "Referral", "LinkedIn", "Exhibition", "WhatsApp"];
  for (const c of COMPANIES) {
    const k = c.kind;
    const companyId = companyIds[c.slug];
    const cs = contactsOf(k);
    const sales = staffId[k].SALES;
    for (let i = 0; i < 4; i++) {
      const cf = k === "HIS" ? { interest_track: ["Integrated Administrative Identity", "Integrated Identity", "Consulting engagement", "Integrated Identity"][i], budget_range: ["50K–250K", "250K–1M", "< 50K", "> 1M"][i], preferred_channel: ["WhatsApp", "Phone", "Email", "Visit"][i] } : {};
      const segment = c.kind === "PLAN_B" || c.kind === "VIBES" ? "B2B" : c.kind === "LEAD_ORG" ? "B2C" : i % 2 ? "B2C" : "B2B";
      await up(db, "lead", `seed_ld_${c.slug}_${i}`, {
        companyId, contactId: cs[i % cs.length] ?? null, title: `${LEADS[i]} — ${c.name}`, source: SOURCES[i], segment,
        status: (["NEW", "CONTACTED", "QUALIFIED", "UNQUALIFIED"] as const)[i], score: [20, 45, 80, 5][i], ownerId: sales, createdById: sales, customFields: cf,
      });
    }
    for (const [i, [title, value]] of DEALS[k].entries()) {
      const pl = stagesOf[k][k === "HIS" && i === 2 ? 1 : 0];
      const stageIdx = [0, 1, 2, pl.stages.length - 2, 3][i] ?? 0;
      const stageId = pl.stages[Math.min(stageIdx, pl.stages.length - 1)];
      const isWon = stageIdx === pl.stages.length - 2;
      const cf = k === "HIS" ? { engagement_type: i === 2 ? "Course seats" : "Institutional consulting", contract_term_months: 12 } : k === "PLAN_B" ? { headcount: 40 + i * 25 } : k === "VIBES" ? { service_line: ["Social", "Performance", "Branding", "Influencer"][i % 4] } : {};
      await up(db, "deal", `seed_dl_${c.slug}_${i}`, {
        companyId, pipelineId: pl.pipelineId, stageId, contactId: cs[i % cs.length] ?? null, accountId: accountIds[k]?.[i % (accountIds[k]?.length ?? 1)] ?? null,
        title, value, currency: "EGP", expectedCloseDate: d(10 + i * 12), status: isWon ? "WON" : "OPEN", ownerId: i % 2 ? staffId[k].LEADER : sales, createdById: sales, customFields: cf,
      });
    }
    const ACTS: [string, "TASK" | "CALL" | "MEETING" | "FOLLOW_UP" | "VISIT" | "NOTE", number, boolean][] = [
      ["Send revised proposal", "TASK", 2, false],
      ["Discovery call — decision makers", "CALL", -1, false],
      ["On-site visit with client team", "VISIT", 5, false],
      ["Follow up on signed contract copy", "FOLLOW_UP", -3, false],
      ["Quarterly business review", "MEETING", 14, false],
      ["Client prefers Arabic materials — متابعة باللغة العربية", "NOTE", -7, true],
    ];
    for (const [i, [subject, type, due, done]] of ACTS.entries()) {
      await up(db, "activity", `seed_ac_${c.slug}_${i}`, {
        companyId, type, subject, body: i === 5 ? "العميل يفضل المراسلات والمواد التدريبية باللغة العربية." : null, dueAt: d(due),
        status: done ? "DONE" : "OPEN", completedAt: done ? d(due) : null, contactId: cs[i % cs.length] ?? null,
        dealId: i < 4 ? `seed_dl_${c.slug}_${i}` : null, assigneeId: i % 2 ? staffId[k].ORGANIZER : sales, createdById: sales,
      });
    }

    // ── PR (all companies) ──
    const org = staffId[k].ORGANIZER;
    const admin = staffId[k].COMPANY_ADMIN;
    await up(db, "prCampaign", `seed_prc_${c.slug}_0`, { companyId, name: `${c.name} — 2027 Launch Story`, objective: "Position the brand as the market leader in its category; secure tier-1 business coverage.", status: "ACTIVE", approvalStatus: "APPROVED", approvedById: admin, approvedAt: d(-20), startDate: d(-20), endDate: d(40), budget: 150_000, pressKitUrl: `https://press.${c.slug}.example/kit`, ownerId: org, createdById: org });
    await up(db, "prCampaign", `seed_prc_${c.slug}_1`, { companyId, name: `${c.name} — Ramadan community initiative`, objective: "حملة مجتمعية خلال شهر رمضان", status: "DRAFT", approvalStatus: "PENDING", startDate: d(30), budget: 80_000, ownerId: org, createdById: org });
    const MEDIA: [string, string, string, number][] = [["Karim Fawzy", "Al-Ahram", "Business", 1], ["Sherine Wahba", "Enterprise", "Tech & startups", 1], ["Mahmoud Kassem", "Masrawy", "Lifestyle", 2]];
    for (const [i, [name, outlet, beat, tier]] of MEDIA.entries()) {
      await up(db, "prMediaContact", `seed_prm_${c.slug}_${i}`, { companyId, name, outlet, beat, tier, email: `${name.split(" ")[0].toLowerCase()}@${outlet.toLowerCase().replace(/[^a-z]/g, "")}.example`, contactId: i === 0 && cs.includes("seed_ct_karim") ? "seed_ct_karim" : i === 1 && cs.includes("seed_ct_sherine") ? "seed_ct_sherine" : null, createdById: org });
    }
    for (let i = 0; i < 3; i++) {
      await up(db, "prPitch", `seed_prp_${c.slug}_${i}`, { companyId, campaignId: `seed_prc_${c.slug}_0`, mediaContactId: `seed_prm_${c.slug}_${i}`, subject: [`Exclusive: ${c.name} growth numbers`, "Founder interview opportunity", "Behind the scenes feature"][i], body: "Hi — sharing an exclusive angle ahead of our announcement.", status: (["ACCEPTED", "SENT", "DRAFT"] as const)[i], approvalStatus: i < 2 ? "APPROVED" : "PENDING", sentAt: i < 2 ? d(-10 + i) : null, ownerId: org, createdById: org });
    }
    for (let i = 0; i < 2; i++) {
      await up(db, "prCoverage", `seed_prv_${c.slug}_${i}`, { companyId, campaignId: `seed_prc_${c.slug}_0`, mediaContactId: `seed_prm_${c.slug}_${i}`, outlet: MEDIA[i][1], headline: i ? `${c.name} يعلن عن خطة توسع جديدة` : `${c.name} doubles down on growth in 2027`, url: `https://news.example/${c.slug}-${i}`, publishedAt: d(-8 + i * 3), reach: [450_000, 120_000][i], sentiment: "POSITIVE", adValue: [85_000, 30_000][i], createdById: org });
    }
    await up(db, "prAsset", `seed_pra_${c.slug}_0`, { companyId, campaignId: `seed_prc_${c.slug}_0`, title: "2027 Press kit (EN/AR)", type: "PRESS_KIT", url: `https://press.${c.slug}.example/kit.zip`, createdById: org });
    await up(db, "prAsset", `seed_pra_${c.slug}_1`, { companyId, campaignId: `seed_prc_${c.slug}_0`, title: "Official press release", type: "PRESS_RELEASE", url: `https://press.${c.slug}.example/release.pdf`, createdById: org });

    // ── Contracts ──
    const [adminName] = STAFF[k][0];
    const [salesName] = STAFF[k][2];
    await up(db, "contract", `seed_con_${c.slug}_0`, { companyId, type: "EMPLOYEE", title: `Employment — ${adminName}`, partyName: adminName, userId: admin, startDate: d(-400), endDate: d(330), renewalDate: d(300), terms: "Full-time employment. 30 days notice. Annual review in Q1. Non-compete 12 months.", value: 85_000 * 12, status: "ACTIVE", documentUrl: `https://docs.example/${c.slug}/employment-admin.pdf`, createdById: founderId });
    await up(db, "contract", `seed_con_${c.slug}_1`, { companyId, type: "EMPLOYEE", title: `Employment — ${salesName}`, partyName: salesName, userId: staffId[k].SALES, startDate: d(-340), endDate: d(20), renewalDate: d(10), terms: "Full-time sales role with 5% commission on closed revenue. Renewal subject to KPI review.", value: 32_000 * 12, status: "ACTIVE", createdById: founderId });
    const third = ({ PLAN_B: ["PARTNER", "Certified trainer network — Elite Trainers"], LEAD_ORG: ["PARTNER", "Affiliate master agreement — Rana Mostafa"], PIXEL_STUDIO: ["VENDOR", "Equipment rental — CineGear Cairo"], LEAD_EVENTS: ["SPONSOR", "Summit 2027 sponsorship — Vodafone"], HIS: ["PARTNER", "Course content licensing — Identity Lab"], VIBES: ["PARTNER", "Influencer network agreement — Creators Hub"] } as const)[k];
    await up(db, "contract", `seed_con_${c.slug}_2`, { companyId, type: third[0], title: third[1], partyName: third[1].split(" — ")[1], startDate: d(-60), endDate: d(305), renewalDate: d(275), terms: "Scope, SLAs and payment terms per Annex A. Either party may terminate with 60 days written notice.", value: 450_000, status: "ACTIVE", createdById: founderId });
  }
  log("crm, pr, contracts ✓");

  // ── Plan B: cohorts & invoices ──
  const pb = cid("PLAN_B");
  const pbAcc = accountIds.PLAN_B!;
  const COHORTS: [string, string, number, number, number, "PLANNED" | "ACTIVE" | "COMPLETED"][] = [
    ["VOD-LA-01", "Leadership Academy", 0, 24, 22, "ACTIVE"],
    ["CIB-SE-03", "Sales Excellence", 1, 30, 30, "ACTIVE"],
    ["FWR-MM-01", "Middle Management Bootcamp", 2, 20, 12, "PLANNED"],
    ["ELS-HSE-02", "Health, Safety & Environment", 3, 40, 38, "COMPLETED"],
  ];
  for (const [i, [name, course, acc, seats, enrolled, status]] of COHORTS.entries()) {
    await up(db, "cohort", `seed_coh_${i}`, { companyId: pb, accountId: pbAcc[acc], name, course, startDate: d(-30 + i * 20), endDate: d(-30 + i * 20 + 45), seats, enrolled, location: ["Smart Village", "Nasr City HQ", "New Cairo", "6th of October"][i], trainer: ["Dr. Amal Zaki", "Eng. Fady Hanna", "Dr. Amal Zaki", "Mr. Sayed Omar"][i], status, ownerId: staffId.PLAN_B.ORGANIZER, createdById: staffId.PLAN_B.ORGANIZER });
  }
  for (let i = 0; i < 5; i++) {
    await up(db, "invoice", `seed_inv_pb_${i}`, { companyId: pb, accountId: pbAcc[i % pbAcc.length], dealId: i < 2 ? `seed_dl_plan-b_${i}` : null, number: `PB-2026-${String(101 + i)}`, issueDate: d(-60 + i * 12), dueDate: d(-30 + i * 12), amount: [480_000, 210_000, 120_000, 180_000, 95_000][i], status: (["PAID", "SENT", "OVERDUE", "DRAFT", "SENT"] as const)[i], paidAt: i === 0 ? d(-35) : null, createdById: staffId.PLAN_B.COMPANY_ADMIN });
  }

  // ── Lead Organization: affiliates tree, conversions & commissions ──
  const lo = cid("LEAD_ORG");
  const AFF: [string, string, "BRONZE" | "SILVER" | "GOLD" | "PLATINUM", number | null, number][] = [
    ["Rana Mostafa", "RANA10", "PLATINUM", null, 20],
    ["Mohamed Adel", "MADEL", "GOLD", 0, 15],
    ["Shahd Emad", "SHAHD", "SILVER", 1, 12],
    ["Khaled Wagdy", "KWAGDY", "BRONZE", 2, 10],
    ["Eman Saber", "EMAN5", "SILVER", 0, 12],
  ];
  for (const [i, [name, code, tier, parent, rate]] of AFF.entries()) {
    await up(db, "affiliate", `seed_aff_${i}`, { companyId: lo, name, code, tier, parentId: parent === null ? null : `seed_aff_${parent}`, commissionRate: rate, email: `${code.toLowerCase()}@affiliates.example`, contactId: i === 0 ? "seed_ct_rana" : null, status: "ACTIVE", createdById: staffId.LEAD_ORG.LEADER });
  }
  const UPLINE = [null, 5, 2];
  const CONV: [number, string, string, number][] = [[3, "Mahmoud Saad", "Digital Marketing Diploma", 4500], [2, "Nada Hossam", "Data Analysis with Python", 3800], [1, "Omar Tarek", "Freelancing Mastery", 2200], [3, "Salma Yehia", "UI/UX Bootcamp", 6000], [4, "Ibrahim Fathy", "Digital Marketing Diploma", 4500], [0, "Yara Nabil", "Leadership Online", 3000]];
  for (const [i, [aff, customer, course, amount]] of CONV.entries()) {
    const convId = `seed_conv_${i}`;
    const existing = await db.conversion.findUnique({ where: { id: convId } });
    await up(db, "conversion", convId, { companyId: lo, affiliateId: `seed_aff_${aff}`, customerName: customer, customerEmail: `${customer.split(" ")[0].toLowerCase()}@mail.example`, course, amount, convertedAt: d(-25 + i * 4), createdById: staffId.LEAD_ORG.SALES });
    if (!existing) {
      // walk up the referral tree exactly like the app's afterCreate hook
      let cur: number | null = aff;
      for (let level = 1; cur !== null && level <= 3; level++) {
        const r: number = level === 1 ? AFF[cur][4] : UPLINE[level - 1]!;
        await up(db, "commission", `seed_com_${i}_${level}`, { companyId: lo, affiliateId: `seed_aff_${cur}`, conversionId: convId, level, rate: r, amount: Math.round(amount * r) / 100, status: i < 2 ? "PAID" : "PENDING", paidAt: i < 2 ? d(-5) : null, createdById: staffId.LEAD_ORG.SALES });
        cur = AFF[cur][3];
      }
    }
  }

  // ── Pixel Studio: briefs, deliverables, revisions, milestones ──
  const px = cid("PIXEL_STUDIO");
  const pxAcc = accountIds.PIXEL_STUDIO!;
  const BRIEFS: [string, number, number, "IN_PROGRESS" | "IN_REVIEW" | "TODO" | "DELIVERED"][] = [["Talabat Ramadan TVC 60s", 0, 950_000, "IN_PROGRESS"], ["Juhayna packaging refresh", 1, 620_000, "IN_REVIEW"], ["Orange 5G launch teaser", 2, 410_000, "TODO"], ["Juhayna summer OOH", 1, 300_000, "DELIVERED"]];
  for (const [i, [title, acc, budget, status]] of BRIEFS.entries()) {
    await up(db, "creativeBrief", `seed_br_${i}`, { companyId: px, accountId: pxAcc[acc], title, description: "Objectives, audience, tone of voice and mandatories attached. الجمهور المستهدف: الشباب ٢٠-٣٥.", dueDate: d(10 + i * 10), budget, status, ownerId: staffId.PIXEL_STUDIO.LEADER, createdById: staffId.PIXEL_STUDIO.SALES });
    for (let j = 0; j < 2; j++) {
      const revs = i === 1 && j === 0 ? 2 : 0;
      await up(db, "deliverable", `seed_dv_${i}_${j}`, { companyId: px, briefId: `seed_br_${i}`, title: [["Storyboard", "Final edit 60s + cutdowns"], ["Pack design — 3 SKUs", "Print-ready files"], ["Teaser 15s", "Social adaptations"], ["Billboard 12x4", "Mall screens"]][i][j], format: ["PDF", "MP4", "AI", "PNG"][j + (i % 2)], status: revs ? "REVISION" : status === "DELIVERED" ? "DELIVERED" : j ? "TODO" : "IN_PROGRESS", revisionCount: revs, dueDate: d(5 + i * 10 + j * 5), assigneeId: staffId.PIXEL_STUDIO.ORGANIZER, createdById: staffId.PIXEL_STUDIO.LEADER });
      for (let r = 1; r <= revs; r++) {
        await up(db, "revision", `seed_rv_${i}_${j}_${r}`, { companyId: px, deliverableId: `seed_dv_${i}_${j}`, version: r, notes: r === 1 ? "Logo must be larger on the front face; use the new green." : "تعديل الخط العربي ليتماشى مع الهوية الجديدة", requestedBy: "Heba Galal (Juhayna)", createdById: staffId.PIXEL_STUDIO.SALES });
      }
    }
    for (let m = 0; m < 3; m++) {
      await up(db, "milestone", `seed_ms_${i}_${m}`, { companyId: px, briefId: `seed_br_${i}`, title: ["Concept approval (30%)", "Production complete (40%)", "Final delivery (30%)"][m], dueDate: d(i * 10 + m * 7), amount: Math.round(budget * [0.3, 0.4, 0.3][m]), status: status === "DELIVERED" ? "COMPLETED" : m === 0 && status !== "TODO" ? "COMPLETED" : "PLANNED", createdById: staffId.PIXEL_STUDIO.LEADER });
    }
  }

  // ── Lead Events: events, sponsors, vendors, attendees, checklist ──
  const le = cid("LEAD_EVENTS");
  const EVENTS: [string, string, string, number, number, number, "CONFIRMED" | "PLANNING" | "COMPLETED"][] = [
    ["Egypt Leadership Summit 2027", "Nile Ritz-Carlton", "Cairo", 25, 600, 2_500_000, "CONFIRMED"],
    ["Youth Fest — مهرجان الشباب", "Cairo Festival City", "New Cairo", 60, 3000, 1_800_000, "PLANNING"],
    ["HR Directors Roundtable", "Four Seasons Nile Plaza", "Cairo", -15, 80, 350_000, "COMPLETED"],
  ];
  const ATT = [["Ahmed Hassan", "VIP"], ["Mariam Zaki", "Standard"], ["Mohamed Salah", "Speaker"], ["Nour Adel", "Press"], ["Hana Tarek", "Standard"], ["Ziad Moataz", "Standard"]];
  for (const [i, [name, venue, city, offset, capacity, budget, status]] of EVENTS.entries()) {
    const eid = `seed_ev_${i}`;
    await up(db, "event", eid, { companyId: le, name, venue, city, startDate: d(offset), endDate: d(offset + 1), capacity, budget, status, ownerId: staffId.LEAD_EVENTS.LEADER, createdById: staffId.LEAD_EVENTS.COMPANY_ADMIN });
    const SP: [string, string, number, "CONFIRMED" | "PAID" | "PROSPECT", string | null][] = [["Vodafone Egypt", "Platinum", 1_200_000, "PAID", "seed_ct_mona"], ["Orange Egypt", "Gold", 650_000, "CONFIRMED", "seed_ct_hazem"], ["Juhayna", "Silver", 250_000, "PROSPECT", "seed_ct_heba"]];
    for (const [j, [sn, tier, amount, st, contactId]] of SP.entries()) {
      await up(db, "eventSponsor", `seed_sp_${i}_${j}`, { companyId: le, eventId: eid, name: sn, tier, amount: Math.round(amount / (i + 1)), status: i === 2 ? "PAID" : st, contactId, createdById: staffId.LEAD_EVENTS.SALES });
    }
    const VD: [string, string, number][] = [["Cairo Venues Co.", "Venue & catering", 600_000], ["SoundWave AV", "Audio-visual & stage", 220_000], ["PrintHub", "Branding & signage", 75_000]];
    for (const [j, [vn, service, cost]] of VD.entries()) {
      await up(db, "eventVendor", `seed_vd_${i}_${j}`, { companyId: le, eventId: eid, name: vn, service, cost: Math.round(cost / (i + 1)), status: i === 2 ? "PAID" : j === 0 ? "CONFIRMED" : "PROSPECT", createdById: staffId.LEAD_EVENTS.ORGANIZER });
    }
    for (const [j, [an, ticket]] of ATT.entries()) {
      await up(db, "eventAttendee", `seed_at_${i}_${j}`, { companyId: le, eventId: eid, name: an, email: `${an.split(" ")[0].toLowerCase()}.${i}${j}@guests.example`, ticketType: ticket, checkedInAt: i === 2 && j < 5 ? d(offset) : null, contactId: j === 0 && i === 0 ? "seed_ct_mona" : null, createdById: staffId.LEAD_EVENTS.ORGANIZER });
    }
    const CL: [string, "PRE_EVENT" | "EVENT_DAY" | "POST_EVENT", number][] = [["Confirm venue layout & catering headcount", "PRE_EVENT", -10], ["Send speaker briefing pack", "PRE_EVENT", -5], ["Registration desk & badge printing", "EVENT_DAY", 0], ["Send thank-you emails to sponsors", "POST_EVENT", 2], ["Share photos & post-event report — تقرير ما بعد الفعالية", "POST_EVENT", 7]];
    for (const [j, [title, phase, rel]] of CL.entries()) {
      const done = i === 2 || (phase === "PRE_EVENT" && j === 0);
      await up(db, "checklistItem", `seed_cl_${i}_${j}`, { companyId: le, eventId: eid, title, phase, dueAt: d(offset + rel), done, doneAt: done ? d(offset + rel) : null, assigneeId: staffId.LEAD_EVENTS.ORGANIZER, createdById: staffId.LEAD_EVENTS.LEADER });
    }
  }
  await up(db, "activity", "seed_ac_events_followup", { companyId: le, type: "FOLLOW_UP", subject: "Post-event follow-up: renew Vodafone for 2027 roundtable", eventId: "seed_ev_2", contactId: "seed_ct_mona", dueAt: d(3), status: "OPEN", assigneeId: staffId.LEAD_EVENTS.SALES, createdById: staffId.LEAD_EVENTS.LEADER });

  // ── Vibes: campaigns, KPIs, retainers, invoices ──
  const vb = cid("VIBES");
  const vbAcc = accountIds.VIBES!;
  const CAMP: [string, number, string, number, number, number, "ACTIVE" | "COMPLETED" | "PLANNED"][] = [
    ["Juhayna — Summer Refresh", 0, "Meta + TikTok", 600_000, 410_000, 1_250_000, "ACTIVE"],
    ["Talabat — Always-on performance", 1, "Google Ads", 900_000, 720_000, 2_600_000, "ACTIVE"],
    ["Vodafone — Creators program", 2, "Influencers", 450_000, 450_000, 980_000, "COMPLETED"],
    ["CFC — Eid Al-Adha mega sale", 3, "OOH + Social", 300_000, 0, 0, "PLANNED"],
  ];
  for (const [i, [name, acc, channel, budget, spend, revenue, status]] of CAMP.entries()) {
    await up(db, "marketingCampaign", `seed_mc_${i}`, { companyId: vb, accountId: vbAcc[acc], name, channel, budget, spend, revenue, startDate: d(-45 + i * 10), endDate: d(30 + i * 10), status, ownerId: staffId.VIBES.LEADER, createdById: staffId.VIBES.COMPANY_ADMIN });
    const KPI: [string, number, number][] = [["CTR %", 1.8, [2.3, 1.6, 2.9, 0][i]], ["CPA (EGP)", 120, [98, 135, 87, 0][i]], ["ROAS", 3, [3.05, 3.6, 2.2, 0][i]]];
    for (const [j, [metric, target, actual]] of KPI.entries()) {
      await up(db, "kpiRecord", `seed_kpi_${i}_${j}`, { companyId: vb, campaignId: `seed_mc_${i}`, metric, period: "2026-11", target, actual, createdById: staffId.VIBES.ORGANIZER });
    }
  }
  const RET: [string, number, number][] = [["Juhayna social media retainer", 0, 150_000], ["Talabat performance retainer", 1, 110_000], ["Vodafone community management", 2, 85_000]];
  for (const [i, [title, acc, fee]] of RET.entries()) {
    await up(db, "retainer", `seed_rt_${i}`, { companyId: vb, accountId: vbAcc[acc], title, monthlyFee: fee, startDate: d(-200 + i * 30), endDate: d(165 + i * 30), billingDay: [1, 5, 10][i], status: "ACTIVE", createdById: staffId.VIBES.COMPANY_ADMIN });
    await up(db, "invoice", `seed_inv_vb_${i}`, { companyId: vb, accountId: vbAcc[acc], number: `VB-2026-${String(301 + i)}`, issueDate: d(-20), dueDate: d(10), amount: fee, status: i === 0 ? "PAID" : "SENT", paidAt: i === 0 ? d(-3) : null, createdById: staffId.VIBES.COMPANY_ADMIN });
  }
  // HIS invoices
  for (let i = 0; i < 2; i++) {
    await up(db, "invoice", `seed_inv_his_${i}`, { companyId: cid("HIS"), accountId: accountIds.HIS![i], number: `HIS-2026-${String(51 + i)}`, issueDate: d(-15), dueDate: d(15), amount: [690_000, 230_000][i], status: "SENT", createdById: staffId.HIS.COMPANY_ADMIN });
  }
  // HIS academy (pre-launch): first course runs on the integrated identity tracks.
  const HIS_COURSES: [string, string, string, number, number][] = [
    ["HIS-II-01", "الهوية المتكاملة — Integrated Identity Foundation", "Dr. Habib", 45, 25],
    ["HIS-IAI-01", "الهوية الإدارية المتكاملة — Integrated Administrative Identity (Executive)", "Dr. Habib", 75, 16],
  ];
  for (const [i, [name, course, trainer, startIn, seats]] of HIS_COURSES.entries()) {
    await up(db, "cohort", `seed_coh_his_${i}`, { companyId: cid("HIS"), accountId: i === 1 ? accountIds.HIS![0] : null, name, course, startDate: d(startIn), endDate: d(startIn + 30), seats, enrolled: 0, location: "HIS Academy — New Cairo", trainer, status: "PLANNED", ownerId: staffId.HIS.ORGANIZER, createdById: staffId.HIS.COMPANY_ADMIN });
  }
  log("company modules ✓");

  if (opts.planBBulkRows && opts.planBBulkRows > 0) await seedPlanBBulk(db, cid("PLAN_B"), staffId.PLAN_B.SALES, opts.planBBulkRows, log);

  return { founderEmail, password, companies: companyIds, users };
}

/** One-time upgrade: HIS lead/deal "segment" custom fields become the built-in lead segment column. */
async function upgradeHisSegments(db: PrismaClient, companyId: string) {
  const leads = await db.lead.findMany({ where: { companyId }, select: { id: true, segment: true, customFields: true } });
  for (const l of leads) {
    const cf = { ...((l.customFields as Record<string, unknown>) ?? {}) };
    const seg = cf.segment;
    if (seg === undefined) continue;
    delete cf.segment;
    await db.lead.update({ where: { id: l.id }, data: { customFields: cf as Prisma.InputJsonValue, segment: l.segment ?? (seg === "B2C" ? "B2C" : seg === "B2B" ? "B2B" : null) } });
  }
  await db.customFieldDef.deleteMany({ where: { companyId, key: "segment", entity: { in: ["leads", "deals"] } } });
}

/**
 * Optional large-dataset fixture for Plan B (`SEED_PLAN_B_ROWS=50000 npm run db:seed`):
 * deterministic ids + createMany(skipDuplicates) keep it idempotent and fast.
 */
async function seedPlanBBulk(db: PrismaClient, companyId: string, ownerId: string, rows: number, log: (m: string) => void) {
  const SOURCES = ["Website", "Referral", "LinkedIn", "Exhibition", "WhatsApp", "Cold call"];
  const STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "UNQUALIFIED"] as const;
  const ORGS = ["Vodafone", "CIB", "Fawry", "Elsewedy", "Orange", "Banque Misr", "QNB", "Edita", "Juhayna", "Telecom Egypt"];
  for (let start = 0; start < rows; start += 1000) {
    const batch = Array.from({ length: Math.min(1000, rows - start) }, (_, j) => {
      const n = start + j;
      return {
        id: `seed_bulk_pb_ld_${n}`,
        companyId,
        title: `${ORGS[n % ORGS.length]} — training need #${n} / احتياج تدريبي`,
        source: SOURCES[n % SOURCES.length],
        segment: "B2B" as const,
        status: STATUSES[n % STATUSES.length],
        score: n % 100,
        ownerId,
        createdById: ownerId,
        createdAt: new Date(Date.UTC(2017, 0, 1) + (n % 3650) * 86400000),
      };
    });
    await db.lead.createMany({ data: batch, skipDuplicates: true });
  }
  log(`plan b bulk: ${rows} leads ✓`);
}
