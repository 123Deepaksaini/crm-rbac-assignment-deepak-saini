import express from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { asyncRoute, leadCreateSchema, leadUpdateSchema } from "../types";
import {
  auth,
  canSeeField,
  leadScope,
  requirePermission,
  stripFields,
} from "../middleware/auth";

export const leadsRouter = express.Router();

leadsRouter.use(auth);

function buildLeadQuery(req: express.Request, q: string): Prisma.LeadWhereInput {
  const scope = leadScope(req);
  if (!q) return scope;

  const orConditions: Prisma.LeadWhereInput[] = [
    { name: { contains: q, mode: "insensitive" } },
    { company: { contains: q, mode: "insensitive" } },
  ];

  if (canSeeField(req, "email")) {
    orConditions.push({ email: { contains: q, mode: "insensitive" } });
  }
  if (canSeeField(req, "phone")) {
    orConditions.push({ phone: { contains: q, mode: "insensitive" } });
  }

  return { AND: [scope, { OR: orConditions }] };
}

leadsRouter.get(
  "/",
  requirePermission("view"),
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const leads = await prisma.lead.findMany({
      where: buildLeadQuery(req, q),
      include: { assignedTo: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });

    res.json(leads.map((l) => stripFields(req, l)));
  })
);

leadsRouter.get(
  "/export",
  requirePermission("export"),
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const rows = await prisma.lead.findMany({
      where: buildLeadQuery(req, q),
      include: { assignedTo: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

    const showEmail = canSeeField(req, "email");
    const showPhone = canSeeField(req, "phone");

    const header = ["Name"];
    if (showEmail) header.push("Email");
    if (showPhone) header.push("Phone");
    header.push("Company", "Status", "Assigned To");

    const csv = [
      header.join(","),
      ...rows.map((x) => {
        const cols: unknown[] = [x.name];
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

leadsRouter.get(
  "/:id",
  requirePermission("view"),
  asyncRoute(async (req, res) => {
    const lead = await prisma.lead.findFirst({
      where: { id: String(req.params.id), ...leadScope(req) },
      include: { assignedTo: { select: { id: true, name: true } } },
    });
    if (!lead) {
      return res.status(404).json({ error: "Lead not found" });
    }
    res.json(stripFields(req, lead));
  })
);

leadsRouter.post(
  "/",
  requirePermission("create"),
  asyncRoute(async (req, res) => {
    const parsed = leadCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid lead details" });
    }

    const { name, email, phone, company, status, notes, assignedToId } = parsed.data;

    if (assignedToId) {
      const member = await prisma.user.findFirst({
        where: { id: assignedToId, organisationId: req.auth!.organisationId },
      });
      if (!member) {
        return res
          .status(400)
          .json({ error: "Assignee must belong to your organisation" });
      }
    }

    const created = await prisma.lead.create({
      data: {
        name,
        email: canSeeField(req, "email") ? email || null : null,
        phone: canSeeField(req, "phone") ? phone || null : null,
        company: company || null,
        status: status || "NEW",
        notes: notes || null,
        assignedToId: assignedToId || null,
        organisationId: req.auth!.organisationId,
      },
      include: { assignedTo: { select: { id: true, name: true } } },
    });

    res.status(201).json(stripFields(req, created));
  })
);

leadsRouter.put(
  "/:id",
  requirePermission("edit"),
  asyncRoute(async (req, res) => {
    const existing = await prisma.lead.findFirst({
      where: { id: String(req.params.id), ...leadScope(req) },
    });
    if (!existing) {
      return res.status(404).json({ error: "Lead not found" });
    }

    const parsed = leadUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid lead details" });
    }

    const { name, email, phone, company, status, notes, assignedToId } = parsed.data;

    if (assignedToId) {
      const member = await prisma.user.findFirst({
        where: { id: assignedToId, organisationId: req.auth!.organisationId },
      });
      if (!member) {
        return res
          .status(400)
          .json({ error: "Assignee must belong to your organisation" });
      }
    }

    const data: Prisma.LeadUncheckedUpdateInput = {};
    if (name !== undefined) data.name = name;
    if (email !== undefined && canSeeField(req, "email")) data.email = email || null;
    if (phone !== undefined && canSeeField(req, "phone")) data.phone = phone || null;
    if (company !== undefined) data.company = company || null;
    if (status !== undefined) data.status = status;
    if (notes !== undefined) data.notes = notes || null;
    if (assignedToId !== undefined) data.assignedToId = assignedToId || null;

    const updated = await prisma.lead.update({
      where: { id: existing.id },
      data,
      include: { assignedTo: { select: { id: true, name: true } } },
    });

    res.json(stripFields(req, updated));
  })
);

leadsRouter.delete(
  "/:id",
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
