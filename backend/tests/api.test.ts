import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { app } from "../src/app";

const PASSWORD = "Password123!";

async function login(email: string) {
  const res = await request(app)
    .post("/api/auth/login")
    .send({ email, password: PASSWORD });
  return res.body.token as string;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

describe("auth", () => {
  it("rejects invalid credentials", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@acme.test", password: "wrong" });
    expect(res.status).toBe(401);
  });

  it("logs in a valid owner with permissions payload", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@acme.test", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.isOwner).toBe(true);
    expect(res.body.user.permissions.leads.view).toBe(true);
    expect(res.body.user.permissions.leadVisibility).toBe("ALL");
  });

  it("blocks requests without a token", async () => {
    const res = await request(app).get("/api/leads");
    expect(res.status).toBe(401);
  });
});

describe("multi-tenancy & visibility", () => {
  let ownerToken: string;
  let callerToken: string;
  let seniorToken: string;
  let brightToken: string;

  beforeAll(async () => {
    ownerToken = await login("owner@acme.test");
    callerToken = await login("caller@acme.test");
    seniorToken = await login("senior@acme.test");
    brightToken = await login("owner@bright.test");
  });

  it("owner (ALL) sees more leads than senior (TEAM) and caller (ASSIGNED)", async () => {
    const ownerLeads = await request(app).get("/api/leads").set(auth(ownerToken));
    const seniorLeads = await request(app).get("/api/leads").set(auth(seniorToken));
    const callerLeads = await request(app).get("/api/leads").set(auth(callerToken));
    expect(ownerLeads.status).toBe(200);
    expect(seniorLeads.status).toBe(200);
    expect(callerLeads.status).toBe(200);
    expect(ownerLeads.body.length).toBeGreaterThan(seniorLeads.body.length);
    expect(seniorLeads.body.length).toBeGreaterThan(callerLeads.body.length);
  });

  it("caller only sees leads assigned to them", async () => {
    const me = await request(app).get("/api/auth/me").set(auth(callerToken));
    const leads = await request(app).get("/api/leads").set(auth(callerToken));
    expect(leads.body.length).toBeGreaterThan(0);
    for (const lead of leads.body) {
      expect(lead.assignedTo?.id).toBe(me.body.id);
    }
  });

  it("senior (TEAM) sees assigned leads but not unassigned leads", async () => {
    const leads = await request(app).get("/api/leads").set(auth(seniorToken));
    expect(leads.body.length).toBeGreaterThan(0);
    for (const lead of leads.body) {
      expect(lead.assignedToId).not.toBeNull();
    }
  });

  it("does not leak or allow cross-org access to another org's leads", async () => {
    const acmeLeads = await request(app).get("/api/leads").set(auth(ownerToken));
    const brightLeads = await request(app).get("/api/leads").set(auth(brightToken));

    for (const lead of brightLeads.body) {
      expect(lead.name).not.toBe("Neha Sharma");
    }

    const acmeLeadId = acmeLeads.body[0].id;
    const getCross = await request(app)
      .get(`/api/leads/${acmeLeadId}`)
      .set(auth(brightToken));
    const putCross = await request(app)
      .put(`/api/leads/${acmeLeadId}`)
      .set(auth(brightToken))
      .send({ name: "Hacked" });
    const delCross = await request(app)
      .delete(`/api/leads/${acmeLeadId}`)
      .set(auth(brightToken));

    expect(getCross.status).toBe(404);
    expect(putCross.status).toBe(404);
    expect(delCross.status).toBe(404);
  });

  it("blocks assigning a lead to a user from another organisation", async () => {
    const brightMembers = await request(app)
      .get("/api/members")
      .set(auth(brightToken));
    const foreignUserId = brightMembers.body[0].id;

    const res = await request(app)
      .post("/api/leads")
      .set(auth(ownerToken))
      .send({ name: "Cross Tenant Test", assignedToId: foreignUserId });
    expect(res.status).toBe(400);
  });
});

describe("permissions & field-level enforcement", () => {
  let ownerToken: string;
  let callerToken: string;
  let managerToken: string;

  beforeAll(async () => {
    ownerToken = await login("owner@acme.test");
    callerToken = await login("caller@acme.test");
    managerToken = await login("manager@acme.test");
  });

  it("forbids caller from creating, deleting, or exporting leads", async () => {
    const acmeCallerLeads = await request(app)
      .get("/api/leads")
      .set(auth(callerToken));
    const leadId = acmeCallerLeads.body[0].id;

    const createRes = await request(app)
      .post("/api/leads")
      .set(auth(callerToken))
      .send({ name: "Test Lead" });
    const deleteRes = await request(app)
      .delete(`/api/leads/${leadId}`)
      .set(auth(callerToken));
    const exportRes = await request(app)
      .get("/api/leads/export")
      .set(auth(callerToken));

    expect(createRes.status).toBe(403);
    expect(deleteRes.status).toBe(403);
    expect(exportRes.status).toBe(403);
  });

  it("forbids non-owner from managing templates or member assignments", async () => {
    const listRes = await request(app)
      .get("/api/templates")
      .set(auth(callerToken));
    const createRes = await request(app)
      .post("/api/templates")
      .set(auth(managerToken))
      .send({
        name: "Unauthorized",
        permissions: {
          leads: { view: true, create: false, edit: false, delete: false, export: false },
          leadVisibility: "ALL",
        },
      });
    expect(listRes.status).toBe(403);
    expect(createRes.status).toBe(403);
  });

  it("strips restricted phone field and preserves it on edit", async () => {
    const leadsRes = await request(app)
      .get("/api/leads")
      .set(auth(callerToken));
    const targetLead = leadsRes.body[0];
    expect(targetLead).not.toHaveProperty("phone");
    expect(targetLead).toHaveProperty("email");

    // Attempt to overwrite hidden phone field via PUT
    const editRes = await request(app)
      .put(`/api/leads/${targetLead.id}`)
      .set(auth(callerToken))
      .send({ name: targetLead.name, phone: "0000000000" });
    expect(editRes.status).toBe(200);
    expect(editRes.body).not.toHaveProperty("phone");

    // Verify owner still sees the original phone intact
    const ownerView = await request(app)
      .get(`/api/leads/${targetLead.id}`)
      .set(auth(ownerToken));
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.phone).not.toBe("0000000000");
    expect(ownerView.body.phone).toBeTruthy();
  });

  it("allows manager with export permission to export CSV", async () => {
    const res = await request(app)
      .get("/api/leads/export")
      .set(auth(managerToken));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("Name,Email,Phone,Company,Status,Assigned To");
  });
});

describe("owner template management & live updates", () => {
  let ownerToken: string;
  let callerToken: string;
  let createdTemplateId: string | null = null;
  let juniorTemplateId: string | null = null;
  let originalJuniorPerms: any = null;

  beforeAll(async () => {
    ownerToken = await login("owner@acme.test");
    callerToken = await login("caller@acme.test");
  });

  afterAll(async () => {
    if (juniorTemplateId && originalJuniorPerms) {
      await request(app)
        .put(`/api/templates/${juniorTemplateId}`)
        .set(auth(ownerToken))
        .send({ name: "Junior Caller", permissions: originalJuniorPerms });
    }
    if (createdTemplateId) {
      await request(app)
        .delete(`/api/templates/${createdTemplateId}`)
        .set(auth(ownerToken));
    }
  });

  it("creates, rejects duplicate, updates, and deletes a template", async () => {
    const uniqueName = `Audit Template ${Date.now()}`;
    const payload = {
      name: uniqueName,
      permissions: {
        leads: { view: true, create: false, edit: false, delete: false, export: false },
        leadVisibility: "ASSIGNED",
        fields: { email: true, phone: false },
      },
    };

    const createRes = await request(app)
      .post("/api/templates")
      .set(auth(ownerToken))
      .send(payload);
    expect(createRes.status).toBe(201);
    expect(createRes.body.name).toBe(uniqueName);
    createdTemplateId = createRes.body.id;

    const dupRes = await request(app)
      .post("/api/templates")
      .set(auth(ownerToken))
      .send(payload);
    expect(dupRes.status).toBe(409);

    const updateRes = await request(app)
      .put(`/api/templates/${createdTemplateId}`)
      .set(auth(ownerToken))
      .send({
        name: uniqueName,
        permissions: {
          ...payload.permissions,
          leads: { ...payload.permissions.leads, create: true },
        },
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.permissions.leads.create).toBe(true);

    const delRes = await request(app)
      .delete(`/api/templates/${createdTemplateId}`)
      .set(auth(ownerToken));
    expect(delRes.status).toBe(200);
    createdTemplateId = null;
  });

  it("applies template edits immediately on the user's next request", async () => {
    const templatesRes = await request(app)
      .get("/api/templates")
      .set(auth(ownerToken));
    const junior = templatesRes.body.find((t: any) => t.name === "Junior Caller");
    expect(junior).toBeTruthy();
    juniorTemplateId = junior.id;
    originalJuniorPerms = junior.permissions;

    // Before edit: caller cannot see phone
    const beforeLeads = await request(app)
      .get("/api/leads")
      .set(auth(callerToken));
    expect(beforeLeads.body[0]).not.toHaveProperty("phone");

    // Owner updates Junior Caller to allow phone field & export
    const updatedPerms = {
      ...originalJuniorPerms,
      leads: { ...originalJuniorPerms.leads, export: true },
      fields: { email: true, phone: true },
    };
    const editTplRes = await request(app)
      .put(`/api/templates/${juniorTemplateId}`)
      .set(auth(ownerToken))
      .send({ name: "Junior Caller", permissions: updatedPerms });
    expect(editTplRes.status).toBe(200);

    // Next request with the SAME callerToken reflects updated permissions immediately
    const afterMe = await request(app)
      .get("/api/auth/me")
      .set(auth(callerToken));
    expect(afterMe.body.permissions.leads.export).toBe(true);
    expect(afterMe.body.permissions.fields.phone).toBe(true);

    const afterLeads = await request(app)
      .get("/api/leads")
      .set(auth(callerToken));
    expect(afterLeads.body[0]).toHaveProperty("phone");
  });

  it("blocks an owner from changing their own assignment", async () => {
    const me = await request(app).get("/api/auth/me").set(auth(ownerToken));
    const templates = await request(app)
      .get("/api/templates")
      .set(auth(ownerToken));
    const res = await request(app)
      .put(`/api/members/${me.body.id}/template`)
      .set(auth(ownerToken))
      .send({ templateId: templates.body[0].id });
    expect(res.status).toBe(400);
  });
});
