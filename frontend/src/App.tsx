import { useEffect, useRef, useState } from "react";
import {
  Shield,
  Users,
  Contact,
  LogOut,
  Plus,
  Search,
  Download,
  Trash2,
  Edit3,
  Check,
  Lock,
  RefreshCw,
} from "lucide-react";
import { api } from "./api";
import type {
  Lead,
  LeadFormState,
  LeadStatus,
  LeadVisibility,
  Member,
  PermissionTemplate,
  TemplatePermissions,
  UserProfile,
} from "./types";

const DEMO_ACCOUNTS = [
  { email: "owner@acme.test", label: "Acme Owner", role: "All Access" },
  { email: "manager@acme.test", label: "Acme Manager", role: "All + Export" },
  { email: "senior@acme.test", label: "Acme Senior", role: "Team Visibility" },
  { email: "caller@acme.test", label: "Acme Junior", role: "Assigned, No Phone" },
  { email: "owner@bright.test", label: "Bright Owner", role: "Org 2" },
  { email: "rep@bright.test", label: "Bright Rep", role: "Org 2 Assigned" },
];

const emptyPerm = (): TemplatePermissions => ({
  leads: { view: true, create: false, edit: false, delete: false, export: false },
  leadVisibility: "ASSIGNED",
  fields: { email: true, phone: true },
});

const emptyLeadForm = (): LeadFormState => ({
  name: "",
  email: "",
  phone: "",
  company: "",
  status: "NEW",
  notes: "",
  assignedToId: "",
});

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [email, setEmail] = useState("owner@acme.test");
  const [password, setPassword] = useState("Password123!");
  const [tab, setTab] = useState<"leads" | "templates" | "members">("leads");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [templates, setTemplates] = useState<PermissionTemplate[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [leadForm, setLeadForm] = useState<LeadFormState>(emptyLeadForm());

  const [editingTemplate, setEditingTemplate] = useState<PermissionTemplate | null>(null);
  const [tplForm, setTplForm] = useState<{
    name: string;
    permissions: TemplatePermissions;
  }>({ name: "", permissions: emptyPerm() });

  const skipInitialSearch = useRef(true);

  const logout = () => {
    localStorage.removeItem("token");
    setToken("");
    setUser(null);
    setLeads([]);
    setMembers([]);
    setTemplates([]);
    setTab("leads");
    setQ("");
    setError("");
    setNotice("");
  };

  const run = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      setError("");
      return await fn();
    } catch (e: unknown) {
      const err = e as Error & { status?: number };
      if (err.status === 401) {
        logout();
      }
      setError(err.message || "Request failed");
      return null;
    }
  };

  const load = async (t = token, search = q) => {
    const me = await api<UserProfile>("/auth/me", t);
    setUser(me);

    const canViewLeads = Boolean(me.permissions?.leads?.view);
    const [leadRows, memberRows] = await Promise.all([
      canViewLeads
        ? api<Lead[]>(`/leads${search ? `?q=${encodeURIComponent(search)}` : ""}`, t)
        : Promise.resolve([] as Lead[]),
      api<Member[]>("/members", t),
    ]);

    setLeads(leadRows);
    setMembers(memberRows);

    if (me.isOwner) {
      setTemplates(await api<PermissionTemplate[]>("/templates", t));
    } else {
      setTemplates([]);
      if (tab !== "leads") setTab("leads");
    }
  };

  useEffect(() => {
    if (token) {
      skipInitialSearch.current = true;
      run(() => load(token, ""));
    }
  }, [token]);

  useEffect(() => {
    if (!token || !user?.permissions?.leads?.view) return;
    if (skipInitialSearch.current) {
      skipInitialSearch.current = false;
      return;
    }
    const timer = setTimeout(() => {
      run(async () => {
        const rows = await api<Lead[]>(`/leads?q=${encodeURIComponent(q)}`, token);
        setLeads(rows);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [q, token, user?.permissions?.leads?.view]);

  const signInWith = async (loginEmail: string, loginPassword: string) => {
    await run(async () => {
      setNotice("");
      const data = await api<{ token: string; user: UserProfile }>("/auth/login", "", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      localStorage.setItem("token", data.token);
      setQ("");
      setTab("leads");
      setToken(data.token);
    });
  };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    await signInWith(email, password);
  };

  const refreshAccess = async () => {
    await run(async () => {
      await load();
      setNotice("Synced latest permissions and data.");
    });
  };

  const saveLead = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(async () => {
      const canEmail = user?.permissions?.fields?.email !== false;
      const canPhone = user?.permissions?.fields?.phone !== false;
      const payload: Record<string, unknown> = {
        name: leadForm.name,
        company: leadForm.company,
        status: leadForm.status,
        notes: leadForm.notes,
        assignedToId: leadForm.assignedToId || null,
      };
      if (canEmail) payload.email = leadForm.email;
      if (canPhone) payload.phone = leadForm.phone;

      await api(editingLead ? `/leads/${editingLead.id}` : "/leads", token, {
        method: editingLead ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      setLeadModalOpen(false);
      setEditingLead(null);
      await load();
      setNotice(editingLead ? "Lead updated." : "Lead created.");
    });
  };

  const openLeadModal = (lead: Lead | null = null) => {
    setEditingLead(lead);
    setLeadForm(
      lead
        ? {
            name: lead.name || "",
            email: lead.email || "",
            phone: lead.phone || "",
            company: lead.company || "",
            status: lead.status || "NEW",
            notes: lead.notes || "",
            assignedToId: lead.assignedToId || "",
          }
        : emptyLeadForm()
    );
    setLeadModalOpen(true);
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(async () => {
      await api(editingTemplate ? `/templates/${editingTemplate.id}` : "/templates", token, {
        method: editingTemplate ? "PUT" : "POST",
        body: JSON.stringify(tplForm),
      });
      const wasEditing = Boolean(editingTemplate);
      setEditingTemplate(null);
      setTplForm({ name: "", permissions: emptyPerm() });
      await load();
      setNotice(wasEditing ? "Permission template updated." : "Permission template created.");
    });
  };

  const deleteTemplate = async (template: PermissionTemplate) => {
    if (!confirm(`Delete template "${template.name}"?`)) return;
    await run(async () => {
      await api(`/templates/${template.id}`, token, { method: "DELETE" });
      if (editingTemplate?.id === template.id) {
        setEditingTemplate(null);
        setTplForm({ name: "", permissions: emptyPerm() });
      }
      await load();
      setNotice(`Template "${template.name}" deleted.`);
    });
  };

  const assignTemplate = async (memberId: string, templateId: string) => {
    await run(async () => {
      await api(`/members/${memberId}/template`, token, {
        method: "PUT",
        body: JSON.stringify({ templateId }),
      });
      await load();
      setNotice("Member template updated.");
    });
  };

  const exportCsv = async () => {
    await run(async () => {
      const query = q ? `?q=${encodeURIComponent(q)}` : "";
      const blob = await api<Blob>(`/leads/export${query}`, token);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "leads.csv";
      link.click();
      URL.revokeObjectURL(url);
    });
  };

  const removeLead = async (id: string) => {
    if (!confirm("Delete this lead?")) return;
    await run(async () => {
      await api(`/leads/${id}`, token, { method: "DELETE" });
      await load();
      setNotice("Lead deleted.");
    });
  };

  if (!token || !user) {
    return (
      <main className="login">
        <div className="login-stack">
          <form className="login-card" onSubmit={login}>
            <div className="brand">
              <Shield /> LeadDesk
            </div>
            <h1>Welcome back</h1>
            <p>Sign in to your organisation workspace.</p>
            {error && <div className="error">{error}</div>}
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button className="primary">Sign in</button>
          </form>

          <section className="demo-card">
            <div className="demo-head">
              <strong>Demo accounts</strong>
              <small>Password: Password123!</small>
            </div>
            <div className="demo-grid">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="demo-btn"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("Password123!");
                    signInWith(acc.email, "Password123!");
                  }}
                >
                  <span>{acc.label}</span>
                  <small>{acc.role}</small>
                </button>
              ))}
            </div>
          </section>
        </div>
      </main>
    );
  }

  const perms = user.permissions;
  const canView = Boolean(perms?.leads?.view);
  const canCreate = Boolean(perms?.leads?.create);
  const canEdit = Boolean(perms?.leads?.edit);
  const canDelete = Boolean(perms?.leads?.delete);
  const canExport = Boolean(perms?.leads?.export);
  const canSeeEmail = perms?.fields?.email !== false;
  const canSeePhone = perms?.fields?.phone !== false;

  const activeActions = (["view", "create", "edit", "delete", "export"] as const).filter(
    (act) => perms?.leads?.[act]
  );

  return (
    <div className="app">
      <aside>
        <div className="brand">
          <Shield /> LeadDesk
        </div>
        <div className="org">{user.organisation}</div>
        <button
          className={tab === "leads" ? "nav active" : "nav"}
          onClick={() => {
            setNotice("");
            setTab("leads");
          }}
        >
          <Contact /> Leads
        </button>
        {user.isOwner && (
          <>
            <button
              className={tab === "templates" ? "nav active" : "nav"}
              onClick={() => {
                setNotice("");
                setTab("templates");
              }}
            >
              <Shield /> Permission templates
            </button>
            <button
              className={tab === "members" ? "nav active" : "nav"}
              onClick={() => {
                setNotice("");
                setTab("members");
              }}
            >
              <Users /> Team members
            </button>
          </>
        )}
        <div className="bottom">
          <b>{user.name}</b>
          <small>{user.email}</small>
          <button className="nav" onClick={logout}>
            <LogOut /> Sign out
          </button>
        </div>
      </aside>

      <main className="content">
        <header>
          <div>
            <h1>
              {tab === "leads"
                ? "Leads"
                : tab === "templates"
                  ? "Permission templates"
                  : "Team members"}
            </h1>
            <p>Manage your CRM workspace and access.</p>
          </div>
          <div className="header-right">
            <span className="pill">{user.template}</span>
            <button type="button" className="refresh-btn" onClick={refreshAccess}>
              <RefreshCw /> Refresh
            </button>
          </div>
        </header>

        <div className="perm-bar">
          <span>
            <b>Visibility:</b> {perms?.leadVisibility || "ASSIGNED"}
          </span>
          <span>
            <b>Allowed:</b>{" "}
            {activeActions.length ? activeActions.join(", ") : "none"}
          </span>
          <span>
            <b>Fields:</b>{" "}
            {[canSeeEmail && "email", canSeePhone && "phone"]
              .filter(Boolean)
              .join(", ") || "contact fields hidden"}
          </span>
        </div>

        {error && <div className="error">{error}</div>}
        {notice && <div className="notice">{notice}</div>}

        {tab === "leads" && (
          <>
            {!canView ? (
              <div className="panel empty-perm">
                <Lock />
                <h3>Leads access restricted</h3>
                <p>
                  Your assigned template (<b>{user.template}</b>) does not include{" "}
                  <code>leads.view</code> permission.
                </p>
              </div>
            ) : (
              <>
                <div className="toolbar">
                  <div className="search">
                    <Search />
                    <input
                      placeholder="Search leads..."
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                    />
                  </div>
                  <div className="actions">
                    {canExport && (
                      <button onClick={exportCsv}>
                        <Download /> Export CSV
                      </button>
                    )}
                    {canCreate && (
                      <button className="primary" onClick={() => openLeadModal()}>
                        <Plus /> New lead
                      </button>
                    )}
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Lead</th>
                        <th>Contact</th>
                        <th>Company</th>
                        <th>Status</th>
                        <th>Assigned to</th>
                        <th> </th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.map((l) => (
                        <tr key={l.id}>
                          <td>
                            <b>{l.name}</b>
                            {l.notes && <small>{l.notes}</small>}
                          </td>
                          <td>
                            <div className="contact-cell">
                              {canSeeEmail ? (
                                <span>{l.email || "—"}</span>
                              ) : (
                                <span className="restricted-tag">
                                  <Lock /> Email hidden
                                </span>
                              )}
                              {canSeePhone ? (
                                <small>{l.phone || "—"}</small>
                              ) : (
                                <small className="restricted-tag">
                                  <Lock /> Phone hidden
                                </small>
                              )}
                            </div>
                          </td>
                          <td>{l.company || "—"}</td>
                          <td>
                            <span className="status">{l.status}</span>
                          </td>
                          <td>
                            {l.assignedTo?.name ||
                              members.find((m) => m.id === l.assignedToId)?.name ||
                              "Unassigned"}
                          </td>
                          <td className="row-actions">
                            {canEdit && (
                              <button
                                className="icon"
                                title="Edit lead"
                                onClick={() => openLeadModal(l)}
                              >
                                <Edit3 />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                className="icon danger"
                                title="Delete lead"
                                onClick={() => removeLead(l.id)}
                              >
                                <Trash2 />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!leads.length && (
                    <div className="empty">No leads found for this account.</div>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {tab === "templates" && (
          <>
            <div className="toolbar">
              <p>Create reusable access rules for your team.</p>
              <button
                className="primary"
                onClick={() => {
                  setEditingTemplate(null);
                  setTplForm({ name: "", permissions: emptyPerm() });
                }}
              >
                <Plus /> New template
              </button>
            </div>
            <div className="template-grid">
              {templates.map((t) => {
                const memberCount = t._count?.users || 0;
                return (
                  <section className="panel" key={t.id}>
                    <div className="panel-head">
                      <h3>{t.name}</h3>
                      <span className="status">{memberCount} members</span>
                    </div>
                    <p>
                      Lead visibility: <b>{t.permissions.leadVisibility}</b>
                    </p>
                    <div className="perm-list">
                      {Object.entries(t.permissions.leads).map(([k, v]) => (
                        <span key={k}>
                          {v ? <Check /> : "—"} {k}
                        </span>
                      ))}
                    </div>
                    {t.permissions.fields && (
                      <p className="fields-note">
                        Visible fields:{" "}
                        <b>
                          {Object.entries(t.permissions.fields)
                            .filter(([, v]) => v)
                            .map(([k]) => k)
                            .join(", ") || "none"}
                        </b>
                      </p>
                    )}
                    <div className="card-actions">
                      <button
                        onClick={() => {
                          setEditingTemplate(t);
                          setTplForm({
                            name: t.name,
                            permissions: {
                              leads: { ...t.permissions.leads },
                              leadVisibility: t.permissions.leadVisibility,
                              fields: {
                                email: t.permissions.fields?.email ?? true,
                                phone: t.permissions.fields?.phone ?? true,
                              },
                            },
                          });
                        }}
                      >
                        Edit template
                      </button>
                      <button
                        type="button"
                        className="danger-btn"
                        disabled={memberCount > 0}
                        title={
                          memberCount > 0
                            ? "Unassign members before deleting"
                            : "Delete template"
                        }
                        onClick={() => deleteTemplate(t)}
                      >
                        <Trash2 /> Delete
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>

            <section className="panel editor">
              <h3>
                {editingTemplate
                  ? `Edit template: ${editingTemplate.name}`
                  : "Create template"}
              </h3>
              <form onSubmit={saveTemplate}>
                <label>Template name</label>
                <input
                  value={tplForm.name}
                  onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                  placeholder="e.g. Regional Manager"
                  required
                  minLength={2}
                  maxLength={60}
                />
                <label>Lead visibility</label>
                <select
                  value={tplForm.permissions.leadVisibility}
                  onChange={(e) =>
                    setTplForm({
                      ...tplForm,
                      permissions: {
                        ...tplForm.permissions,
                        leadVisibility: e.target.value as LeadVisibility,
                      },
                    })
                  }
                >
                  <option value="ASSIGNED">Assigned leads only</option>
                  <option value="TEAM">Team&apos;s leads (assigned to anyone)</option>
                  <option value="ALL">All organisation leads</option>
                </select>
                <div className="checks">
                  {(["view", "create", "edit", "delete", "export"] as const).map(
                    (k) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={!!tplForm.permissions.leads[k]}
                          onChange={(e) =>
                            setTplForm({
                              ...tplForm,
                              permissions: {
                                ...tplForm.permissions,
                                leads: {
                                  ...tplForm.permissions.leads,
                                  [k]: e.target.checked,
                                },
                              },
                            })
                          }
                        />
                        {k} leads
                      </label>
                    )
                  )}
                </div>
                <label className="field-group-title">Visible contact fields</label>
                <div className="checks">
                  {(["email", "phone"] as const).map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        checked={!!tplForm.permissions.fields?.[k]}
                        onChange={(e) =>
                          setTplForm({
                            ...tplForm,
                            permissions: {
                              ...tplForm.permissions,
                              fields: {
                                email: tplForm.permissions.fields?.email ?? true,
                                phone: tplForm.permissions.fields?.phone ?? true,
                                [k]: e.target.checked,
                              },
                            },
                          })
                        }
                      />
                      {k}
                    </label>
                  ))}
                </div>
                <button className="primary">
                  {editingTemplate ? "Update template" : "Save template"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTplForm({ name: "", permissions: emptyPerm() });
                    setEditingTemplate(null);
                  }}
                >
                  {editingTemplate ? "Cancel edit" : "Clear"}
                </button>
              </form>
            </section>
          </>
        )}

        {tab === "members" && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Account type</th>
                  <th>Permission template</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <b>{m.name}</b>
                      <small>{m.email}</small>
                    </td>
                    <td>{m.isOwner ? "Owner" : "Team member"}</td>
                    <td>
                      {m.isOwner ? (
                        <span className="status">
                          {m.template?.name || "Owner access"}
                        </span>
                      ) : (
                        <select
                          value={m.template?.id || ""}
                          onChange={(e) => assignTemplate(m.id, e.target.value)}
                        >
                          <option value="" disabled>
                            Select template...
                          </option>
                          {templates.map((t) => (
                            <option value={t.id} key={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {leadModalOpen && (
        <div className="overlay">
          <form className="modal" onSubmit={saveLead}>
            <h2>{editingLead ? "Edit lead" : "Create lead"}</h2>
            <label>Name</label>
            <input
              required
              value={leadForm.name}
              onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })}
            />
            {canSeeEmail && (
              <>
                <label>Email</label>
                <input
                  type="email"
                  value={leadForm.email}
                  onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
                />
              </>
            )}
            {canSeePhone && (
              <>
                <label>Phone</label>
                <input
                  value={leadForm.phone}
                  onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })}
                />
              </>
            )}
            <label>Company</label>
            <input
              value={leadForm.company}
              onChange={(e) => setLeadForm({ ...leadForm, company: e.target.value })}
            />
            <label>Status</label>
            <select
              value={leadForm.status}
              onChange={(e) =>
                setLeadForm({ ...leadForm, status: e.target.value as LeadStatus })
              }
            >
              <option value="NEW">NEW</option>
              <option value="CONTACTED">CONTACTED</option>
              <option value="QUALIFIED">QUALIFIED</option>
              <option value="LOST">LOST</option>
            </select>
            <label>Assign to</label>
            <select
              value={leadForm.assignedToId}
              onChange={(e) =>
                setLeadForm({ ...leadForm, assignedToId: e.target.value })
              }
            >
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <label>Notes</label>
            <textarea
              value={leadForm.notes}
              onChange={(e) => setLeadForm({ ...leadForm, notes: e.target.value })}
            />
            <div className="actions">
              <button
                type="button"
                onClick={() => {
                  setLeadModalOpen(false);
                  setEditingLead(null);
                }}
              >
                Cancel
              </button>
              <button className="primary">Save lead</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
