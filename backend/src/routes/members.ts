import express from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { asyncRoute } from "../types";
import { auth, requireOwner } from "../middleware/auth";

export const membersRouter = express.Router();

membersRouter.get(
  "/",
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

const assignTemplateSchema = z.object({
  templateId: z.string().min(1, "Template ID is required"),
});

membersRouter.put(
  "/:id/template",
  auth,
  requireOwner,
  asyncRoute(async (req, res) => {
    if (String(req.params.id) === req.user!.id) {
      return res
        .status(400)
        .json({ error: "You cannot change your own template assignment" });
    }

    const parsed = assignTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Valid templateId is required" });
    }

    const member = await prisma.user.findFirst({
      where: {
        id: String(req.params.id),
        organisationId: req.auth!.organisationId,
      },
    });
    if (!member) {
      return res.status(404).json({ error: "Member not found" });
    }

    const template = await prisma.permissionTemplate.findFirst({
      where: {
        id: parsed.data.templateId,
        organisationId: req.auth!.organisationId,
      },
    });
    if (!template) {
      return res
        .status(400)
        .json({ error: "Choose a template from your organisation" });
    }

    const updated = await prisma.user.update({
      where: { id: member.id },
      data: { templateId: template.id },
      select: {
        id: true,
        name: true,
        email: true,
        isOwner: true,
        template: { select: { id: true, name: true } },
      },
    });

    res.json(updated);
  })
);
