import type express from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";

export type LeadAction = "view" | "create" | "edit" | "delete" | "export";
export type LeadVisibility = "ASSIGNED" | "TEAM" | "ALL";
export type LeadField = "email" | "phone";

export interface TemplatePermissions {
  leads: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
    export: boolean;
  };
  leadVisibility: LeadVisibility;
  fields?: {
    email: boolean;
    phone: boolean;
  };
}

export interface Claims {
  userId: string;
  organisationId: string;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  isOwner: boolean;
  organisationId: string;
  templateId: string | null;
  organisation: {
    id: string;
    name: string;
  };
  template: {
    id: string;
    name: string;
    permissions: unknown;
  } | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: Claims;
      user?: AuthenticatedUser;
      perms?: TemplatePermissions;
    }
  }
}

export const LEAD_STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "LOST"] as const;

export const permissionSchema = z.object({
  leads: z.object({
    view: z.boolean(),
    create: z.boolean(),
    edit: z.boolean(),
    delete: z.boolean(),
    export: z.boolean(),
  }),
  leadVisibility: z.enum(["ASSIGNED", "TEAM", "ALL"]),
  fields: z
    .object({
      email: z.boolean(),
      phone: z.boolean(),
    })
    .optional(),
});

export const templateInputSchema = z.object({
  name: z.string().trim().min(2, "Template name must be 2-60 characters").max(60, "Template name must be 2-60 characters"),
  permissions: permissionSchema,
});

export const leadCreateSchema = z.object({
  name: z.string().trim().min(1, "Lead name is required").max(100),
  email: z.string().trim().email("Invalid email address").optional().or(z.literal("")).nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  company: z.string().trim().max(100).optional().nullable(),
  status: z.enum(LEAD_STATUSES).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  assignedToId: z.string().trim().min(1).nullable().optional(),
});

export const leadUpdateSchema = z.object({
  name: z.string().trim().min(1, "Lead name is required").max(100).optional(),
  email: z.string().trim().email("Invalid email address").optional().or(z.literal("")).nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  company: z.string().trim().max(100).optional().nullable(),
  status: z.enum(LEAD_STATUSES).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  assignedToId: z.string().trim().min(1).nullable().optional(),
});

export type RouteHandler = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => Promise<unknown>;

export const asyncRoute =
  (fn: RouteHandler) =>
  (req: express.Request, res: express.Response, next: express.NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

export function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === "P2002"
  );
}
