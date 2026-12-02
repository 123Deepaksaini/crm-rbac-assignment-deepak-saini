import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../prisma";
import { asyncRoute } from "../types";
import {
  auth,
  JWT_SECRET,
  normalizePermissions,
  TOKEN_EXPIRY,
} from "../middleware/auth";

export const authRouter = express.Router();

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

authRouter.post(
  "/login",
  asyncRoute(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Valid email and password required" });
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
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
        permissions: normalizePermissions(user.template?.permissions),
      },
    });
  })
);

authRouter.get("/me", auth, (req, res) => {
  res.json({
    id: req.user!.id,
    name: req.user!.name,
    email: req.user!.email,
    isOwner: req.user!.isOwner,
    organisation: req.user!.organisation.name,
    template: req.user!.template?.name || "No template",
    permissions: req.perms,
  });
});
