import { useEffect, useState } from "react";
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
} from "lucide-react";

const api = async (path: string, token: string, opts: any = {}) => {
  const r = await fetch("/api" + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...opts.headers,
    },
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || "Request failed");
  }
  if (path.endsWith("/export")) return r.blob();
  return r.json();
};

const emptyPerm = {
  leads: { view: true, create: false, edit: false, delete: false, export: false },
  leadVisibility: "ASSIGNED",
  fields: { email: true, phone: true },
};

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [user, setUser] = useState<any>(null);
  const [email, setEmail] = useState("owner@acme.test");
  const [password, setPassword] = useState("Password123!");
  const [tab, setTab] = useState("leads");
  const [leads, setLeads] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({
    name: "",
    email: "",
    phone: "",
    company: "",
    status: "NEW",
    notes: "",
    assignedToId: "",
  });
  const [tpl, setTpl] = useState<any>({ name: "", permissions: emptyPerm });

  const run = async (fn: () => Promise<any>) => {
    try {
      setError("");
      return await fn();
    } catch (e: any) {
      setError(e.message);
      return null;
    }
  };

  const load = async (t = token) => {
    const me = await api("/auth/me", t);
    setUser(me);
    const [l, m] = await Promise.all([api("/leads", t), api("/members", t)]);
    setLeads(l);
    setMembers(m);
    if (me.isOwner) {
      setTemplates(await api("/templates", t));
    }
  };

  useEffect(() => {
    if (token) run(() => load());
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const t = setTimeout(() => {
      run(async () => setLeads(await api(`/leads?q=${encodeURIComponent(q)}`, token)));
    }, 300);
    return () => clearTimeout(t);
  }, [q, token]);

  const login = async (e: any) => {
    e.preventDefault();
    await run(async () => {
      const d = await api("/auth/login", "", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem("token", d.token);
      setToken(d.token);
    });
  };

  const logout = () => {
    localStorage.removeItem("token");
    setToken("");
    setUser(null);
  };

  const saveLead = async (e: any) => {
    e.preventDefault();
    await run(async () => {
      await api(editing ? `/leads/${editing.id}` : "/leads", token, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({ ...form, assignedToId: form.assignedToId || null }),
      });
      setModal(false);
      setEditing(null);
      await load();
    });
  };

  const openLead = (l: any = null) => {
    setEditing(l);
    setForm(
      l
        ? { ...l, assignedToId: l.assignedToId || "" }
        : { name: "", email: "", phone: "", company: "", status: "NEW", notes: "", assignedToId: "" }
    );
    setModal(true);
  };

  const saveTemplate = async (e: any) => {
    e.preventDefault();
    await run(async () => {
      await api(editing ? `/templates/${editing.id}` : "/templates", token, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(tpl),
      });
      setEditing(null);
      setTpl({ name: "", permissions: emptyPerm });
      setTemplates(await api("/templates", token));
    });
  };

  const assign = async (memberId: string, templateId: string) => {
    await run(async () => {
      await api(`/members/${memberId}/template`, token, {
        method: "PUT",
        body: JSON.stringify({ templateId }),
      });
      await load();
    });
  };

  const exportCsv = async () => {
    await run(async () => {
      const b = await api("/leads/export", token);
      const u = URL.createObjectURL(b);
      const a = document.createElement("a");
      a.href = u;
      a.download = "leads.csv";
      a.click();
      URL.revokeObjectURL(u);
    });
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this lead?")) return;
    await run(async () => {
      await api(`/leads/${id}`, token, { method: "DELETE" });
      await load();
    });
  };

  if (!token || !user)
    return (
      <main className="login">
        <form className="login-card" onSubmit={login}>
          <div className="brand">
            <Shield /> LeadDesk
          </div>
          <h1>Welcome back</h1>
          <p>Sign in to your organisation workspace.</p>
          {error && <div className="error">{error}</div>}
          <label>Email</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} />
          <label>Password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button className="primary">Sign in</button>
        </form>
      </main>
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
          onClick={() => setTab("leads")}
        >
          <Contact /> Leads
        </button>
        {user.isOwner && (
          <>
            <button
              className={tab === "templates" ? "nav active" : "nav"}
              onClick={() => setTab("templates")}
            >
              <Shield /> Permission templates
            </button>
            <button
              className={tab === "members" ? "nav active" : "nav"}
              onClick={() => setTab("members")}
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
            <h1>{tab === "leads" ? "Leads" : tab === "templates" ? "Permission templates" : "Team members"}</h1>
            <p>Manage your CRM workspace and access.</p>
          </div>
          <span className="pill">{user.template}</span>
        </header>
        {error && <div className="error">{error}</div>}

        {tab === "leads" && (
          <>
            <div className="toolbar">
              <div className="search">
                <Search />
                <input placeholder="Search leads..." value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="actions">
                {user.isOwner && (
                  <button onClick={exportCsv}>
                    <Download /> Export CSV
                  </button>
                )}
                <button className="primary" onClick={() => openLead()}>
                  <Plus /> New lead
                </button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Lead</th>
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
                        <small>{l.email || l.phone || "—"}</small>
                      </td>
                      <td>{l.company || "—"}</td>
                      <td>
                        <span className="status">{l.status}</span>
                      </td>
                      <td>{l.assignedTo?.name || members.find((m) => m.id === l.assignedToId)?.name || "Unassigned"}</td>
                      <td>
                        <button className="icon" onClick={() => openLead(l)}>
                          <Edit3 />
                        </button>
                        {user.isOwner && (
                          <button className="icon danger" onClick={() => remove(l.id)}>
                            <Trash2 />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!leads.length && <div className="empty">No leads found for this account.</div>}
            </div>
          </>
        )}

        {tab === "templates" && (
          <>
            <div className="toolbar">
              <p>Create reusable access rules for your team.</p>
              <button
                className="primary"
                onClick={() => {
                  setEditing(null);
                  setTpl({ name: "", permissions: JSON.parse(JSON.stringify(emptyPerm)) });
                }}
              >
                <Plus /> New template
              </button>
            </div>
            <div className="template-grid">
              {templates.map((t) => (
                <section className="panel" key={t.id}>
                  <div className="panel-head">
                    <h3>{t.name}</h3>
                    <span className="status">{t._count?.users || 0} members</span>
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
                  <button
                    onClick={() => {
                      setEditing(t);
                      setTpl({ name: t.name, permissions: t.permissions });
                    }}
                  >
                    Edit template
                  </button>
                </section>
              ))}
            </div>
            {(tpl.name || editing === null) && (
              <section className="panel editor">
                <h3>{editing ? "Edit template" : "Create template"}</h3>
                <form onSubmit={saveTemplate}>
                  <label>Template name</label>
                  <input value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} required />
                  <label>Lead visibility</label>
                  <select
                    value={tpl.permissions.leadVisibility}
                    onChange={(e) =>
                      setTpl({ ...tpl, permissions: { ...tpl.permissions, leadVisibility: e.target.value } })
                    }
                  >
                    <option value="ASSIGNED">Assigned leads only</option>
                    <option value="TEAM">Team's leads (assigned to anyone)</option>
                    <option value="ALL">All organisation leads</option>
                  </select>
                  <div className="checks">
                    {Object.keys(emptyPerm.leads).map((k) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={!!tpl.permissions.leads[k]}
                          onChange={(e) =>
                            setTpl({
                              ...tpl,
                              permissions: {
                                ...tpl.permissions,
                                leads: { ...tpl.permissions.leads, [k]: e.target.checked },
                              },
                            })
                          }
                        />
                        {k} leads
                      </label>
                    ))}
                  </div>
                  <label className="field-group-title">Visible contact fields</label>
                  <div className="checks">
                    {Object.keys(emptyPerm.fields).map((k) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={!!tpl.permissions.fields?.[k]}
                          onChange={(e) =>
                            setTpl({
                              ...tpl,
                              permissions: {
                                ...tpl.permissions,
                                fields: {
                                  ...(tpl.permissions.fields || emptyPerm.fields),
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
                  <button className="primary">Save template</button>
                  <button
                    type="button"
                    onClick={() => {
                      setTpl({ name: "", permissions: JSON.parse(JSON.stringify(emptyPerm)) });
                      setEditing(null);
                    }}
                  >
                    Clear
                  </button>
                </form>
              </section>
            )}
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
                        <span className="status">Owner access</span>
                      ) : (
                        <select value={m.template?.id || ""} onChange={(e) => assign(m.id, e.target.value)}>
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

      {modal && (
        <div className="overlay">
          <form className="modal" onSubmit={saveLead}>
            <h2>{editing ? "Edit lead" : "Create lead"}</h2>
            <label>Name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <label>Email</label>
            <input value={form.email || ""} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <label>Phone</label>
            <input value={form.phone || ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <label>Company</label>
            <input value={form.company || ""} onChange={(e) => setForm({ ...form, company: e.target.value })} />
            <label>Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option>NEW</option>
              <option>CONTACTED</option>
              <option>QUALIFIED</option>
              <option>LOST</option>
            </select>
            <label>Assign to</label>
            <select value={form.assignedToId} onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <label>Notes</label>
            <textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <div className="actions">
              <button type="button" onClick={() => setModal(false)}>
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