import express from "express";
import { prisma } from "../prisma";
import {
  asyncRoute,
  isUniqueViolation,
  templateInputSchema,
} from "../types";
import { auth, requireOwner } from "../middleware/auth";

export const templatesRouter = express.Router();

templatesRouter.use(auth, requireOwner);

templatesRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const templates = await prisma.permissionTemplate.findMany({
      where: { organisationId: req.auth!.organisationId },
      include: { _count: { select: { users: true } } },
      orderBy: { name: "asc" },
    });
    res.json(templates);
  })
);

templatesRouter.post(
  "/",
  asyncRoute(async (req, res) => {
    const parsed = templateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid template input" });
    }

    try {
      const item = await prisma.permissionTemplate.create({
        data: {
          name: parsed.data.name,
          permissions: parsed.data.permissions,
          organisationId: req.auth!.organisationId,
        },
        include: { _count: { select: { users: true } } },
      });
      res.status(201).json(item);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return res
          .status(409)
          .json({ error: "A template with this name already exists" });
      }
      throw err;
    }
  })
);

templatesRouter.put(
  "/:id",
  asyncRoute(async (req, res) => {
    const existing = await prisma.permissionTemplate.findFirst({
      where: {
        id: String(req.params.id),
        organisationId: req.auth!.organisationId,
      },
    });
    if (!existing) {
      return res.status(404).json({ error: "Template not found" });
    }

    const parsed = templateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid template input" });
    }

    try {
      const updated = await prisma.permissionTemplate.update({
        where: { id: existing.id },
        data: {
          name: parsed.data.name,
          permissions: parsed.data.permissions,
        },
        include: { _count: { select: { users: true } } },
      });
      res.json(updated);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return res
          .status(409)
          .json({ error: "A template with this name already exists" });
      }
      throw err;
    }
  })
);

templatesRouter.delete(
  "/:id",
  asyncRoute(async (req, res) => {
    const item = await prisma.permissionTemplate.findFirst({
      where: {
        id: String(req.params.id),
        organisationId: req.auth!.organisationId,
      },
      include: { _count: { select: { users: true } } },
    });
    if (!item) {
      return res.status(404).json({ error: "Template not found" });
    }
    if (item._count.users > 0) {
      return res
        .status(409)
        .json({ error: "Unassign users before deleting this template" });
    }

    await prisma.permissionTemplate.delete({ where: { id: item.id } });
    res.json({ ok: true });
  })
);
