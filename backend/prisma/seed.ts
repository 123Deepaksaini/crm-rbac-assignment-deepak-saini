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
  const seniorT = await prisma.permissionTemplate.create({
    data: { name: "Senior Caller", organisationId: acme.id, permissions: senior },
  });

  const brightOwnerT = await prisma.permissionTemplate.create({
    data: { name: "Owner Access", organisationId: bright.id, permissions: all },
  });
  const brightRepT = await prisma.permissionTemplate.create({
    data: { name: "Sales Rep", organisationId: bright.id, permissions: assigned },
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
      name: "Riya Kapoor",
      email: "senior@acme.test",
      passwordHash: hash,
      organisationId: acme.id,
      templateId: seniorT.id,
    },
  });

  const brightOwner = await prisma.user.create({
    data: {
      name: "Kartik",
      email: "owner@bright.test",
      passwordHash: hash,
      isOwner: true,
      organisationId: bright.id,
      templateId: brightOwnerT.id,
    },
  });

  const brightRep = await prisma.user.create({
    data: {
      name: "Ananya",
      email: "rep@bright.test",
      passwordHash: hash,
      organisationId: bright.id,
      templateId: brightRepT.id,
    },
  });

  await prisma.lead.createMany({
    data: [
      {
        name: "Neha Sharma",
        email: "neha@northstar.io",
        phone: "+91 98100 11223",
        company: "Northstar",
        status: "NEW",
        notes: "Requested pricing deck for 25 seats.",
        organisationId: acme.id,
        assignedToId: caller.id,
      },
      {
        name: "Rahul Verma",
        email: "rahul@pixelworks.in",
        phone: "+91 98200 33445",
        company: "PixelWorks",
        status: "CONTACTED",
        notes: "Follow-up call scheduled for Friday.",
        organisationId: acme.id,
        assignedToId: owner.id,
      },
      {
        name: "Simran Kaur",
        email: "simran@cloudnine.co",
        phone: "+91 98765 55667",
        company: "CloudNine",
        status: "QUALIFIED",
        notes: "Evaluating multi-team RBAC.",
        organisationId: acme.id,
        assignedToId: caller.id,
      },
      {
        name: "Priya Nair",
        email: "priya@inbound.dev",
        phone: "+91 99001 77889",
        company: "InboundDev",
        status: "NEW",
        notes: "Inbound website lead — awaiting assignment.",
        organisationId: acme.id,
        assignedToId: null,
      },
      {
        name: "Aman Gupta",
        email: "aman@brightlabs.co",
        phone: "+91 97111 22334",
        company: "Bright Labs",
        status: "NEW",
        notes: "Enterprise onboarding inquiry.",
        organisationId: bright.id,
        assignedToId: brightOwner.id,
      },
      {
        name: "Rohan Mehta",
        email: "rohan@solaris.in",
        phone: "+91 97222 44556",
        company: "Solaris Tech",
        status: "CONTACTED",
        notes: "Demo completed.",
        organisationId: bright.id,
        assignedToId: brightRep.id,
      },
    ],
  });
}

main().finally(() => prisma.$disconnect());
