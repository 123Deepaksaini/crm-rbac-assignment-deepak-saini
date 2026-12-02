import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const all = {
  leads: { view: true, create: true, edit: true, delete: true, export: true },
  leadVisibility: "ALL",
  fields: { email: true, phone: true },
};

const assigned = {
  leads: { view: true, create: false, edit: true, delete: false, export: false },
  leadVisibility: "ASSIGNED",
  fields: { email: true, phone: false },
};

const senior = {
  leads: { view: true, create: true, edit: true, delete: false, export: true },
  leadVisibility: "TEAM",
  fields: { email: true, phone: true },
};

async function main() {
  await prisma.lead.deleteMany();
  await prisma.user.deleteMany();
  await prisma.permissionTemplate.deleteMany();
  await prisma.organisation.deleteMany();

  const hash = await bcrypt.hash("Password123!", 10);

  const acme = await prisma.organisation.create({ data: { name: "Acme Sales" } });
  const bright = await prisma.organisation.create({ data: { name: "Bright Sales" } });

  const ownerT = await prisma.permissionTemplate.create({
    data: { name: "Owner Access", organisationId: acme.id, permissions: all },
  });
  const callerT = await prisma.permissionTemplate.create({
    data: { name: "Junior Caller", organisationId: acme.id, permissions: assigned },
  });
  const managerT = await prisma.permissionTemplate.create({
    data: { name: "Sales Manager", organisationId: acme.id, permissions: all },
  });
  await prisma.permissionTemplate.create({
    data: { name: "Senior Caller", organisationId: acme.id, permissions: senior },
  });
  const brightT = await prisma.permissionTemplate.create({
    data: { name: "Owner Access", organisationId: bright.id, permissions: all },
  });

  const owner = await prisma.user.create({
    data: {
      name: "Deepak Saini",
      email: "owner@acme.test",
      passwordHash: hash,
      isOwner: true,
      organisationId: acme.id,
      templateId: ownerT.id,
    },
  });

  const caller = await prisma.user.create({
    data: {
      name: "Vipul",
      email: "caller@acme.test",
      passwordHash: hash,
      organisationId: acme.id,
      templateId: callerT.id,
    },
  });

  await prisma.user.create({
    data: {
      name: "Jitender",
      email: "manager@acme.test",
      passwordHash: hash,
      organisationId: acme.id,
      templateId: managerT.id,
    },
  });

  await prisma.user.create({
    data: {
      name: "Kartik",
      email: "owner@bright.test",
      passwordHash: hash,
      isOwner: true,
      organisationId: bright.id,
      templateId: brightT.id,
    },
  });

  await prisma.lead.createMany({
    data: [
      {
        name: "Neha Sharma",
        email: "neha@example.com",
        company: "Northstar",
        status: "NEW",
        organisationId: acme.id,
        assignedToId: caller.id,
      },
      {
        name: "Rahul Verma",
        email: "rahul@example.com",
        company: "PixelWorks",
        status: "CONTACTED",
        organisationId: acme.id,
        assignedToId: owner.id,
      },
      {
        name: "Simran Kaur",
        email: "simran@example.com",
        company: "CloudNine",
        status: "QUALIFIED",
        organisationId: acme.id,
        assignedToId: caller.id,
      },
      {
        name: "Aman Gupta",
        email: "aman@example.com",
        company: "Bright Labs",
        status: "NEW",
        organisationId: bright.id,
      },
    ],
  });
}

main().finally(() => prisma.$disconnect());