import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../src/server";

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

  it("logs in a valid owner", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@acme.test", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.isOwner).toBe(true);
  });

  it("blocks requests without a token", async () => {
    const res = await request(app).get("/api/leads");
    expect(res.status).toBe(401);
  });
});

describe("multi-tenancy & visibility", () => {
  let ownerToken: string;
  let callerToken: string;
  let brightToken: string;

  beforeAll(async () => {
    ownerToken = await login("owner@acme.test");
    callerToken = await login("caller@acme.test");
    brightToken = await login("owner@bright.test");
  });

  it("owner (ALL) sees more leads than caller (ASSIGNED)", async () => {
    const ownerLeads = await request(app).get("/api/leads").set(auth(ownerToken));
    const callerLeads = await request(app).get("/api/leads").set(auth(callerToken));
    expect(ownerLeads.body.length).toBeGreaterThan(callerLeads.body.length);
  });

  it("caller only sees leads assigned to them", async () => {
    const me = await request(app).get("/api/auth/me").set(auth(callerToken));
    const leads = await request(app).get("/api/leads").set(auth(callerToken));
    for (const lead of leads.body) {
      expect(lead.assignedTo?.id).toBe(me.body.id);
    }
  });

  it("does not leak one org's leads to another", async () => {
    const brightLeads = await request(app).get("/api/leads").set(auth(brightToken));
    for (const lead of brightLeads.body) {
      expect(lead.name).not.toBe("Neha Sharma");
    }
  });
});

describe("permissions enforcement", () => {
  let callerToken: string;

  beforeAll(async () => {
    callerToken = await login("caller@acme.test");
  });

  it("forbids a caller from creating a lead", async () => {
    const res = await request(app)
      .post("/api/leads")
      .set(auth(callerToken))
      .send({ name: "Test Lead" });
    expect(res.status).toBe(403);
  });

  it("forbids a non-owner from listing templates", async () => {
    const res = await request(app).get("/api/templates").set(auth(callerToken));
    expect(res.status).toBe(403);
  });

  it("strips the phone field for a caller (field-level permission)", async () => {
    const leads = await request(app).get("/api/leads").set(auth(callerToken));
    for (const lead of leads.body) {
      expect(lead).not.toHaveProperty("phone");
      expect(lead).toHaveProperty("email");
    }
  });
});

describe("owner template management", () => {
  let ownerToken: string;

  beforeAll(async () => {
    ownerToken = await login("owner@acme.test");
  });

  it("creates a new template", async () => {
    const res = await request(app)
      .post("/api/templates")
      .set(auth(ownerToken))
      .send({
        name: "Test Template",
        permissions: {
          leads: { view: true, create: false, edit: false, delete: false, export: false },
          leadVisibility: "ASSIGNED",
          fields: { email: true, phone: false },
        },
      });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe("Test Template");
  });

  it("blocks an owner from changing their own assignment", async () => {
    const me = await request(app).get("/api/auth/me").set(auth(ownerToken));
    const templates = await request(app).get("/api/templates").set(auth(ownerToken));
    const res = await request(app)
      .put(`/api/members/${me.body.id}/template`)
      .set(auth(ownerToken))
      .send({ templateId: templates.body[0].id });
    expect(res.status).toBe(400);
  });
});