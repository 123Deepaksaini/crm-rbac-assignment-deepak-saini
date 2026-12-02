import "dotenv/config";
import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { PrismaClient, Prisma } from "@prisma/client";
import { z } from "zod";

const app = express();
const prisma = new PrismaClient();

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || "development-only-secret";
const TOKEN_EXPIRY = "8h";

type Claims = {
  userId: string;
  organisationId: string;
};

declare global {
  namespace Express {
    interface Request {
      auth?: Claims;
      user?: any;
      perms?: any;
    }
  }
}

type RouteHandler = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => Promise<any>;

const asyncRoute =
  (fn: RouteHandler) =>
  (req: express.Request, res: express.Response, next: express.NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

const auth = asyncRoute(async (req, res, next) => {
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
    req.perms = user.template?.permissions || {};
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
});

const requireOwner = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) =>
  req.user?.isOwner
    ? next()
    : res.status(403).json({ error: "Organisation owner only" });

function can(req: express.Request, action: string) {
  return Boolean((req.perms as any)?.leads?.[action]);
}

function canSeeField(req: express.Request, field: "email" | "phone") {
  const fields = (req.perms as any)?.fields;
  if (!fields) return true;
  return Boolean(fields[field]);
}

function stripFields(req: express.Request, lead: any) {
  if (!lead || typeof lead !== "object") return lead;
  const clone = { ...lead };
  if (!canSeeField(req, "email")) delete clone.email;
  if (!canSeeField(req, "phone")) delete clone.phone;
  return clone;
}

function requirePermission(action: string) {
  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) =>
    can(req, action)
      ? next()
      : res.status(403).json({ error: `Permission denied: leads.${action}` });
}

function leadScope(req: express.Request): Prisma.LeadWhereInput {
  const scope: any = { organisationId: req.auth!.organisationId };
  const visibility = (req.perms as any)?.leadVisibility;
  if (visibility === "ASSIGNED") {
    scope.assignedToId = req.user.id;
  } else if (visibility === "TEAM") {
    scope.assignedToId = { not: null };
  }
  return scope;
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post(
  "/api/auth/login",
  asyncRoute(async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Valid email and password required" });
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      include: { template: true, organisation: true },
    });

    if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = jwt.sign(
      { userId: user.id, organisationId: user.organisationId },
      JWT_SECRET,
      { expiresIn: TOKEN_EXPIRY }
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        isOwner: user.isOwner,
        organisation: user.organisation.name,
        template: user.template?.name || "No template",
      },
    });
  })
);

app.get("/api/auth/me", auth, (req, res) =>
  res.json({
    id: req.user.id,
    name: req.user.name,
    email: req.user.email,
    isOwner: req.user.isOwner,
    organisation: req.user.organisation.name,
    template: req.user.template?.name || "No template",
  })
);

app.get(
  "/api/members",
  auth,
  asyncRoute(async (req, res) => {
    const users = await prisma.user.findMany({
      where: { organisationId: req.auth!.organisationId },
      select: {
        id: true,
        name: true,
        email: true,
        isOwner: true,
        template: { select: { id: true, name: true } },
      },
      orderBy: { name: "asc" },
    });
    res.json(users);
  })
);

const permissionSchema = z.object({
  leads: z.object({
    view: z.boolean(),
    create: z.boolean(),
    edit: z.boolean(),
    delete: z.boolean(),
    export: z.boolean(),
  }),
  leadVisibility: z.enum(["ASSIGNED", "TEAM", "ALL"]),
  fields: z
    .object({ email: z.boolean(), phone: z.boolean() })
    .optional(),
});

app.get(
  "/api/templates",
  auth,
  requireOwner,
  asyncRoute(async (req, res) => {
    res.json(
      await prisma.permissionTemplate.findMany({
        where: { organisationId: req.auth!.organisationId },
        include: { _count: { select: { users: true } } },
        orderBy: { name: "asc" },
      })
    );
  })
);

app.post(
  "/api/templates",
  auth,
  requireOwner,
  asyncRoute(async (req, res) => {
    const p = permissionSchema.safeParse(req.body.permissions);
    if (!p.success) {
      return res.status(400).json({ error: "Invalid permissions" });
    }

    const name = z.string().min(2).max(60).safeParse(req.body.name);
    if (!name.success) {
      return res.status(400).json({ error: "Template name must be 2-60 characters" });
    }

    const item = await prisma.permissionTemplate.create({
      data: {
        name: name.data,
        permissions: p.data,
        organisationId: req.auth!.organisationId,
      },
    });
    res.status(201).json(item);
  })
);

app.put(
  "/api/templates/:id",
  auth,
  requireOwner,
  asyncRoute(async (req, res) => {
    const existing = await prisma.permissionTemplate.findFirst({
      where: { id: String(req.params.id), organisationId: req.auth!.organisationId },
    });
    if (!existing) {
      return res.status(404).json({ error: "Template not found" });
    }

    const p = permissionSchema.safeParse(req.body.permissions);
    if (!p.success) {
      return res.status(400).json({ error: "Invalid permissions" });
    }

    const name = z.string().min(2).max(60).safeParse(req.body.name);
    if (!name.success) {
      return res.status(400).json({ error: "Invalid template name" });
    }

    res.json(
      await prisma.permissionTemplate.update({
        where: { id: existing.id },
        data: { name: name.data, permissions: p.data },
      })
    );
  })
);

app.delete(
  "/api/templates/:id",
  auth,
  requireOwner,
  asyncRoute(async (req, res) => {
    const item = await prisma.permissionTemplate.findFirst({
      where: { id: String(req.params.id), organisationId: req.auth!.organisationId },
      include: { _count: { select: { users: true } } },
    });
    if (!item) {
      return res.status(404).json({ error: "Template not found" });
    }
    if ((item as any)._count.users) {
      return res.status(409).json({ error: "Unassign users before deleting this template" });
    }

    await prisma.permissionTemplate.delete({ where: { id: item.id } });
    res.json({ ok: true });
  })
);

app.put(
  "/api/members/:id/template",
  auth,
  requireOwner,
  asyncRoute(async (req, res) => {
    if (String(req.params.id) === req.user.id) {
      return res.status(400).json({ error: "You cannot change your own template assignment" });
    }

    const member = await prisma.user.findFirst({
      where: { id: String(req.params.id), organisationId: req.auth!.organisationId },
    });
    if (!member) {
      return res.status(404).json({ error: "Member not found" });
    }

    const template = await prisma.permissionTemplate.findFirst({
      where: { id: req.body.templateId, organisationId: req.auth!.organisationId },
    });
    if (!template) {
      return res.status(400).json({ error: "Choose a template from your organisation" });
    }

    res.json(
      await prisma.user.update({
        where: { id: member.id },
        data: { templateId: template.id },
        select: {
          id: true,
          name: true,
          email: true,
          template: { select: { id: true, name: true } },
        },
      })
    );
  })
);

app.get(
  "/api/leads",
  auth,
  requirePermission("view"),
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const scope = leadScope(req);

    if (q) {
      scope.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { company: { contains: q, mode: "insensitive" } },
      ];
    }

    const leads = await prisma.lead.findMany({
      where: scope,
      include: { assignedTo: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });

    res.json(leads.map((l) => stripFields(req, l)));
  })
);

app.post(
  "/api/leads",
  auth,
  requirePermission("create"),
  asyncRoute(async (req, res) => {
    const schema = z.object({
      name: z.string().min(1).max(100),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().max(30).optional(),
      company: z.string().max(100).optional(),
      status: z.string().optional(),
      notes: z.string().max(1000).optional(),
      assignedToId: z.string().nullable().optional(),
    });

    const p = schema.safeParse(req.body);
    if (!p.success) {
      return res.status(400).json({ error: "Invalid lead details" });
    }

    if (p.data.assignedToId) {
      const member = await prisma.user.findFirst({
        where: { id: p.data.assignedToId, organisationId: req.auth!.organisationId },
      });
      if (!member) {
        return res.status(400).json({ error: "Assignee must belong to your organisation" });
      }
    }

    const created = await prisma.lead.create({
      data: { ...p.data, email: p.data.email || null, organisationId: req.auth!.organisationId },
    });
    res.status(201).json(stripFields(req, created));
  })
);

app.put(
  "/api/leads/:id",
  auth,
  requirePermission("edit"),
  asyncRoute(async (req, res) => {
    const existing = await prisma.lead.findFirst({
      where: { id: String(req.params.id), ...leadScope(req) },
    });
    if (!existing) {
      return res.status(404).json({ error: "Lead not found" });
    }

    const { name, email, phone, company, status, notes, assignedToId } = req.body;

    if (assignedToId) {
      const member = await prisma.user.findFirst({
        where: { id: assignedToId, organisationId: req.auth!.organisationId },
      });
      if (!member) {
        return res.status(400).json({ error: "Invalid assignee" });
      }
    }

    const updated = await prisma.lead.update({
      where: { id: existing.id },
      data: {
        name,
        email: email || null,
        phone,
        company,
        status,
        notes,
        assignedToId: assignedToId || null,
      },
      include: { assignedTo: { select: { id: true, name: true } } },
    });

    res.json(stripFields(req, updated));
  })
);

app.delete(
  "/api/leads/:id",
  auth,
  requirePermission("delete"),
  asyncRoute(async (req, res) => {
    const existing = await prisma.lead.findFirst({
      where: { id: String(req.params.id), ...leadScope(req) },
    });
    if (!existing) {
      return res.status(404).json({ error: "Lead not found" });
    }

    await prisma.lead.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  })
);

app.get(
  "/api/leads/export",
  auth,
  requirePermission("export"),
  asyncRoute(async (req, res) => {
    const rows = await prisma.lead.findMany({
      where: leadScope(req),
      include: { assignedTo: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;

    const showEmail = canSeeField(req, "email");
    const showPhone = canSeeField(req, "phone");

    const header = ["Name"];
    if (showEmail) header.push("Email");
    if (showPhone) header.push("Phone");
    header.push("Company", "Status", "Assigned To");

    const csv = [
      header.join(","),
      ...rows.map((x) => {
        const cols: any[] = [x.name];
        if (showEmail) cols.push(x.email);
        if (showPhone) cols.push(x.phone);
        cols.push(x.company, x.status, x.assignedTo?.name);
        return cols.map(esc).join(",");
      }),
    ].join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="leads.csv"');
    res.send(csv);
  })
);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT || 4000);
if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => console.log(`API running on http://localhost:${port}`));
}

export { app };