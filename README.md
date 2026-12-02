# CRM Roles & Permission Management System

A multi-tenant CRM demo built for the LeadZam Full Stack Developer Intern assignment. It lets each organisation create its own reusable **permission templates** (RBAC), isolate its data from other organisations, control record-level lead visibility, and export leads as CSV — all without changing application code.

---

## 1. Research & Approach

Before building, I looked at how established CRM/SaaS platforms handle roles, permissions and data visibility:

- **Salesforce** – uses *Profiles* + *Permission Sets* layered on top of roles, plus *Org-wide defaults* and *sharing rules* for record-level access. Key takeaway: permissions are composable and data visibility is a separate concern from CRUD permissions.
- **Zoho CRM** – ships fixed roles but lets admins define *profiles* with granular module permissions and "territory"/visibility rules. Takeaway: real products separate *what a user can do* from *which records they can see*.
- **HubSpot / Pipedrive** – simple role presets plus per-record ownership; "assigned to me" vs "all" is the most common visibility split.
- **TeleCRM** – telephony-focused, permission templates per team.

**Concepts I focused on:** Role-Based Access Control (RBAC), permission templates, multi-tenancy, and record-level access.

### How the research shaped the design
1. **Permissions vs visibility are separate** (Salesforce/Zoho) → a template stores both `leads.*` CRUD booleans **and** a `leadVisibility` setting.
2. **Templates, not hardcoded roles** (the core ask) → permissions live in a `PermissionTemplate` row as JSON, so orgs can create any number of their own.
3. **Record ownership matters** (HubSpot/Pipedrive) → added `ASSIGNED` / `TEAM` / `ALL` visibility.
4. **Defence in depth** → field-level permissions (hide email/phone) inspired by how CRMs restrict sensitive contact data.

---

## 2. Key Design Decisions

| Decision | Why |
|---|---|
| **Permissions stored as JSON on a template** | Flexible — adding a permission needs no schema migration; orgs define their own templates. |
| **Permissions loaded from DB on every request** | Template edits take effect on the *next* request, matching the requirement. |
| **JWT carries only `userId` + `organisationId`** | Clients can never choose a tenant; org is derived server-side. |
| **Every lead query scoped by `organisationId`** | Hard multi-tenant isolation at the data layer. |
| **`ASSIGNED` visibility applied in the query** | Enforcement is in the DB query, not just hidden in the UI. |
| **Backend is the source of truth** | All protected routes check permissions server-side; the UI only mirrors them. |

---

## 3. Challenges & Improvements

- **Challenge:** Making template edits apply immediately without re-login. **Fix:** load the user's template fresh on each request instead of trusting the JWT.
- **Challenge:** Preventing privilege escalation. **Fix:** owners can't change their *own* assignment, templates are org-scoped, and assignees must belong to the same org.
- **Improvement (from research):** added **field-level permissions** (email/phone visibility enforced in API responses, search queries, update protection, and CSV exports) and a **TEAM** visibility option beyond the basic assigned/all.
- **Improvement:** live search with debounce, 1-click demo login accounts, and a modular codebase split into typed middleware, routes, and schemas (`backend/src/middleware`, `backend/src/routes`, `backend/src/types.ts`).

---

## 4. AI Usage

I used AI tools for research, planning, scaffolding, debugging and refactoring. I validated and adjusted the output — e.g. tightening the permission-enforcement logic, fixing type-safety issues, and restructuring compressed code into a readable, maintainable form. The architecture and security decisions are my own and were verified against the assignment requirements.

---

## 5. Stack

- **Frontend:** React + Vite + TypeScript
- **Backend:** Node.js + Express + TypeScript
- **Database:** PostgreSQL + Prisma
- **Auth:** JWT

---

## 6. Features

- Demo login (plus 1-click demo account switcher) for users across two independent organisations
- Owner-only permission-template create / edit / delete / assign
- Configurable permissions: `leads.view/create/edit/delete/export` + `leadVisibility` (`ASSIGNED` / `TEAM` / `ALL`) + field-level (`email` / `phone`)
- Permissions evaluated from the assigned template on every API request and reflected dynamically in the UI
- Lead CRUD, assignment, live search and CSV export (exports and search respect field permissions)
- Record-level visibility enforced in the backend query
- Backend enforcement for every protected operation + organisation scoping

---

## 7. Run Locally

**Requirements:** Node.js 20+, npm, PostgreSQL.

1. Create a PostgreSQL database, e.g. `crm_rbac`.
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` and `JWT_SECRET`.
3. Backend:

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run seed
npm run dev
```

4. Frontend (another terminal):

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL (normally http://localhost:5173). The dev server proxies `/api` to the backend at `http://localhost:4000`.

### Run tests

```bash
cd backend
npm test
```

---

## 8. Demo Accounts

All demo passwords: `Password123!`

| Organisation | Name | User | Role in demo |
|---|---|---|---|
| Acme Sales | Deepak Saini | owner@acme.test | Owner (full access, ALL visibility) |
| Acme Sales | Jitender | manager@acme.test | Manager — all leads, delete & export |
| Acme Sales | Riya Kapoor | senior@acme.test | Senior caller — TEAM leads, create & export |
| Acme Sales | Vipul | caller@acme.test | Junior caller — assigned leads, no phone field |
| Bright Sales | Kartik | owner@bright.test | Owner of a second org |
| Bright Sales | Ananya | rep@bright.test | Sales rep of a second org (assigned leads) |

> Try this: log in as `caller@acme.test` (limited), then as owner change the **Junior Caller** template (e.g. enable *delete* or *phone* field) — the caller's access changes on their next request without re-login.

---

## 9. Security Notes

- JWT identifies the user and organisation; clients cannot submit an organisation ID to select a tenant.
- Every lead query is scoped to the authenticated user's organisation.
- `ASSIGNED` / `TEAM` visibility is applied in the backend query, not just in the UI.
- Permissions are loaded from the database for each request, so template edits take effect on the next request.
- Only organisation owners can manage templates and assign templates.
- Users cannot edit their own permission assignment through the member-assignment endpoint.
- Field-level permissions strip `email`/`phone` from API responses and CSV exports when not permitted.
- Production deployment should add HTTPS, secure token storage, rate limiting, refresh-token rotation and audit logs.

---

## 10. API Overview

- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/members`
- `GET/POST /api/templates`
- `PUT/DELETE /api/templates/:id`
- `PUT /api/members/:id/template`
- `GET/POST /api/leads`
- `GET/PUT/DELETE /api/leads/:id`
- `GET /api/leads/export`

---

## 11. Permission Model

Each template contains:

```jsonc
{
  "leads": { "view": true, "create": false, "edit": true, "delete": false, "export": false },
  "leadVisibility": "ASSIGNED",        // ASSIGNED | TEAM | ALL
  "fields": { "email": true, "phone": false }
}
```

This is a focused assignment implementation, not a production-ready CRM.