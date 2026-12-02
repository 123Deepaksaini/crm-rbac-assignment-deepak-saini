import type express from "express";
import jwt from "jsonwebtoken";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import {
  asyncRoute,
  type Claims,
  type LeadAction,
  type LeadField,
  type TemplatePermissions,
} from "../types";

export const JWT_SECRET = process.env.JWT_SECRET || "development-only-secret";
export const TOKEN_EXPIRY = "8h";

const DEFAULT_PERMISSIONS: TemplatePermissions = {
  leads: { view: false, create: false, edit: false, delete: false, export: false },
  leadVisibility: "ASSIGNED",
  fields: { email: false, phone: false },
};

export function normalizePermissions(raw: unknown): TemplatePermissions {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_PERMISSIONS;
  }
  const obj = raw as Partial<TemplatePermissions>;
  const leads = obj.leads || ({} as Partial<TemplatePermissions["leads"]>);
  const fields = obj.fields;
  const visibility =
    obj.leadVisibility === "ALL" ||
    obj.leadVisibility === "TEAM" ||
    obj.leadVisibility === "ASSIGNED"
      ? obj.leadVisibility
      : "ASSIGNED";

  return {
    leads: {
      view: Boolean(leads.view),
      create: Boolean(leads.create),
      edit: Boolean(leads.edit),
      delete: Boolean(leads.delete),
      export: Boolean(leads.export),
    },
    leadVisibility: visibility,
    fields: fields
      ? { email: Boolean(fields.email), phone: Boolean(fields.phone) }
      : { email: true, phone: true },
  };
}

export const auth = asyncRoute(async (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const claims = jwt.verify(token, JWT_SECRET) as Claims;
    const user = await prisma.user.findFirst({
      where: { id: claims.userId, organisationId: claims.organisationId },
      include: { template: true, organisation: true },
    });

    if (!user) {
      return res.status(401).json({ error: "Invalid session" });
    }

    req.auth = claims;
    req.user = user;
    req.perms = normalizePermissions(user.template?.permissions);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
});

export const requireOwner = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) =>
  req.user?.isOwner
    ? next()
    : res.status(403).json({ error: "Organisation owner only" });

export function can(req: express.Request, action: LeadAction): boolean {
  return Boolean(req.perms?.leads?.[action]);
}

export function canSeeField(req: express.Request, field: LeadField): boolean {
  const fields = req.perms?.fields;
  if (!fields) return true;
  return Boolean(fields[field]);
}

export function stripFields<T extends Record<string, any>>(
  req: express.Request,
  lead: T
): T {
  if (!lead || typeof lead !== "object") return lead;
  const clone = { ...lead };
  if (!canSeeField(req, "email")) delete clone.email;
  if (!canSeeField(req, "phone")) delete clone.phone;
  return clone;
}

export function requirePermission(action: LeadAction) {
  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) =>
    can(req, action)
      ? next()
      : res.status(403).json({ error: `Permission denied: leads.${action}` });
}

export function leadScope(req: express.Request): Prisma.LeadWhereInput {
  const scope: Prisma.LeadWhereInput = {
    organisationId: req.auth!.organisationId,
  };
  const visibility = req.perms?.leadVisibility ?? "ASSIGNED";
  if (visibility === "ASSIGNED") {
    scope.assignedToId = req.user!.id;
  } else if (visibility === "TEAM") {
    scope.assignedToId = { not: null };
  }
  return scope;
}
