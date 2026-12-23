import { companyApi, readJson } from "@/server/http";
import { contactGraph, deleteContact, updateContact } from "@/server/services/contacts";

export const GET = companyApi(async ({ ctx, params }) => contactGraph(ctx, params.id));
export const PATCH = companyApi(async ({ req, ctx, params }) => updateContact(ctx, params.id, await readJson(req)));
export const DELETE = companyApi(async ({ req, ctx, params }) => deleteContact(ctx, params.id, { global: req.nextUrl.searchParams.get("global") === "1" }));
