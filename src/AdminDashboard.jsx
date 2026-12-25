import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowDown, BarChart3, Bell, Check, CheckCircle2,
  ChevronLeft, ChevronRight, ClipboardList, Download, Eye, EyeOff, FileText, Filter,
  GraduationCap, LayoutDashboard, LogOut, Mail, MapPin, Plus, RefreshCw, Search,
  Settings, ShieldCheck, UserCog, Users, Trash2, X
} from "lucide-react";
import "./admin.css";

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "include",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers }
  });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}

function Button({ children, kind = "secondary", ...props }) {
  return <button className={`admin-btn admin-btn-${kind}`} {...props}>{children}</button>;
}

function StatCard({ label, value, icon: Icon, accent }) {
  return <article className={`stat-card stat-${accent}`}><span className="stat-icon"><Icon size={19}/></span><small>{label}</small><strong>{Number(value || 0).toLocaleString()}</strong></article>;
}

function Chart({ title, rows = [], empty = "No records yet" }) {
  const max = Math.max(1, ...rows.map(row => Number(row.value || 0)));
  return <section className="admin-panel chart-panel"><div className="panel-heading"><h3>{title}</h3><BarChart3 size={18}/></div>
    {rows.length ? <div className="bar-chart">{rows.map((row, index) => <div className="bar-row" key={`${row.label}-${index}`}><span title={row.label}>{row.label}</span><div className="bar-track"><i style={{ width: `${Math.max(3, Number(row.value || 0) / max * 100)}%` }}/></div><b>{Number(row.value || 0)}</b></div>)}</div> : <div className="admin-empty">{empty}</div>}
  </section>;
}

function Empty({ children }) { return <div className="admin-empty"><ClipboardList size={24}/><span>{children}</span></div>; }

function PresentationViewer({ item, onClose }) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewFormat, setPreviewFormat] = useState("");
  const [error, setError] = useState("");
  const extension = item?.proposalFileName?.split(".").pop()?.toLowerCase();
  const isPdf = extension === "pdf";
  const fileFormat = extension === "ppt" ? "PPT" : extension === "pptx" ? "PPTX" : "PDF";
  useEffect(() => {
    if (!item?.proposalFileUrl) return;
    const controller = new AbortController();
    let objectUrl = "";
    setPreviewUrl(""); setPreviewHtml(""); setPreviewFormat(""); setError("");
    fetch(item.proposalFileUrl, { credentials: "include", signal: controller.signal })
      .then(async response => {
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || "The presentation preview could not be opened.");
        }
        const contentType = response.headers.get("content-type") || "";
        const format = response.headers.get("x-preview-format") || (contentType.includes("text/html") ? "html-fallback" : "pdf");
        if (contentType.includes("text/html")) return { html: await response.text(), format };
        return { blob: await response.blob(), format };
      })
      .then(preview => {
        setPreviewFormat(preview.format);
        if (preview.html) setPreviewHtml(preview.html);
        else { objectUrl = URL.createObjectURL(preview.blob); setPreviewUrl(objectUrl); }
      })
      .catch(previewError => { if (previewError.name !== "AbortError") setError(previewError.message); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [item?.proposalFileUrl]);
  const fileMissing = error.toLowerCase().includes("uploaded file is missing from server storage");
  if (!item) return null;
  return <div className="modal-backdrop presentation-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <section className="presentation-modal"><header><div><span className="admin-eyebrow">TEAM PRESENTATION</span><h2>{item.teamName} · {item.proposalFileName}</h2><p>{isPdf ? "PDF preview" : previewFormat === "html-fallback" ? "Quick inline preview (PDF conversion unavailable)" : "Converted from PowerPoint to PDF · inline preview"}</p></div><div style={{ display: "flex", alignItems: "center", gap: 8 }}>{!error && !isPdf && previewUrl && <a className="admin-btn admin-btn-secondary" href={`${item.proposalFileUrl}?download=pdf`}><Download size={15}/> Download PDF</a>}{!error && <a className="admin-btn admin-btn-secondary" href={`${item.proposalFileUrl}?download=1`}><Download size={15}/> Download {fileFormat}</a>}<button className="icon-btn" onClick={onClose} aria-label="Close presentation"><X size={19}/></button></div></header>
      {error ? <div className="presentation-error"><span>{fileMissing ? "This registration's uploaded PPT/PDF file was not found in server storage or database backup." : error}</span>{!fileMissing && !isPdf && <a className="admin-btn admin-btn-primary" href={`/api/admin/registrations/${item.id}/powerpoint`}>Open in PowerPoint app</a>}</div> : previewHtml ? <iframe className="presentation-frame" srcDoc={previewHtml} sandbox="" title={`Preview ${item.proposalFileName}`}/> : previewUrl ? <iframe className="presentation-frame" src={previewUrl} title={`Preview ${item.proposalFileName}`}/> : <div className="presentation-loading"><span className="admin-spinner"/> {isPdf ? "Preparing preview..." : "Converting PowerPoint to PDF preview..."}</div>}
    </section>
  </div>;
}

export function AdminLogin() {
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => { api("/api/admin/logout", { method: "POST" }).catch(() => {}); }, []);
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await api("/api/admin/login", { method: "POST", body: JSON.stringify({ loginId, password }) }); navigate("/admin/dashboard", { replace: true }); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const forgotPassword = async () => {
    setNotice(""); setError("");
    try { const data = await api("/api/admin/forgot-password", { method: "POST", body: JSON.stringify({ loginId }) }); setNotice(data.message); }
    catch (err) { setError(err.message); }
  };
  return <main className="admin-login-page"><div className="login-decoration"/><form className="admin-login-card" onSubmit={submit}>
    <Link to="/" className="admin-login-brand"><img src="/ssvgi-logo.jpeg" alt="SSVGI"/><span>SSVGI <b>ADMIN</b></span></Link>
    <span className="admin-eyebrow">AI YOUNG INNOVATORS | SCHOOL CATEGORY</span><h1>Welcome back</h1><p>Sign in to manage registrations, submissions, and selection rounds.</p>
    {error && <div className="admin-alert admin-alert-error"><AlertTriangle size={17}/>{error}</div>}{notice && <div className="admin-alert admin-alert-info">{notice}</div>}
    <label>Username, email or phone<input autoComplete="username" value={loginId} onChange={e => setLoginId(e.target.value)} placeholder="Enter your login ID" required/></label>
    <label>Password<span className="password-field"><input type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label>
    <button className="admin-btn admin-btn-primary admin-login-submit" disabled={busy}>{busy ? <><span className="admin-spinner"/> Signing in...</> : "Sign in"}</button>
    <button type="button" className="forgot-link" onClick={forgotPassword}>Forgot password?</button>
    <Link to="/" className="login-back">Back to website</Link>
  </form></main>;
}

function OverviewPage({ profile }) {
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const refresh = () => Promise.all([api("/api/admin/overview"), profile.role === "Judge" ? Promise.resolve(null) : api("/api/admin/analytics")]).then(([overview, reports]) => { setStats(overview); setAnalytics(reports); }).catch(err => setError(err.message));
    refresh();
    const interval = setInterval(refresh, 10000);
    return () => clearInterval(interval);
  }, [profile.role]);
  if (error) return <div className="admin-alert admin-alert-error"><AlertTriangle size={17}/>{error}</div>;
  if (!stats) return <div className="admin-skeleton-grid">{Array.from({ length: 8 }, (_, i) => <div key={i}/>)}</div>;
  return <div className="admin-page-content">
    <div className="stats-grid">
      <StatCard label="Total registrations" value={stats.total} icon={Users} accent="blue"/>
      <StatCard label="Class 11 registrations" value={stats.class11} icon={GraduationCap} accent="purple"/>
      <StatCard label="Class 12 registrations" value={stats.class12} icon={GraduationCap} accent="gold"/>
      <StatCard label="Pending" value={stats.pending} icon={ClipboardList} accent="slate"/>
      <StatCard label="PPT / PDF received" value={stats.pptSubmissions} icon={FileText} accent="blue"/>
      <StatCard label="Round 1 shortlisted" value={stats.shortlisted} icon={Check} accent="green"/>
    </div>
    {analytics && <div className="chart-grid"><Chart title="Class 11th / 12th registrations" rows={analytics.categories}/><Chart title="Registrations by theme" rows={analytics.themes}/><Chart title="PPT / PDF submissions" rows={analytics.submissions}/><Chart title="Online Round 1 status" rows={analytics.rounds}/><Chart title="Daily registration trend" rows={analytics.daily}/></div>}
    {profile.role === "Judge" && <div className="admin-note"><ShieldCheck size={17}/> Your dashboard shows only teams assigned to your judge account.</div>}
  </div>;
}

function RegistrationDetails({ id, onClose, onChanged, notify, role }) {
  const [item, setItem] = useState(null);
  const [showPresentation, setShowPresentation] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api(`/api/admin/registrations/${id}`).then(setItem).catch(err => setError(err.message)); }, [id]);
  const updateStatus = async status => {
    try { await api(`/api/admin/registrations/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }); notify("Registration status updated."); onChanged(); setItem(current => ({ ...current, status })); }
    catch (err) { setError(err.message); }
  };
  return <><div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className="details-modal">
    <div className="details-modal-head"><div><span className="admin-eyebrow">TEAM PROFILE</span><h2>{item?.teamName || "Registration details"}</h2></div><button className="icon-btn" onClick={onClose}><X size={19}/></button></div>
    {error && <div className="admin-alert admin-alert-error">{error}</div>}
    {!item ? <div className="admin-skeleton detail-skeleton"/> : <>
      <div className="detail-status-row"><span className="registration-code">SSVGI-2027-{String(item.id).padStart(5, "0")}</span><select disabled={role === "Judge"} value={item.status} onChange={e => updateStatus(e.target.value)}><option>Pending</option><option>Submitted</option><option>Approved</option><option>Rejected</option><option>Shortlisted</option><option>Not selected</option></select></div>
      <div className="details-grid">
        <Detail title="Registration" rows={[["Date", new Date(item.createdAt).toLocaleString()], ["Category", item.category], ["Team size", `${item.teamSize} students`], ["Status", item.status]]}/>
        <Detail title="Team leader" rows={[["Name", item.leaderName], ["Email", item.leaderEmail], ["Phone", item.leaderPhone], ["Class / year", item.leaderClass || "Not provided"], ["School / college", item.institution]]}/>
        <Detail title="Project" rows={[["Focus area", item.theme], ["Activity", item.activity], ["Title", item.projectTitle], ["Problem", item.problemStatement], ["Proposed solution", item.solution], ["AI tools / technologies", item.technologyTools || "Not provided"], ["Expected outcome", item.expectedOutcome || "Not provided"], ["Project URL", item.projectUrl || "Not provided"], ["GitHub", item.githubUrl || "Not provided"]]}/>
      </div>
      <section className="detail-block"><h3>Team members</h3><div className="member-detail-list">{(Array.isArray(item.members) ? item.members : []).map((member, i) => <article key={i}><b>{member.name || `Member ${i + 1}`}</b><span>Class {member.studentClass || "Not provided"}</span><span>{member.email || "No email provided"}</span><span>{member.phone || "No phone provided"}</span></article>)}</div></section>
      <section className="detail-block"><h3>Submissions</h3>{item.proposalFileUrl ? <button className="admin-file-link presentation-open-button" onClick={() => setShowPresentation(true)}><Eye size={17}/>{item.proposalFileName || "Open PPT / PDF"}<span>Open preview</span></button> : <p>No PPT or PDF uploaded.</p>}<small>Submitted: {new Date(item.createdAt).toLocaleString()}</small></section>
      <section className="detail-block"><h3>Online Round 1</h3><div className="round-summary">{(item.rounds || []).map(round => <div key={round.roundNumber}><b>Online Round 1</b><span>{round.status}</span></div>)}</div></section>
      {item.evaluations?.length > 0 && <section className="detail-block"><h3>Judge evaluations</h3>{item.evaluations.map(evaluation => <article className="evaluation-summary" key={evaluation.id}><b>Round {evaluation.roundNumber} | {evaluation.judgeName}</b><span>Total: {evaluation.problemScore + evaluation.innovationScore + evaluation.aiToolsScore + evaluation.prototypeScore + evaluation.presentationScore} / 100</span><p>{evaluation.remarks || "No remarks"}</p></article>)}</section>}
    </>}
  </section></div>{showPresentation && item && <PresentationViewer item={item} onClose={() => setShowPresentation(false)}/>}</>;
}

function Detail({ title, rows }) {
  return <section className="detail-block"><h3>{title}</h3>{rows.map(([label, value]) => <div className="detail-row" key={label}><small>{label}</small><span>{value || "Not provided"}</span></div>)}</section>;
}

function RegistrationsPage({ profile, notify, onChanged }) {
  const [filters, setFilters] = useState({ themes: [], statuses: [] });
  const [theme, setTheme] = useState(""); const [status, setStatus] = useState("");
  const [search, setSearch] = useState(""); const [direction, setDirection] = useState("desc"); const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pages: 1 }); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [selected, setSelected] = useState(null);
  useEffect(() => { api("/api/admin/filters").then(setFilters).catch(() => {}); }, []);
  const load = async (showLoading = true) => {
    if (showLoading) setBusy(true); setError("");
    try { const params = new URLSearchParams({ page: String(page), limit: "20", direction }); if (theme) params.set("theme", theme); if (status) params.set("status", status); if (search.trim()) params.set("search", search.trim()); setData(await api(`/api/admin/registrations?${params}`)); }
    catch (err) { setError(err.message); } finally { if (showLoading) setBusy(false); }
  };
  useEffect(() => { load(); }, [theme, status, search, page, direction]);
  useEffect(() => {
    const interval = setInterval(() => { if (document.visibilityState === "visible") load(false); }, 10000);
    return () => clearInterval(interval);
  }, [theme, status, search, page, direction]);
  const exportCsv = async () => {
    try {
      const params = new URLSearchParams({ export: "1", direction }); if (theme) params.set("theme", theme); if (status) params.set("status", status); if (search.trim()) params.set("search", search.trim());
      const result = await api(`/api/admin/registrations?${params}`);
      const columns = ["registrationCode", "teamName", "leaderName", "leaderEmail", "leaderPhone", "leaderClass", "institution", "institutionType", "category", "teamSize", "members", "theme", "activity", "projectTitle", "problemStatement", "solution", "technologyTools", "expectedOutcome", "projectUrl", "githubUrl", "proposalFileName", "proposalFileUrl", "status", "event", "createdAt"];
      const valueFor = (row, column) => column === "members" ? (Array.isArray(row.members) ? row.members.map(member => `${member.name || ""} (Class ${member.studentClass || ""}; ${member.email || ""}; ${member.phone || ""})`).join(" | ") : "") : row[column];
      const escape = value => `"${String(value ?? "").replaceAll('"', '""')}"`;
      const csv = [columns.join(","), ...result.items.map(row => columns.map(column => escape(valueFor(row, column))).join(","))].join("\n");
      const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); link.download = "ssvgi-registrations.csv"; link.click(); URL.revokeObjectURL(link.href);
    } catch (err) { setError(err.message); }
  };
  return <div className="admin-page-content"><div className="admin-toolbar"><div className="admin-search"><Search size={17}/><input value={search} onChange={e => { setPage(1); setSearch(e.target.value); }} placeholder="Search team, registration ID, leader"/></div>
    <select value={theme} onChange={e => { setPage(1); setTheme(e.target.value); }}><option value="">All themes</option>{filters.themes.map(value => <option key={value}>{value}</option>)}</select>
    <select value={status} onChange={e => { setPage(1); setStatus(e.target.value); }}><option value="">All statuses</option>{filters.statuses.map(value => <option key={value}>{value}</option>)}</select>
    <select value={direction} onChange={e => setDirection(e.target.value)}><option value="desc">Newest first</option><option value="asc">Oldest first</option></select>
    <Button onClick={exportCsv}><Download size={16}/> Export CSV</Button><Button onClick={load}><RefreshCw size={16}/> Refresh</Button>
  </div>
  {error && <div className="admin-alert admin-alert-error">{error}</div>}
  <section className="admin-panel table-panel"><div className="panel-heading"><div><h3>All registrations</h3><p>{data.total} teams · auto-updates every 10 seconds</p></div><span className="live-sync"><i/> Live</span></div>
    <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Registration</th><th>Team / project</th><th>Leader</th><th>School / college</th><th>Category</th><th>Theme</th><th>Registered</th><th>Status</th><th></th></tr></thead><tbody>
      {data.items.map(row => <tr key={row.id}><td><b className="code-label">{row.registrationCode}</b><small>Team of {row.teamSize}</small></td><td><b>{row.teamName}</b><small>{row.projectTitle}</small></td><td>{row.leaderName}<small>{row.leaderEmail}</small></td><td>{row.institution}<small>Class {row.leaderClass || "-"}</small></td><td><span className="category-pill">{row.category}</span></td><td>{row.theme}</td><td>{new Date(row.createdAt).toLocaleDateString()}</td><td><select className={`status-pill status-${String(row.status).toLowerCase().replaceAll(" ", "-")}`} value={row.status} disabled={profile.role === "Judge"} onChange={async e => { try { await api(`/api/admin/registrations/${row.id}/status`, { method: "PATCH", body: JSON.stringify({ status: e.target.value }) }); notify("Registration status saved."); onChanged(); load(); } catch (err) { setError(err.message); } }}><option>Pending</option><option>Submitted</option><option>Approved</option><option>Rejected</option><option>Shortlisted</option><option>Not selected</option></select></td><td><div style={{ display: "flex", gap: 5 }}><button className="icon-btn" title="View details" onClick={() => setSelected(row.id)}><Eye size={17}/></button>{profile.role !== "Judge" && <button className="icon-btn danger-icon" title="Permanently delete team" aria-label={`Delete ${row.teamName}`} onClick={async () => { if (!window.confirm(`Permanently delete ${row.teamName}, its registration, scores, round status, and uploaded file? This cannot be undone.`)) return; try { await api(`/api/admin/registrations/${row.id}`, { method: "DELETE" }); if (String(selected) === String(row.id)) setSelected(null); notify("Team registration and its files were permanently deleted."); onChanged(); await load(); } catch (err) { setError(err.message); } }}><Trash2 size={16}/></button>}</div></td></tr>)}
    </tbody></table>{!busy && !data.items.length && <Empty>No registrations match these filters.</Empty>}{busy && <div className="admin-loading-inline"><span className="admin-spinner"/> Loading registrations...</div>}</div>
    <div className="table-pagination"><span>Showing {data.items.length ? (page - 1) * 20 + 1 : 0}-{Math.min(page * 20, data.total)} of {data.total}</span><div><Button disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={16}/> Previous</Button><Button disabled={page >= data.pages} onClick={() => setPage(value => value + 1)}>Next <ChevronRight size={16}/></Button></div></div>
  </section>
  {selected && <RegistrationDetails id={selected} onClose={() => setSelected(null)} onChanged={onChanged} notify={notify} role={profile.role}/>}
  </div>;
}

function SubmissionsPage() {
  const [items, setItems] = useState([]); const [status, setStatus] = useState(""); const [missing, setMissing] = useState(false); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [converting, setConverting] = useState(false); const [conversionSummary, setConversionSummary] = useState(""); const [preview, setPreview] = useState(null);
  const load = async () => { setBusy(true); setError(""); try { const p = new URLSearchParams(); if (status) p.set("status", status); if (missing) p.set("missing", "1"); setItems(await api(`/api/admin/submissions?${p}`)); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  const convertAll = async () => { setConverting(true); setError(""); setConversionSummary(""); try { const result = await api("/api/admin/presentations/convert-all", { method: "POST" }); setConversionSummary(`PowerPoint files: ${result.total}. Converted: ${result.converted}. Already ready: ${result.alreadyConverted}. Failed: ${result.failed}.`); } catch (err) { setError(err.message); } finally { setConverting(false); } };
  useEffect(() => { load(); const interval = setInterval(load, 10000); return () => clearInterval(interval); }, [status, missing]);
  return <><div className="admin-page-content"><div className="admin-toolbar"><select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option>Pending</option><option>Submitted</option><option>Approved</option><option>Rejected</option><option>Shortlisted</option><option>Not selected</option></select><label className="check-filter"><input type="checkbox" checked={missing} onChange={e => setMissing(e.target.checked)}/> Missing presentation only</label><Button onClick={convertAll} disabled={converting}><FileText size={16}/>{converting ? "Converting all PPTs..." : "Convert all PPTs to PDF"}</Button><Button onClick={load}><RefreshCw size={16}/> Refresh</Button></div>
    {error && <div className="admin-alert admin-alert-error">{error}</div>}
    {conversionSummary && <div className="admin-alert admin-alert-info">{conversionSummary}</div>}
    <section className="admin-panel table-panel"><div className="panel-heading"><div><h3>Submission management</h3><p>{items.length} registration records</p></div><FileText size={18}/></div>
      {busy ? <div className="admin-loading-inline"><span className="admin-spinner"/> Loading submissions...</div> : !items.length ? <Empty>No submissions found for these filters.</Empty> : <div className="submission-list">{items.map(item => {
        const extension = item.proposalFileName?.split(".").pop()?.toLowerCase();
        const fileFormat = extension === "ppt" ? "PPT" : extension === "pptx" ? "PPTX" : "PDF";
        return <article className="submission-row" key={item.id}><div className="submission-file-icon"><FileText size={22}/></div><div className="submission-info"><b>{item.teamName}</b><span>{item.projectTitle} | {item.category} | Class 11th / 12th | {item.status}</span><small>{item.proposalFileName || "Presentation not uploaded"} | Registered {new Date(item.createdAt).toLocaleString()}</small></div>{item.proposalFileUrl ? <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}><button className="admin-btn admin-btn-secondary" onClick={() => setPreview(item)}><Eye size={15}/> Open in dashboard</button>{!error && <a className="admin-btn admin-btn-secondary" href={`${item.proposalFileUrl}?download=1`}><Download size={15}/> Download {fileFormat}</a>}</div> : <span className="missing-label">Missing PPT / PDF</span>}</article>;
      })}</div>}
    </section></div>{preview && <PresentationViewer item={preview} onClose={() => setPreview(null)}/>}</>;
}

function SelectionPage({ profile, notify }) {
  const [items, setItems] = useState([]); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const load = async () => { setBusy(true); setError(""); try { setItems(await api("/api/admin/rounds/1")); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  useEffect(() => { load(); const interval = setInterval(load, 10000); return () => clearInterval(interval); }, []);
  const saveScore = async (id, form) => { try { const result = await api(`/api/admin/registrations/${id}/evaluations`, { method: "POST", body: JSON.stringify({ roundNumber: 1, scores: form.scores, remarks: form.remarks }) }); notify(`Online Round 1 evaluation saved. Total: ${result.total}/100.`); load(); } catch (err) { setError(err.message); } };
  const saveRoundStatus = async (id, status) => { try { await api(`/api/admin/registrations/${id}/round`, { method: "PATCH", body: JSON.stringify({ roundNumber: 1, status }) }); notify("Online Round 1 status updated."); load(); } catch (err) { setError(err.message); } };
  return <div className="admin-page-content"><section className="admin-panel online-round-banner"><span className="round-badge">ONLINE ROUND 01</span><h2>Online registration and PPT screening</h2><p>Class 11th and 12th School Level teams only. Review each team?s idea and presentation, score it, and mark the Round 1 decision.</p><div className="online-round-counts"><span><b>{items.length}</b> eligible teams</span><span><b>{items.filter(item => item.roundStatus === "Shortlisted").length}</b> shortlisted</span></div></section>
    {error && <div className="admin-alert admin-alert-error">{error}</div>}
    {busy && !items.length ? <div className="admin-loading-inline"><span className="admin-spinner"/> Loading Round 1 teams...</div> : !items.length ? <Empty>No Class 11th/12th School Level registrations yet.</Empty> : <div className="round-team-list">{items.map(item => <EvaluationCard key={item.id} item={item} role={profile.role} onSave={saveScore} onStatus={saveRoundStatus}/>)}</div>}
  </div>;
}

function EvaluationCard({ item, role, onSave, onStatus }) {
  const initial = item.problemScore == null ? { problem: 0, innovation: 0, aiTools: 0, prototype: 0, presentation: 0 } : { problem: item.problemScore, innovation: item.innovationScore, aiTools: item.aiToolsScore, prototype: item.prototypeScore, presentation: item.presentationScore };
  const [scores, setScores] = useState(initial); const [remarks, setRemarks] = useState(item.evaluationRemarks || ""); const [preview, setPreview] = useState(false);
  const total = Object.values(scores).reduce((sum, value) => sum + Number(value || 0), 0);
  const statuses = ["Pending", "Shortlisted", "Not shortlisted"];
  return <><article className="round-team-card"><div className="round-team-head"><div><span className="registration-code">SSVGI-2027-{String(item.id).padStart(5, "0")}</span><h3>{item.teamName}</h3><p>{item.leaderName} | Class {item.leaderClass} | {item.institution} | {item.theme}</p></div><div className="round-team-actions"><select aria-label={`Round 1 decision for ${item.teamName}`} value={item.roundStatus} onChange={e => onStatus(item.id, e.target.value)}>{statuses.map(value => <option key={value}>{value}</option>)}</select>{item.proposalFileUrl && <button className="admin-btn admin-btn-secondary" onClick={() => setPreview(true)}><Eye size={15}/> Preview PPT/PDF</button>}</div></div>
    <div className="round-project-summary"><b>{item.projectTitle}</b><p>{item.problemStatement}</p><span>{item.solution}</span></div>
    <div className="score-grid">{[["problem", "Problem understanding"], ["innovation", "Innovation"], ["aiTools", "AI / no-code tools"], ["prototype", "Working demo"], ["presentation", "Presentation"]].map(([key, label]) => <label key={key}>{label}<span><input type="number" min="0" max="20" value={scores[key]} onChange={e => setScores(previous => ({ ...previous, [key]: Number(e.target.value) }))}/> / 20</span></label>)}</div>
    <div className="evaluation-footer"><label>Round 1 evaluation remarks<textarea rows="2" value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Feedback for the team"/></label><div><span className="score-total">{total} <small>/ 100</small></span><Button kind="primary" onClick={() => onSave(item.id, { scores, remarks })}>Save evaluation</Button></div></div>
  </article>{preview && <PresentationViewer item={item} onClose={() => setPreview(false)}/>}</>;
}

function JudgesPage({ notify }) {
  const [judges, setJudges] = useState([]); const [assignments, setAssignments] = useState([]); const [registrations, setRegistrations] = useState([]); const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [error, setError] = useState("");
  const load = async () => { try { const [j, a, r] = await Promise.all([api("/api/admin/judges"), api("/api/admin/assignments"), api("/api/admin/registrations?export=1")]); setJudges(j); setAssignments(a); setRegistrations(r.items); } catch (err) { setError(err.message); } };
  useEffect(() => { load(); }, []);
  const create = async event => { event.preventDefault(); setError(""); try { const result = await api("/api/admin/judges", { method: "POST", body: JSON.stringify({ name, email }) }); window.alert(`Judge account created. Share this temporary password securely; it will be shown once.\n\n${result.temporaryPassword}`); setName(""); setEmail(""); notify("Judge account created."); load(); } catch (err) { setError(err.message); } };
  const assign = async (judgeId, registrationId) => { if (!registrationId) return; try { await api(`/api/admin/judges/${judgeId}/assignments`, { method: "POST", body: JSON.stringify({ registrationId }) }); notify("Team assigned to judge."); load(); } catch (err) { setError(err.message); } };
  const remove = async (judgeId, registrationId) => { try { await api(`/api/admin/judges/${judgeId}/assignments/${registrationId}`, { method: "DELETE" }); notify("Team assignment removed."); load(); } catch (err) { setError(err.message); } };
  return <div className="admin-page-content"><div className="admin-split"><section className="admin-panel"><div className="panel-heading"><div><h3>Add a judge</h3><p>A one-time password is generated and shown after creation.</p></div><UserCog size={18}/></div><form className="admin-form-grid" onSubmit={create}><label>Full name<input value={name} onChange={e => setName(e.target.value)} required/></label><label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required/></label><Button kind="primary"><Plus size={16}/> Create judge</Button></form>{error && <div className="admin-alert admin-alert-error">{error}</div>}</section>
      <section className="admin-panel"><div className="panel-heading"><div><h3>Judge access</h3><p>Judges can only see assigned teams.</p></div><ShieldCheck size={18}/></div><div className="judge-list">{judges.map(judge => <article key={judge.id}><div><b>{judge.name}</b><small>{judge.email} | {judge.assignedTeams} assigned teams</small></div><Button onClick={async () => { try { await api(`/api/admin/judges/${judge.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !judge.isActive }) }); notify(judge.isActive ? "Judge deactivated." : "Judge activated."); load(); } catch (err) { setError(err.message); } }}>{judge.isActive ? "Deactivate" : "Reactivate"}</Button></article>)}</div></section></div>
    {assignments.map(assignment => <article className="assignment-chip" key={`${assignment.judgeUserId}-${assignment.registrationId}`}><span>{assignment.judgeName} <b>→</b> {assignment.teamName}</span><button onClick={() => remove(assignment.judgeUserId, assignment.registrationId)} aria-label="Remove assignment"><X size={16}/></button></article>)}
    <section className="admin-panel"><div className="panel-heading"><div><h3>Assign teams</h3><p>Select one team for a judge to evaluate.</p></div><Users size={18}/></div><div className="assignment-grid">{judges.filter(judge => judge.isActive).map(judge => <div key={judge.id}><b>{judge.name}</b><select defaultValue="" onChange={e => assign(judge.id, e.target.value)}><option value="">Choose a team</option>{registrations.map(reg => <option key={reg.id} value={reg.id}>{reg.teamName} - {reg.leaderName}</option>)}</select></div>)}</div></section>
  </div>;
}

function ResultsPage({ notify }) {
  const [rows, setRows] = useState([]); const [registrations, setRegistrations] = useState([]); const [registrationId, setRegistrationId] = useState(""); const [awardTitle, setAwardTitle] = useState("First Position"); const [ranking, setRanking] = useState("1"); const [error, setError] = useState("");
  const load = async () => { try { const [w, r] = await Promise.all([api("/api/admin/results"), api("/api/admin/registrations?export=1")]); setRows(w); setRegistrations(r.items); } catch (err) { setError(err.message); } };
  useEffect(() => { load(); }, []);
  const add = async event => { event.preventDefault(); setError(""); try { await api("/api/admin/results", { method: "POST", body: JSON.stringify({ registrationId, awardTitle, ranking }) }); notify("Winner / award saved. Publish it when ready."); load(); } catch (err) { setError(err.message); } };
  const changePublish = async row => { try { await api(`/api/admin/results/${row.id}/publish`, { method: "PATCH", body: JSON.stringify({ isPublished: !row.isPublished }) }); notify(row.isPublished ? "Result unpublished." : "Result published on the website."); load(); } catch (err) { setError(err.message); } };
  return <div className="admin-page-content">{error && <div className="admin-alert admin-alert-error">{error}</div>}<section className="admin-panel"><div className="panel-heading"><div><h3>Declare a result</h3><p>Publishing is a separate action and never happens automatically.</p></div><ShieldCheck size={18}/></div><form className="admin-form-grid result-form" onSubmit={add}><label>Team<select value={registrationId} onChange={e => setRegistrationId(e.target.value)} required><option value="">Choose finalist</option>{registrations.map(reg => <option key={reg.id} value={reg.id}>{reg.teamName} | {reg.category}</option>)}</select></label><label>Award title<input value={awardTitle} onChange={e => setAwardTitle(e.target.value)} required/></label><label>Ranking<select value={ranking} onChange={e => setRanking(e.target.value)}><option value="1">First Position</option><option value="2">Second Position</option><option value="3">Third Position</option><option value="special">Special Award</option><option value="finalist">Finalist</option></select></label><Button kind="primary"><Plus size={16}/> Save award</Button></form></section>
    <section className="admin-panel table-panel"><div className="panel-heading"><div><h3>Results and winners</h3><p>{rows.length} awards configured</p></div></div>{!rows.length ? <Empty>No winners have been added.</Empty> : <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Rank</th><th>Team</th><th>Project</th><th>Category</th><th>Award</th><th>Website</th><th></th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.ranking}</td><td><b>{row.teamName}</b></td><td>{row.projectTitle}</td><td>{row.category}</td><td>{row.awardTitle}</td><td><span className={row.isPublished ? "published-badge" : "draft-badge"}>{row.isPublished ? "Published" : "Draft"}</span></td><td><Button onClick={() => changePublish(row)}>{row.isPublished ? "Unpublish" : "Publish"}</Button> <button className="icon-btn danger-icon" onClick={async () => { if (window.confirm("Remove this award?")) { await api(`/api/admin/results/${row.id}`, { method: "DELETE" }); load(); } }}><X size={16}/></button></td></tr>)}</tbody></table></div>}</section></div>;
}

function ReportsPage() {
  const [data, setData] = useState(null); const [error, setError] = useState("");
  useEffect(() => { api("/api/admin/analytics").then(setData).catch(err => setError(err.message)); }, []);
  if (error) return <div className="admin-alert admin-alert-error">{error}</div>;
  if (!data) return <div className="admin-skeleton-grid">{Array.from({ length: 4 }, (_, i) => <div key={i}/>)}</div>;
  const exportReport = () => {
    const sections = Object.entries(data).flatMap(([section, rows]) => [[section], ["label", "value"], ...rows.map(row => [row.label, row.value])]);
    const csv = sections.map(row => row.map(value => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); link.download = "ssvgi-analytics.csv"; link.click(); URL.revokeObjectURL(link.href);
  };
  return <div className="admin-page-content"><div className="report-heading"><div><h2>Class 11th / 12th registration analytics</h2><p>Charts show only School Level registrations and online Round 1.</p></div><Button onClick={exportReport}><Download size={16}/> Export reports CSV</Button></div><div className="chart-grid"><Chart title="Registrations by class" rows={data.categories}/><Chart title="Theme-wise registrations" rows={data.themes}/><Chart title="School registrations" rows={data.institutions}/><Chart title="Daily registration trend" rows={data.daily}/><Chart title="PPT / PDF submissions" rows={data.submissions}/><Chart title="Online Round 1 decisions" rows={data.rounds}/></div></div>;
}

function AnnouncementsPage({ notify }) {
  const [items, setItems] = useState([]); const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [published, setPublished] = useState(false); const [editing, setEditing] = useState(null); const [error, setError] = useState("");
  const load = async () => { try { setItems(await api("/api/admin/announcements")); } catch (err) { setError(err.message); } };
  useEffect(() => { load(); }, []);
  const reset = () => { setTitle(""); setBody(""); setPublished(false); setEditing(null); };
  const save = async event => { event.preventDefault(); setError(""); const payload = JSON.stringify({ title, body, isPublished: published }); try { await api(editing ? `/api/admin/announcements/${editing}` : "/api/admin/announcements", { method: editing ? "PATCH" : "POST", body: payload }); notify(editing ? "Announcement updated." : "Announcement created."); reset(); load(); } catch (err) { setError(err.message); } };
  return <div className="admin-page-content">{error && <div className="admin-alert admin-alert-error">{error}</div>}<section className="admin-panel"><div className="panel-heading"><div><h3>{editing ? "Edit announcement" : "Create announcement"}</h3><p>Published announcements appear on the public website.</p></div><Bell size={18}/></div><form className="announcement-form" onSubmit={save}><label>Title<input value={title} onChange={e => setTitle(e.target.value)} required/></label><label>Message<textarea rows="4" value={body} onChange={e => setBody(e.target.value)} required/></label><label className="check-filter"><input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)}/> Publish on website</label><div><Button kind="primary">{editing ? "Save changes" : "Create announcement"}</Button>{editing && <Button type="button" onClick={reset}>Cancel</Button>}</div></form></section>
    <div className="announcement-list">{items.map(item => <article className="admin-panel announcement-card" key={item.id}><div><span className={item.isPublished ? "published-badge" : "draft-badge"}>{item.isPublished ? "Published" : "Draft"}</span><h3>{item.title}</h3><p>{item.body}</p><small>By {item.authorName} | {new Date(item.createdAt).toLocaleString()}</small></div><div><Button onClick={() => { setEditing(item.id); setTitle(item.title); setBody(item.body); setPublished(Boolean(item.isPublished)); }}>Edit</Button><Button onClick={async () => { if (window.confirm("Delete this announcement?")) { await api(`/api/admin/announcements/${item.id}`, { method: "DELETE" }); notify("Announcement deleted."); load(); } }}>Delete</Button></div></article>)}</div>
  </div>;
}

function SettingsPage({ profile, notify, onProfile }) {
  const [currentPassword, setCurrentPassword] = useState(""); const [newPassword, setNewPassword] = useState(""); const [confirmPassword, setConfirmPassword] = useState("");
  const [users, setUsers] = useState([]); const [audit, setAudit] = useState([]); const [userName, setUserName] = useState(""); const [userLoginId, setUserLoginId] = useState(""); const [userRole, setUserRole] = useState("Admin"); const [error, setError] = useState("");
  const load = async () => { if (profile.role === "Judge") return; try { const [accounts, logs] = await Promise.all([api("/api/admin/users"), api("/api/admin/audit")]); setUsers(accounts); setAudit(logs); } catch (err) { setError(err.message); } };
  useEffect(() => { load(); }, [profile.role]);
  const changePassword = async event => { event.preventDefault(); setError(""); if (newPassword !== confirmPassword) return setError("New passwords do not match."); try { await api("/api/admin/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); notify("Password changed."); onProfile({ ...profile, mustChangePassword: false }); } catch (err) { setError(err.message); } };
  const createUser = async event => { event.preventDefault(); setError(""); try { const result = await api("/api/admin/users", { method: "POST", body: JSON.stringify({ name: userName, loginId: userLoginId, role: userRole }) }); window.alert(`Account created. Login ID: ${result.loginId}\nShare this temporary password securely; it is shown once.\n\n${result.temporaryPassword}`); setUserName(""); setUserLoginId(""); notify("Account created."); load(); } catch (err) { setError(err.message); } };
  return <div className="admin-page-content">{profile.mustChangePassword && <div className="admin-alert admin-alert-info"><ShieldCheck size={17}/> Change your temporary password to continue.</div>}{error && <div className="admin-alert admin-alert-error">{error}</div>}
    <div className="settings-grid"><section className="admin-panel"><div className="panel-heading"><div><h3>Admin profile</h3><p>Role-based access for {profile.role}.</p></div><UserCog size={18}/></div><div className="profile-card"><div className="profile-avatar">{profile.name?.slice(0, 1).toUpperCase()}</div><div><b>{profile.name}</b><span>{profile.loginId || profile.email}</span><small>{profile.role}</small></div></div>
      <form className="password-form" onSubmit={changePassword}><h3>Change password</h3><label>Current password<input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} autoComplete="current-password" required/></label><label>New password (12+ characters)<input type="password" minLength="12" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" required/></label><label>Confirm new password<input type="password" minLength="12" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required/></label><Button kind="primary">Update password</Button></form>
    </section>
    {profile.role !== "Judge" && <section className="admin-panel"><div className="panel-heading"><div><h3>Manage authorised accounts</h3><p>Admins and Super Admins can manage Admin and Judge accounts. Use a unique email, phone number, or username as the login ID.</p></div><ShieldCheck size={18}/></div><form className="admin-form-grid" onSubmit={createUser}><label>Name<input value={userName} onChange={e => setUserName(e.target.value)} required/></label><label>Username, email or phone<input value={userLoginId} onChange={e => setUserLoginId(e.target.value)} autoComplete="off" required/></label><label>Role<select value={userRole} onChange={e => setUserRole(e.target.value)}><option>Admin</option><option>Judge</option></select></label><Button kind="primary"><Plus size={16}/> Create user</Button></form><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Name</th><th>Login ID</th><th>Role</th><th>State</th><th></th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td>{user.name}</td><td>{user.loginId || user.email}</td><td><select value={user.role} disabled={user.role === "Super Admin" || user.id === profile.id} onChange={async event => { try { await api(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ role: event.target.value }) }); notify("Account role updated."); load(); } catch (err) { setError(err.message); } }}><option>Admin</option><option>Judge</option><option disabled>Super Admin</option></select></td><td>{user.isActive ? "Active" : "Disabled"}</td><td>{user.id !== profile.id && user.role !== "Super Admin" && <Button onClick={async () => { try { await api(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !user.isActive }) }); notify(user.isActive ? "Account disabled." : "Account enabled."); load(); } catch (err) { setError(err.message); } }}>{user.isActive ? "Disable" : "Enable"}</Button>}</td></tr>)}</tbody></table></div></section>}
    </div>
    {profile.role !== "Judge" && <section className="admin-panel audit-panel"><div className="panel-heading"><div><h3>Recent security and audit log</h3><p>Important account, selection, status, and publishing actions.</p></div><Activity size={18}/></div>{audit.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Record</th></tr></thead><tbody>{audit.map(row => <tr key={row.id}><td>{new Date(row.createdAt).toLocaleString()}</td><td>{row.actorName || "System"}</td><td>{row.action}</td><td>{row.entityType} {row.entityId}</td></tr>)}</tbody></table></div> : <Empty>No audit entries yet.</Empty>}</section>}
  </div>;
}

export function AdminDashboard() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null); const [activeTab, setActiveTab] = useState("overview"); const [pageBusy, setPageBusy] = useState(true); const [notice, setNotice] = useState(""); const [version, setVersion] = useState(0);
  useEffect(() => { api("/api/admin/me").then(user => { setProfile(user); if (user.mustChangePassword) setActiveTab("settings"); }).catch(() => navigate("/admin/login", { replace: true })).finally(() => setPageBusy(false)); }, [navigate]);
  useEffect(() => { if (!notice) return; const timeout = setTimeout(() => setNotice(""), 3500); return () => clearTimeout(timeout); }, [notice]);
  const navItems = useMemo(() => {
    if (!profile) return [];
    if (profile.role === "Judge") return [["overview", "My overview", LayoutDashboard], ["registrations", "Assigned teams", Users], ["rounds", "Online Round 1", ClipboardList], ["settings", "Profile & password", Settings]];
    const items = [["overview", "Overview", LayoutDashboard], ["registrations", "Class 11th & 12th teams", Users], ["submissions", "PPT / PDF submissions", FileText], ["rounds", "Online Round 1", CheckCircle2], ["judges", "Judges & assignments", UserCog], ["results", "Results & winners", ShieldCheck], ["reports", "Reports & analytics", BarChart3], ["announcements", "Announcements", Bell], ["settings", "Settings", Settings]];
    if (profile.role !== "Super Admin") return items.filter(([key]) => key !== "settings" ? true : profile.role === "Admin");
    return items;
  }, [profile]);
  const logout = async () => { try { await api("/api/admin/logout", { method: "POST" }); } finally { navigate("/admin/login", { replace: true }); } };
  const notify = message => setNotice(message);
  if (pageBusy) return <div className="admin-screen-loading"><span className="admin-spinner"/> Loading secure dashboard...</div>;
  if (!profile) return null;
  const titles = { overview: "Class 11th & 12th dashboard", registrations: profile.role === "Judge" ? "Assigned teams" : "Class 11th & 12th registrations", submissions: "PPT / PDF submissions", rounds: "Online Round 1 screening", judges: "Judges management", results: "Results and winners", reports: "Reports and analytics", announcements: "Announcements", settings: "Admin settings" };
  return <div className="admin-shell">
    <aside className="admin-sidebar"><Link className="admin-side-brand" to="/"><img src="/ssvgi-logo.jpeg" alt=""/><span>SSVGI <b>ADMIN</b></span></Link><div className="sidebar-event"><span>AI INNOVATION & HACKATHON</span><b>2027</b></div><nav>{navItems.map(([key, label, Icon]) => <button className={activeTab === key ? "active" : ""} key={key} onClick={() => setActiveTab(key)}><Icon size={18}/><span>{label}</span></button>)}</nav><div className="sidebar-user"><span className="profile-avatar">{profile.name?.slice(0, 1).toUpperCase()}</span><div><b>{profile.name}</b><small>{profile.role}</small></div><button title="Sign out" onClick={logout}><LogOut size={17}/></button></div></aside>
    <main className="admin-main"><header className="admin-topbar"><div><span className="admin-eyebrow">AI YOUNG INNOVATORS | SCHOOL CATEGORY</span><h1>{titles[activeTab]}</h1></div><div className="topbar-right"><span className="secure-indicator"><span/> Secure session</span><Link to="/" className="view-site-link">View website</Link><button className="icon-btn mobile-logout" onClick={logout} title="Sign out"><LogOut size={17}/></button></div></header>
      {profile.mustChangePassword ? <SettingsPage profile={profile} notify={notify} onProfile={setProfile}/> : activeTab === "overview" ? <OverviewPage profile={profile}/> : activeTab === "registrations" ? <RegistrationsPage profile={profile} notify={notify} onChanged={() => setVersion(v => v + 1)}/> : activeTab === "submissions" ? <SubmissionsPage key={version}/> : activeTab === "rounds" ? <SelectionPage profile={profile} notify={notify}/> : activeTab === "judges" ? <JudgesPage notify={notify}/> : activeTab === "results" ? <ResultsPage notify={notify}/> : activeTab === "reports" ? <ReportsPage/> : activeTab === "announcements" ? <AnnouncementsPage notify={notify}/> : <SettingsPage profile={profile} notify={notify} onProfile={setProfile}/>}
    </main>{notice && <div className="admin-toast"><CheckCircle2 size={18}/>{notice}</div>}
  </div>;
}
