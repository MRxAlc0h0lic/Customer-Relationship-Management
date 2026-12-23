// Declarative definitions of every tenant-scoped resource. Shared by:
//  - the server (zod validation, tenant/ref checks, CRUD, import/export) in src/server/services/resource.ts
//  - the UI (tables, forms, import mapping) in src/components/resource-table.tsx
// Keep this file free of server-only imports.
import type { CompanyKind } from "./companies";
import type { PermissionGroup } from "./rbac";

export type FieldType =
  | "text"
  | "textarea"
  | "email"
  | "url"
  | "int"
  | "money"
  | "percent"
  | "date"
  | "datetime"
  | "boolean"
  | "select"
  | "tags"
  | "ref"
  | "user";

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  /** For type "ref": the resource key the id must belong to (always same company). */
  ref?: string;
  /** Show as a column in tables. */
  list?: boolean;
  /** Not editable through forms / imports (system-managed). */
  readOnly?: boolean;
  /** Hidden from forms (still returned). */
  hidden?: boolean;
  /** Alternative header names recognised by the importer's auto-detection. */
  aliases?: string[];
  default?: string | number | boolean;
}

export interface ResourceDef {
  key: string;
  /** Prisma delegate name (camelCase model). */
  model: string;
  label: string;
  labelAr: string;
  singular: string;
  group: PermissionGroup;
  kinds: "ALL" | CompanyKind[];
  titleField: string;
  fields: FieldDef[];
  /** Field that identifies the record owner for ownership-scoped roles. */
  ownerFields?: string[];
  /** Supports founder freeze/resume of the record. */
  freezable?: boolean;
  /** Supports per-company custom field definitions. */
  customFields?: boolean;
  searchFields: string[];
  importable?: boolean;
  orderBy?: Record<string, "asc" | "desc">;
}

const s = (...v: string[]) => v;

export const RESOURCES: Record<string, ResourceDef> = {
  // ── Shared CRM ──────────────────────────────────────────────
  leads: {
    key: "leads",
    model: "lead",
    label: "Leads",
    labelAr: "العملاء المحتملون",
    singular: "Lead",
    group: "crm",
    kinds: "ALL",
    titleField: "title",
    ownerFields: ["ownerId", "createdById"],
    customFields: true,
    importable: true,
    searchFields: ["title", "source"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true, aliases: ["lead", "name", "lead name", "العنوان", "الاسم"] },
      { name: "contactId", label: "Contact", type: "ref", ref: "contacts", list: true },
      { name: "source", label: "Source", type: "text", list: true, aliases: ["channel", "المصدر"] },
      { name: "status", label: "Status", type: "select", options: s("NEW", "CONTACTED", "QUALIFIED", "UNQUALIFIED", "CONVERTED"), list: true, default: "NEW", aliases: ["الحالة"] },
      { name: "segment", label: "Segment", type: "select", options: s("B2B", "B2C"), list: true, aliases: ["target segment", "customer type", "client type", "b2b/b2c", "الشريحة", "نوع العميل"] },
      { name: "score", label: "Score", type: "int", list: true, default: 0 },
      { name: "ownerId", label: "Owner", type: "user", list: true },
      { name: "convertedDealId", label: "Converted deal", type: "text", readOnly: true, hidden: true },
    ],
  },
  deals: {
    key: "deals",
    model: "deal",
    label: "Deals",
    labelAr: "الصفقات",
    singular: "Deal",
    group: "crm",
    kinds: "ALL",
    titleField: "title",
    ownerFields: ["ownerId", "createdById"],
    freezable: true,
    customFields: true,
    importable: true,
    searchFields: ["title"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true, aliases: ["deal", "name", "الصفقة"] },
      { name: "pipelineId", label: "Pipeline", type: "ref", ref: "pipelines" },
      { name: "stageId", label: "Stage", type: "ref", ref: "stages", list: true },
      { name: "contactId", label: "Contact", type: "ref", ref: "contacts", list: true },
      { name: "accountId", label: "Account", type: "ref", ref: "accounts" },
      { name: "value", label: "Value", type: "money", list: true, default: 0, aliases: ["amount", "القيمة"] },
      { name: "currency", label: "Currency", type: "text", default: "EGP" },
      { name: "expectedCloseDate", label: "Expected close", type: "date", list: true },
      { name: "status", label: "Status", type: "select", options: s("OPEN", "WON", "LOST"), list: true, readOnly: true },
      { name: "ownerId", label: "Owner", type: "user", list: true },
    ],
  },
  activities: {
    key: "activities",
    model: "activity",
    label: "Tasks & Activities",
    labelAr: "المهام والأنشطة",
    singular: "Activity",
    group: "activity",
    kinds: "ALL",
    titleField: "subject",
    ownerFields: ["assigneeId", "createdById"],
    importable: true,
    searchFields: ["subject", "body"],
    orderBy: { dueAt: "asc" },
    fields: [
      { name: "subject", label: "Subject", type: "text", required: true, list: true, aliases: ["task", "title", "الموضوع"] },
      { name: "type", label: "Type", type: "select", options: s("TASK", "NOTE", "CALL", "MEETING", "EMAIL", "FOLLOW_UP", "VISIT", "CHECK_IN"), default: "TASK", list: true },
      { name: "status", label: "Status", type: "select", options: s("OPEN", "DONE", "CANCELLED"), default: "OPEN", list: true },
      { name: "priority", label: "Priority", type: "select", options: s("LOW", "MEDIUM", "HIGH", "URGENT"), default: "MEDIUM", list: true, aliases: ["الأولوية"] },
      { name: "dueAt", label: "Due", type: "datetime", list: true },
      { name: "body", label: "Notes", type: "textarea" },
      { name: "contactId", label: "Contact", type: "ref", ref: "contacts" },
      { name: "dealId", label: "Deal", type: "ref", ref: "deals" },
      { name: "leadId", label: "Lead", type: "ref", ref: "leads" },
      { name: "eventId", label: "Event", type: "ref", ref: "events" },
      { name: "contractId", label: "Contract", type: "ref", ref: "contracts" },
      { name: "assigneeId", label: "Assignee", type: "user", list: true },
      { name: "completedAt", label: "Completed", type: "datetime", readOnly: true },
    ],
  },
  accounts: {
    key: "accounts",
    model: "account",
    label: "Accounts",
    labelAr: "الحسابات",
    singular: "Account",
    group: "crm",
    kinds: ["PLAN_B", "PIXEL_STUDIO", "HIS", "VIBES"],
    titleField: "name",
    ownerFields: ["ownerId", "createdById"],
    importable: true,
    searchFields: ["name", "nameAr", "industry"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true, aliases: ["company", "account", "الشركة"] },
      { name: "nameAr", label: "Arabic name", type: "text", list: true, aliases: ["الاسم بالعربي"] },
      { name: "industry", label: "Industry", type: "text", list: true, aliases: ["sector", "القطاع"] },
      { name: "website", label: "Website", type: "url" },
      { name: "clientType", label: "Client type", type: "select", options: s("CORPORATE", "INDIVIDUAL"), default: "CORPORATE", list: true, aliases: ["type", "account type", "segment", "corporate/individual", "نوع العميل", "نوع الحساب"] },
      { name: "size", label: "Employees", type: "int", list: true },
      { name: "contactId", label: "Primary contact", type: "ref", ref: "contacts" },
      { name: "status", label: "Status", type: "select", options: s("PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"), default: "ACTIVE", list: true },
      { name: "ownerId", label: "Account manager", type: "user", list: true },
    ],
  },

  // ── PR (all companies) ─────────────────────────────────────
  "pr-campaigns": {
    key: "pr-campaigns",
    model: "prCampaign",
    label: "PR Campaigns",
    labelAr: "حملات العلاقات العامة",
    singular: "PR Campaign",
    group: "pr",
    kinds: "ALL",
    titleField: "name",
    ownerFields: ["ownerId", "createdById"],
    freezable: true,
    importable: true,
    searchFields: ["name", "objective"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true },
      { name: "objective", label: "Objective", type: "textarea" },
      { name: "status", label: "Status", type: "select", options: s("DRAFT", "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"), default: "DRAFT", list: true },
      { name: "approvalStatus", label: "Approval", type: "select", options: s("PENDING", "APPROVED", "REJECTED"), list: true, readOnly: true },
      { name: "startDate", label: "Start", type: "date", list: true },
      { name: "endDate", label: "End", type: "date" },
      { name: "budget", label: "Budget", type: "money", list: true, default: 0 },
      { name: "pressKitUrl", label: "Press kit URL", type: "url" },
      { name: "ownerId", label: "Owner", type: "user", list: true },
    ],
  },
  "pr-media": {
    key: "pr-media",
    model: "prMediaContact",
    label: "Media Contacts",
    labelAr: "جهات الإعلام",
    singular: "Media Contact",
    group: "pr",
    kinds: "ALL",
    titleField: "name",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["name", "outlet", "beat", "email"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true, aliases: ["journalist", "الاسم"] },
      { name: "outlet", label: "Outlet", type: "text", required: true, list: true, aliases: ["publication", "media", "الوسيلة"] },
      { name: "beat", label: "Beat", type: "text", list: true },
      { name: "email", label: "Email", type: "email", list: true },
      { name: "phone", label: "Phone", type: "text" },
      { name: "tier", label: "Tier (1-3)", type: "int", default: 2, list: true },
      { name: "contactId", label: "Linked contact", type: "ref", ref: "contacts" },
    ],
  },
  "pr-pitches": {
    key: "pr-pitches",
    model: "prPitch",
    label: "Pitches",
    labelAr: "العروض الصحفية",
    singular: "Pitch",
    group: "pr",
    kinds: "ALL",
    titleField: "subject",
    ownerFields: ["ownerId", "createdById"],
    searchFields: ["subject"],
    fields: [
      { name: "subject", label: "Subject", type: "text", required: true, list: true },
      { name: "campaignId", label: "Campaign", type: "ref", ref: "pr-campaigns", required: true, list: true },
      { name: "mediaContactId", label: "Media contact", type: "ref", ref: "pr-media", required: true, list: true },
      { name: "body", label: "Pitch body", type: "textarea" },
      { name: "status", label: "Status", type: "select", options: s("DRAFT", "SENT", "FOLLOWED_UP", "ACCEPTED", "DECLINED"), default: "DRAFT", list: true },
      { name: "approvalStatus", label: "Approval", type: "select", options: s("PENDING", "APPROVED", "REJECTED"), list: true, readOnly: true },
      { name: "sentAt", label: "Sent at", type: "datetime", readOnly: true },
      { name: "ownerId", label: "Owner", type: "user" },
    ],
  },
  "pr-coverage": {
    key: "pr-coverage",
    model: "prCoverage",
    label: "Coverage",
    labelAr: "التغطية الإعلامية",
    singular: "Coverage item",
    group: "pr",
    kinds: "ALL",
    titleField: "headline",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["headline", "outlet"],
    orderBy: { publishedAt: "desc" },
    fields: [
      { name: "headline", label: "Headline", type: "text", required: true, list: true },
      { name: "outlet", label: "Outlet", type: "text", required: true, list: true },
      { name: "campaignId", label: "Campaign", type: "ref", ref: "pr-campaigns", required: true, list: true },
      { name: "mediaContactId", label: "Journalist", type: "ref", ref: "pr-media" },
      { name: "url", label: "URL", type: "url" },
      { name: "publishedAt", label: "Published", type: "date", list: true },
      { name: "reach", label: "Reach", type: "int", default: 0, list: true },
      { name: "sentiment", label: "Sentiment", type: "select", options: s("POSITIVE", "NEUTRAL", "NEGATIVE"), default: "NEUTRAL", list: true },
      { name: "adValue", label: "Ad value equivalent", type: "money", default: 0 },
    ],
  },
  "pr-assets": {
    key: "pr-assets",
    model: "prAsset",
    label: "Press Kits & Links",
    labelAr: "الملفات الصحفية",
    singular: "Press asset",
    group: "pr",
    kinds: "ALL",
    titleField: "title",
    ownerFields: ["createdById"],
    searchFields: ["title", "url"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true },
      { name: "type", label: "Type", type: "select", options: s("PRESS_KIT", "PRESS_RELEASE", "MEDIA_LINK", "PHOTO", "VIDEO"), default: "PRESS_KIT", list: true },
      { name: "url", label: "URL", type: "url", required: true, list: true },
      { name: "campaignId", label: "Campaign", type: "ref", ref: "pr-campaigns", list: true },
    ],
  },

  // ── Contracts / HR / partners ───────────────────────────────
  contracts: {
    key: "contracts",
    model: "contract",
    label: "Contracts",
    labelAr: "العقود",
    singular: "Contract",
    group: "contracts",
    kinds: "ALL",
    titleField: "title",
    importable: true,
    searchFields: ["title", "partyName", "terms"],
    orderBy: { renewalDate: "asc" },
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true },
      { name: "type", label: "Type", type: "select", options: s("EMPLOYEE", "PARTNER", "VENDOR", "SPONSOR"), required: true, list: true },
      { name: "partyName", label: "Party", type: "text", required: true, list: true, aliases: ["name", "employee", "partner", "الطرف"] },
      { name: "userId", label: "Linked user", type: "user" },
      { name: "contactId", label: "Linked contact", type: "ref", ref: "contacts" },
      { name: "startDate", label: "Start date", type: "date", required: true, list: true },
      { name: "endDate", label: "End date", type: "date", list: true },
      { name: "renewalDate", label: "Renewal date", type: "date", list: true },
      { name: "terms", label: "Terms", type: "textarea", required: true },
      { name: "value", label: "Value", type: "money", default: 0, list: true },
      { name: "currency", label: "Currency", type: "text", default: "EGP" },
      { name: "status", label: "Status", type: "select", options: s("DRAFT", "ACTIVE", "SUSPENDED", "TERMINATED", "EXPIRED", "RENEWED"), default: "DRAFT", list: true },
      { name: "documentUrl", label: "Document URL", type: "url" },
      { name: "terminatedAt", label: "Terminated at", type: "datetime", readOnly: true },
      { name: "terminationReason", label: "Termination reason", type: "textarea", readOnly: true },
    ],
  },

  // ── Plan B ──────────────────────────────────────────────────
  cohorts: {
    key: "cohorts",
    model: "cohort",
    label: "Cohorts",
    labelAr: "الدفعات التدريبية",
    singular: "Cohort",
    group: "ops",
    // Plan B corporate cohorts; HIS academy course runs.
    kinds: ["PLAN_B", "HIS"],
    titleField: "name",
    ownerFields: ["ownerId", "createdById"],
    freezable: true,
    importable: true,
    searchFields: ["name", "course", "trainer"],
    orderBy: { startDate: "asc" },
    fields: [
      { name: "name", label: "Cohort", type: "text", required: true, list: true },
      { name: "course", label: "Course", type: "text", required: true, list: true, aliases: ["الدورة"] },
      { name: "accountId", label: "Corporate account", type: "ref", ref: "accounts", list: true },
      { name: "startDate", label: "Start", type: "date", required: true, list: true },
      { name: "endDate", label: "End", type: "date" },
      { name: "seats", label: "Seats", type: "int", default: 20, list: true },
      { name: "enrolled", label: "Enrolled", type: "int", default: 0, list: true },
      { name: "location", label: "Location", type: "text" },
      { name: "trainer", label: "Trainer", type: "text", list: true },
      { name: "status", label: "Status", type: "select", options: s("PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"), default: "PLANNED", list: true },
      { name: "ownerId", label: "Coordinator", type: "user" },
    ],
  },
  invoices: {
    key: "invoices",
    model: "invoice",
    label: "Invoices",
    labelAr: "الفواتير",
    singular: "Invoice",
    group: "finance",
    kinds: ["PLAN_B", "HIS", "VIBES"],
    titleField: "number",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["number"],
    orderBy: { dueDate: "asc" },
    fields: [
      { name: "number", label: "Number", type: "text", required: true, list: true, aliases: ["invoice", "invoice no", "رقم الفاتورة"] },
      { name: "accountId", label: "Account", type: "ref", ref: "accounts", list: true },
      { name: "dealId", label: "Deal", type: "ref", ref: "deals" },
      { name: "issueDate", label: "Issued", type: "date", required: true, list: true },
      { name: "dueDate", label: "Due", type: "date", required: true, list: true },
      { name: "amount", label: "Amount", type: "money", required: true, list: true },
      { name: "currency", label: "Currency", type: "text", default: "EGP" },
      { name: "status", label: "Status", type: "select", options: s("DRAFT", "SENT", "PAID", "OVERDUE", "VOID"), default: "DRAFT", list: true },
      { name: "paidAt", label: "Paid at", type: "datetime", readOnly: true },
    ],
  },

  // ── Lead Organization ───────────────────────────────────────
  affiliates: {
    key: "affiliates",
    model: "affiliate",
    label: "Affiliates & Partners",
    labelAr: "الشركاء والمسوقون",
    singular: "Affiliate",
    group: "ops",
    kinds: ["LEAD_ORG"],
    titleField: "name",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["name", "code", "email"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true },
      { name: "code", label: "Referral code", type: "text", required: true, list: true },
      { name: "email", label: "Email", type: "email", list: true },
      { name: "tier", label: "Tier", type: "select", options: s("BRONZE", "SILVER", "GOLD", "PLATINUM"), default: "BRONZE", list: true },
      { name: "parentId", label: "Referred by (upline)", type: "ref", ref: "affiliates", list: true },
      { name: "commissionRate", label: "Commission %", type: "percent", default: 10, list: true },
      { name: "contactId", label: "Linked contact", type: "ref", ref: "contacts" },
      { name: "status", label: "Status", type: "select", options: s("PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"), default: "ACTIVE", list: true },
    ],
  },
  conversions: {
    key: "conversions",
    model: "conversion",
    label: "Conversions",
    labelAr: "التحويلات",
    singular: "Conversion",
    group: "ops",
    kinds: ["LEAD_ORG"],
    titleField: "customerName",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["customerName", "course", "customerEmail"],
    orderBy: { convertedAt: "desc" },
    fields: [
      { name: "customerName", label: "Customer", type: "text", required: true, list: true },
      { name: "customerEmail", label: "Customer email", type: "email" },
      { name: "affiliateId", label: "Affiliate", type: "ref", ref: "affiliates", required: true, list: true },
      { name: "course", label: "Course", type: "text", required: true, list: true },
      { name: "amount", label: "Amount", type: "money", required: true, list: true },
      { name: "currency", label: "Currency", type: "text", default: "EGP" },
      { name: "convertedAt", label: "Converted at", type: "datetime", list: true },
    ],
  },
  commissions: {
    key: "commissions",
    model: "commission",
    label: "Commissions",
    labelAr: "العمولات",
    singular: "Commission",
    group: "finance",
    kinds: ["LEAD_ORG"],
    titleField: "id",
    ownerFields: ["createdById"],
    searchFields: [],
    fields: [
      { name: "affiliateId", label: "Affiliate", type: "ref", ref: "affiliates", required: true, list: true },
      { name: "conversionId", label: "Conversion", type: "ref", ref: "conversions", list: true },
      { name: "level", label: "Referral level", type: "int", default: 1, list: true },
      { name: "rate", label: "Rate %", type: "percent", required: true, list: true },
      { name: "amount", label: "Amount", type: "money", required: true, list: true },
      { name: "status", label: "Status", type: "select", options: s("PENDING", "APPROVED", "PAID", "REJECTED"), default: "PENDING", list: true },
      { name: "paidAt", label: "Paid at", type: "datetime", readOnly: true },
    ],
  },

  // ── Pixel Studio ────────────────────────────────────────────
  briefs: {
    key: "briefs",
    model: "creativeBrief",
    label: "Creative Briefs",
    labelAr: "الموجزات الإبداعية",
    singular: "Brief",
    group: "ops",
    kinds: ["PIXEL_STUDIO"],
    titleField: "title",
    ownerFields: ["ownerId", "createdById"],
    freezable: true,
    importable: true,
    searchFields: ["title", "description"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true },
      { name: "accountId", label: "Client", type: "ref", ref: "accounts", list: true },
      { name: "description", label: "Brief", type: "textarea" },
      { name: "dueDate", label: "Due", type: "date", list: true },
      { name: "budget", label: "Budget", type: "money", default: 0, list: true },
      { name: "status", label: "Status", type: "select", options: s("TODO", "IN_PROGRESS", "IN_REVIEW", "REVISION", "APPROVED", "DELIVERED"), default: "TODO", list: true },
      { name: "ownerId", label: "Producer", type: "user", list: true },
    ],
  },
  deliverables: {
    key: "deliverables",
    model: "deliverable",
    label: "Deliverables",
    labelAr: "المخرجات",
    singular: "Deliverable",
    group: "ops",
    kinds: ["PIXEL_STUDIO"],
    titleField: "title",
    ownerFields: ["assigneeId", "createdById"],
    importable: true,
    searchFields: ["title", "format"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true },
      { name: "briefId", label: "Brief", type: "ref", ref: "briefs", required: true, list: true },
      { name: "format", label: "Format", type: "text", list: true },
      { name: "status", label: "Status", type: "select", options: s("TODO", "IN_PROGRESS", "IN_REVIEW", "REVISION", "APPROVED", "DELIVERED"), default: "TODO", list: true },
      { name: "revisionCount", label: "Revisions", type: "int", readOnly: true, list: true },
      { name: "url", label: "File URL", type: "url" },
      { name: "dueDate", label: "Due", type: "date", list: true },
      { name: "assigneeId", label: "Assignee", type: "user", list: true },
    ],
  },
  revisions: {
    key: "revisions",
    model: "revision",
    label: "Revisions",
    labelAr: "التعديلات",
    singular: "Revision",
    group: "ops",
    kinds: ["PIXEL_STUDIO"],
    titleField: "notes",
    ownerFields: ["createdById"],
    searchFields: ["notes", "requestedBy"],
    orderBy: { createdAt: "desc" },
    fields: [
      { name: "deliverableId", label: "Deliverable", type: "ref", ref: "deliverables", required: true, list: true },
      { name: "version", label: "Version", type: "int", readOnly: true, list: true },
      { name: "notes", label: "Requested changes", type: "textarea", required: true, list: true },
      { name: "requestedBy", label: "Requested by", type: "text", list: true },
    ],
  },
  milestones: {
    key: "milestones",
    model: "milestone",
    label: "Milestones",
    labelAr: "المراحل",
    singular: "Milestone",
    group: "ops",
    kinds: ["PIXEL_STUDIO"],
    titleField: "title",
    ownerFields: ["createdById"],
    searchFields: ["title"],
    orderBy: { dueDate: "asc" },
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true },
      { name: "briefId", label: "Brief", type: "ref", ref: "briefs", required: true, list: true },
      { name: "dueDate", label: "Due", type: "date", list: true },
      { name: "amount", label: "Billing amount", type: "money", default: 0, list: true },
      { name: "status", label: "Status", type: "select", options: s("PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"), default: "PLANNED", list: true },
    ],
  },

  // ── Lead Events ─────────────────────────────────────────────
  events: {
    key: "events",
    model: "event",
    label: "Events",
    labelAr: "الفعاليات",
    singular: "Event",
    group: "ops",
    kinds: ["LEAD_EVENTS"],
    titleField: "name",
    ownerFields: ["ownerId", "createdById"],
    freezable: true,
    importable: true,
    searchFields: ["name", "venue", "city"],
    orderBy: { startDate: "asc" },
    fields: [
      { name: "name", label: "Event", type: "text", required: true, list: true },
      { name: "venue", label: "Venue", type: "text", list: true },
      { name: "city", label: "City", type: "text", list: true },
      { name: "startDate", label: "Start", type: "datetime", required: true, list: true },
      { name: "endDate", label: "End", type: "datetime" },
      { name: "capacity", label: "Capacity", type: "int", default: 100, list: true },
      { name: "budget", label: "Budget", type: "money", default: 0, list: true },
      { name: "status", label: "Status", type: "select", options: s("PLANNING", "CONFIRMED", "LIVE", "COMPLETED", "CANCELLED"), default: "PLANNING", list: true },
      { name: "ownerId", label: "Event lead", type: "user" },
    ],
  },
  sponsors: {
    key: "sponsors",
    model: "eventSponsor",
    label: "Sponsors",
    labelAr: "الرعاة",
    singular: "Sponsor",
    group: "ops",
    kinds: ["LEAD_EVENTS"],
    titleField: "name",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["name", "tier"],
    fields: [
      { name: "name", label: "Sponsor", type: "text", required: true, list: true },
      { name: "eventId", label: "Event", type: "ref", ref: "events", required: true, list: true },
      { name: "tier", label: "Tier", type: "select", options: s("Platinum", "Gold", "Silver", "Bronze", "Media"), default: "Gold", list: true },
      { name: "amount", label: "Amount", type: "money", default: 0, list: true },
      { name: "status", label: "Status", type: "select", options: s("PROSPECT", "CONFIRMED", "PAID", "CANCELLED"), default: "PROSPECT", list: true },
      { name: "contactId", label: "Contact", type: "ref", ref: "contacts" },
    ],
  },
  vendors: {
    key: "vendors",
    model: "eventVendor",
    label: "Vendors",
    labelAr: "الموردون",
    singular: "Vendor",
    group: "ops",
    kinds: ["LEAD_EVENTS"],
    titleField: "name",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["name", "service"],
    fields: [
      { name: "name", label: "Vendor", type: "text", required: true, list: true },
      { name: "eventId", label: "Event", type: "ref", ref: "events", required: true, list: true },
      { name: "service", label: "Service", type: "text", required: true, list: true },
      { name: "cost", label: "Cost", type: "money", default: 0, list: true },
      { name: "status", label: "Status", type: "select", options: s("PROSPECT", "CONFIRMED", "PAID", "CANCELLED"), default: "PROSPECT", list: true },
    ],
  },
  attendees: {
    key: "attendees",
    model: "eventAttendee",
    label: "Attendees",
    labelAr: "الحضور",
    singular: "Attendee",
    group: "ops",
    kinds: ["LEAD_EVENTS"],
    titleField: "name",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["name", "email", "phone"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true, aliases: ["attendee", "الاسم"] },
      { name: "eventId", label: "Event", type: "ref", ref: "events", required: true, list: true },
      { name: "email", label: "Email", type: "email", list: true },
      { name: "phone", label: "Phone", type: "text" },
      { name: "ticketType", label: "Ticket", type: "select", options: s("Standard", "VIP", "Speaker", "Press", "Staff"), default: "Standard", list: true },
      { name: "checkedInAt", label: "Checked in", type: "datetime", list: true },
      { name: "contactId", label: "Contact", type: "ref", ref: "contacts" },
    ],
  },
  checklist: {
    key: "checklist",
    model: "checklistItem",
    label: "Checklists & Follow-ups",
    labelAr: "قوائم المهام",
    singular: "Checklist item",
    group: "ops",
    kinds: ["LEAD_EVENTS"],
    titleField: "title",
    ownerFields: ["assigneeId", "createdById"],
    importable: true,
    searchFields: ["title"],
    orderBy: { dueAt: "asc" },
    fields: [
      { name: "title", label: "Item", type: "text", required: true, list: true },
      { name: "eventId", label: "Event", type: "ref", ref: "events", required: true, list: true },
      { name: "phase", label: "Phase", type: "select", options: s("PRE_EVENT", "EVENT_DAY", "POST_EVENT"), default: "PRE_EVENT", list: true },
      { name: "assigneeId", label: "Assignee", type: "user", list: true },
      { name: "dueAt", label: "Due", type: "datetime", list: true },
      { name: "done", label: "Done", type: "boolean", default: false, list: true },
    ],
  },

  // ── Vibes ───────────────────────────────────────────────────
  campaigns: {
    key: "campaigns",
    model: "marketingCampaign",
    label: "Marketing Campaigns",
    labelAr: "الحملات التسويقية",
    singular: "Campaign",
    group: "ops",
    kinds: ["VIBES"],
    titleField: "name",
    ownerFields: ["ownerId", "createdById"],
    freezable: true,
    importable: true,
    searchFields: ["name", "channel"],
    fields: [
      { name: "name", label: "Campaign", type: "text", required: true, list: true },
      { name: "accountId", label: "Client account", type: "ref", ref: "accounts", required: true, list: true },
      { name: "channel", label: "Channel", type: "text", required: true, list: true },
      { name: "budget", label: "Budget", type: "money", default: 0, list: true },
      { name: "spend", label: "Spend", type: "money", default: 0, list: true },
      { name: "revenue", label: "Attributed revenue", type: "money", default: 0, list: true },
      { name: "startDate", label: "Start", type: "date" },
      { name: "endDate", label: "End", type: "date" },
      { name: "status", label: "Status", type: "select", options: s("PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"), default: "PLANNED", list: true },
      { name: "ownerId", label: "Account lead", type: "user" },
    ],
  },
  retainers: {
    key: "retainers",
    model: "retainer",
    label: "Monthly Retainers",
    labelAr: "العقود الشهرية",
    singular: "Retainer",
    group: "finance",
    kinds: ["VIBES"],
    titleField: "title",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["title"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, list: true },
      { name: "accountId", label: "Client account", type: "ref", ref: "accounts", required: true, list: true },
      { name: "monthlyFee", label: "Monthly fee", type: "money", required: true, list: true },
      { name: "currency", label: "Currency", type: "text", default: "EGP" },
      { name: "startDate", label: "Start", type: "date", required: true, list: true },
      { name: "endDate", label: "End", type: "date", list: true },
      { name: "billingDay", label: "Billing day", type: "int", default: 1 },
      { name: "status", label: "Status", type: "select", options: s("PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"), default: "ACTIVE", list: true },
    ],
  },
  kpis: {
    key: "kpis",
    model: "kpiRecord",
    label: "KPIs",
    labelAr: "مؤشرات الأداء",
    singular: "KPI",
    group: "ops",
    kinds: ["VIBES"],
    titleField: "metric",
    ownerFields: ["createdById"],
    importable: true,
    searchFields: ["metric", "period"],
    fields: [
      { name: "campaignId", label: "Campaign", type: "ref", ref: "campaigns", required: true, list: true },
      { name: "metric", label: "Metric", type: "text", required: true, list: true },
      { name: "period", label: "Period", type: "text", required: true, list: true, aliases: ["month"] },
      { name: "target", label: "Target", type: "money", required: true, list: true },
      { name: "actual", label: "Actual", type: "money", default: 0, list: true },
    ],
  },
};

export function getResource(key: string): ResourceDef | undefined {
  return Object.prototype.hasOwnProperty.call(RESOURCES, key) ? RESOURCES[key] : undefined;
}

export function resourceEnabledFor(def: ResourceDef, kind: CompanyKind): boolean {
  return def.kinds === "ALL" || def.kinds.includes(kind);
}

/** Resources that can be targeted by the importer, plus the special "contacts" entity. */
export const IMPORT_TARGETS = ["contacts", ...Object.values(RESOURCES).filter((r) => r.importable).map((r) => r.key)];

export const CONTACT_FIELDS: FieldDef[] = [
  { name: "firstName", label: "First name", type: "text", required: true, list: true, aliases: ["first", "name", "full name", "الاسم", "الاسم الأول"] },
  { name: "lastName", label: "Last name", type: "text", list: true, aliases: ["last", "surname", "family name", "اسم العائلة"] },
  { name: "fullNameAr", label: "Arabic name", type: "text", list: true, aliases: ["arabic name", "الاسم بالعربي"] },
  { name: "email", label: "Email", type: "email", list: true, aliases: ["e-mail", "mail", "البريد", "البريد الإلكتروني"] },
  { name: "phone", label: "Phone", type: "text", list: true, aliases: ["mobile", "tel", "telephone", "whatsapp", "الهاتف", "الموبايل"] },
  { name: "organization", label: "Organization", type: "text", list: true, aliases: ["company", "org", "employer", "الشركة", "الجهة"] },
  { name: "jobTitle", label: "Job title", type: "text", aliases: ["title", "position", "role", "المسمى الوظيفي"] },
  { name: "city", label: "City", type: "text", aliases: ["المدينة"] },
  { name: "country", label: "Country", type: "text", aliases: ["الدولة"] },
  { name: "tags", label: "Tags", type: "tags", aliases: ["labels"] },
  { name: "relationship", label: "Relationship", type: "select", options: s("CLIENT", "LEAD", "PARTNER", "VENDOR", "SPONSOR", "MEDIA", "ATTENDEE", "AFFILIATE", "STUDENT", "OTHER"), default: "LEAD", list: true, aliases: ["type", "category", "النوع"] },
  { name: "ownerId", label: "Owner", type: "user" },
];
