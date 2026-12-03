import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, jsonBody, setCsrfToken } from "./api";
import type {
  Comment,
  Idea,
  IdeaDetails,
  LegislativeMilestone,
  Legislator,
  ReportSummary,
  User,
} from "./types";

const categoryLabels: Record<string, string> = {
  education: "Education",
  healthcare: "Healthcare",
  agriculture: "Agriculture",
  infrastructure: "Infrastructure",
  employment_youth: "Employment & youth",
  technology_innovation: "Technology & innovation",
  environment_climate: "Environment & climate",
  security: "Security",
  justice_human_rights: "Justice & human rights",
  devolution_county: "Devolution & county government",
  economy_taxation: "Economy & taxation",
  housing: "Housing",
  transport: "Transport",
  gender_social_protection: "Gender & social protection",
  governance_accountability: "Governance & accountability",
  other: "Other",
};

const ideaStatuses: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  open_for_support: "Open for support",
  shortlisted: "Shortlisted",
  adopted_for_advocacy: "Adopted for advocacy",
  legislator_engaged: "Legislator engaged",
  parliamentary_action_initiated: "Parliamentary action initiated",
  motion_tabled: "Motion tabled",
  motion_debated: "Motion debated",
  bill_introduced: "Bill introduced",
  under_committee_review: "Under committee review",
  passed: "Passed",
  presidential_assent: "Presidential assent",
  enacted: "Enacted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  no_further_action: "No further action",
  implementation_monitoring: "Implementation monitoring",
};

const milestoneLabels: Record<string, string> = {
  citizen_idea_submitted: "Citizen idea submitted",
  public_discussion: "Public discussion",
  idea_reviewed: "Idea reviewed",
  legislator_interest: "Legislator interest expressed",
  parliamentary_engagement: "Parliamentary engagement",
  motion_submitted: "Motion submitted",
  motion_debated: "Motion debated",
  bill_introduced: "Bill introduced",
  first_reading: "First reading",
  second_reading: "Second reading",
  committee_stage: "Committee stage",
  third_reading: "Third reading",
  passed_by_parliament: "Passed by Parliament",
  presidential_assent: "Presidential assent",
  act_published: "Published as an Act",
  implementation_monitoring: "Implementation monitoring",
  parliamentary_question: "Parliamentary question",
  petition: "Petition",
  committee_recommendation: "Committee recommendation",
  other: "Other parliamentary pathway",
};

function label(value: string) {
  return value.split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Date not recorded";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date not recorded" : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium" }).format(date);
}

function ApiNotice({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : "The service could not be reached.";
  const configurationIssue = error instanceof ApiError && error.status === 503;
  return (
    <div className="notice notice-error" role="alert">
      <strong>{configurationIssue ? "Platform data is not connected yet" : "We could not load this information"}</strong>
      <span>{message}</span>
      {configurationIssue && <small>Configure a PostgreSQL connection using the setup steps in README.md, then run the database migrations.</small>}
    </div>
  );
}

function Loading({ text = "Loading…" }: { text?: string }) {
  return <div className="loading-line" role="status"><span className="loading-dot" />{text}</div>;
}

function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty-state"><span className="empty-mark" aria-hidden="true">—</span><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

function StatusBadge({ status, verified }: { status: string; verified?: boolean }) {
  return <span className={`status-badge ${verified ? "verified" : ""}`}><i aria-hidden="true" />{verified ? "Verified · " : ""}{ideaStatuses[status] ?? label(status)}</span>;
}

function CategoryBadge({ category }: { category: string }) {
  return <span className="category-badge">{categoryLabels[category] ?? label(category)}</span>;
}

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Ideas to Parliament home">
      <span className="brand-seal" aria-hidden="true">
        <svg viewBox="0 0 42 42" fill="none">
          <path d="M21 2.5 37 9v11.2c0 9.2-6.5 15.4-16 19.3C11.5 35.6 5 29.4 5 20.2V9l16-6.5Z" fill="currentColor" />
          <path d="M12 16h18m-15-4h12M15 20v9m6-9v9m6-9v9M12 31h18" stroke="white" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      </span>
      <span className="brand-text"><strong>Ideas to Parliament</strong><small>Your idea. Our future.</small></span>
    </Link>
  );
}

type AdminNavIconName = "dashboard" | "review" | "verify" | "legal" | "leaders" | "committees" | "messages" | "announcements" | "audit" | "staff";

const adminNavIconPaths: Record<AdminNavIconName, string> = {
  dashboard: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  review: "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7",
  verify: "m12 3 7 3v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6l7-3zM9 12l2 2 4-4",
  legal: "M12 3v18M7 6h10M5 7l-3 6h6L5 7zm14 0-3 6h6l-3-6zM7 21h10",
  leaders: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  committees: "M3 21h18M5 21V7l7-4 7 4v14M9 10h.01M15 10h.01M9 14h.01M15 14h.01M10 21v-3h4v3",
  messages: "M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z",
  announcements: "m3 11 18-5v12L3 13v-2zm0 2v5a2 2 0 0 0 2 2h2l2-6m12-5a3 3 0 0 1 0 6",
  audit: "M3 12a9 9 0 1 0 2.64-6.36L3 8m0-5v5h5m4-1v5l3 2",
  staff: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm11-7v6m3-3h-6",
};

function AdminNavIcon({ name }: { name: AdminNavIconName }) {
  return <svg className="admin-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={adminNavIconPaths[name]} /></svg>;
}

function AdminNavLink({ to, label: linkLabel, icon, closeMenu, end = false }: {
  to: string;
  label: string;
  icon: AdminNavIconName;
  closeMenu: () => void;
  end?: boolean;
}) {
  return <NavLink to={to} end={end} onClick={closeMenu} className={({ isActive }) => `admin-nav-link${isActive ? " active" : ""}`}><AdminNavIcon name={icon} /><span>{linkLabel}</span></NavLink>;
}

function AdminSidebar({ user, menuOpen, closeMenu }: { user: User; menuOpen: boolean; closeMenu: () => void }) {
  const isAdministrator = ["super_admin", "platform_admin"].includes(user.role);
  const canModerateIdeas = ["super_admin", "platform_admin", "moderator"].includes(user.role);
  const canManageSources = ["super_admin", "platform_admin", "researcher"].includes(user.role);
  const canVerifyRecords = ["super_admin", "platform_admin", "verification_officer"].includes(user.role);

  return <>
    {menuOpen && <button className="admin-sidebar-scrim" type="button" aria-label="Close administration menu" onClick={closeMenu} />}
    <aside className={`admin-sidebar${menuOpen ? " open" : ""}`} aria-label="Administration sidebar">
      <div className="admin-sidebar-brand"><div className="admin-sidebar-brand-row"><Brand /><button className="admin-sidebar-close" type="button" aria-label="Close administration menu" onClick={closeMenu}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></div><span>STAFF WORKSPACE</span></div>
      <nav className="admin-sidebar-nav" aria-label="Administration">
        <section className="admin-nav-section"><h2>OVERVIEW</h2><AdminNavLink to="/admin" label="Dashboard" icon="dashboard" closeMenu={closeMenu} end /></section>
        {(canModerateIdeas || canVerifyRecords || canManageSources) && <section className="admin-nav-section"><h2>CITIZEN PARTICIPATION</h2>
          {canModerateIdeas && <AdminNavLink to="/admin/reports" label="Content reports" icon="review" closeMenu={closeMenu} />}
          {canVerifyRecords && <AdminNavLink to="/admin/verification" label="Evidence verification" icon="verify" closeMenu={closeMenu} />}
          {canManageSources && <AdminNavLink to="/admin/legal-sources" label="Legal sources" icon="legal" closeMenu={closeMenu} />}
        </section>}
        {isAdministrator && <section className="admin-nav-section"><h2>PARLIAMENT</h2>
          <AdminNavLink to="/admin/legislators" label="Legislators" icon="leaders" closeMenu={closeMenu} />
          <AdminNavLink to="/admin/committees" label="Committees" icon="committees" closeMenu={closeMenu} />
        </section>}
        {isAdministrator && <section className="admin-nav-section"><h2>PLATFORM</h2>
          <AdminNavLink to="/admin/contact" label="Contact messages" icon="messages" closeMenu={closeMenu} />
          <AdminNavLink to="/admin/announcements" label="Announcements" icon="announcements" closeMenu={closeMenu} />
          <AdminNavLink to="/admin/audit-log" label="Audit log" icon="audit" closeMenu={closeMenu} />
          {user.role === "super_admin" && <AdminNavLink to="/admin/users" label="Staff and accounts" icon="staff" closeMenu={closeMenu} />}
        </section>}
      </nav>
      <Link className="admin-sidebar-public" to="/ideas" onClick={closeMenu}><span aria-hidden="true">↗</span> View public site</Link>
    </aside>
  </>;
}

function ThemeToggle({ theme, onToggle }: { theme: "light" | "dark"; onToggle: () => void }) {
  return <button
    className="button button-outline button-small theme-toggle"
    type="button"
    aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
    aria-pressed={theme === "dark"}
    title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
    onClick={onToggle}
  >
    {theme === "light"
      ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.1A8.5 8.5 0 0 1 8.9 3.5 8.5 8.5 0 1 0 20.5 15.1Z" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
      : <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>}
  </button>;
}

function Layout({ user, children }: { user: User | null; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    window.localStorage.getItem("ideas-to-parliament-theme") === "dark" ? "dark" : "light",
  );
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isStaffUser = Boolean(user && user.role !== "citizen");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("ideas-to-parliament-theme", theme);
  }, [theme]);
  const logout = useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.setQueryData(["session"], { user: null });
      setCsrfToken(null);
      navigate("/");
    },
  });
  const closeMenu = () => setMenuOpen(false);

  if (isStaffUser && user) {
    return <div className="admin-console">
      <AdminSidebar user={user} menuOpen={menuOpen} closeMenu={closeMenu} />
      <div className="admin-main-column">
        <header className="admin-topbar">
          <button className="admin-mobile-toggle" type="button" aria-expanded={menuOpen} aria-label={menuOpen ? "Close administration menu" : "Open administration menu"} onClick={() => setMenuOpen((open) => !open)}>
            <span /><span /><span />
          </button>
          <div className="admin-topbar-title"><strong>Ideas to Parliament</strong><span>ADMIN CONSOLE · {label(user.role).toUpperCase()}</span></div>
          <div className="admin-topbar-actions">
            <ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === "light" ? "dark" : "light")} />
            <Link className="admin-public-link" to="/ideas">Public site</Link>
            <div className="admin-topbar-user"><strong>{user.publicName || user.fullName.split(" ")[0]}</strong><span>{label(user.role)}</span></div>
            <button className="button button-outline button-small admin-signout" type="button" disabled={logout.isPending} onClick={() => logout.mutate()}>
              {logout.isPending ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </header>
        <main id="main-content" className="admin-main-content">
          {children}
        </main>
      </div>
    </div>;
  }

  return (
    <>
      <div className="utility-bar"><span className="utility-dot" />Independent civic participation · Non-partisan · Evidence-led</div>
      <header className="site-header">
        <Brand />
        <button className="mobile-toggle" type="button" aria-expanded={menuOpen} aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen((open) => !open)}>
          <span /><span /><span />
        </button>
        <nav className={`primary-nav ${menuOpen ? "open" : ""}`} aria-label="Main navigation">
          <NavLink to="/" end onClick={closeMenu}>Home</NavLink>
          <NavLink to="/ideas" onClick={closeMenu}>Explore ideas</NavLink>
          <NavLink to="/tracker" onClick={closeMenu}>Parliamentary tracker</NavLink>
          <NavLink to="/legislators" onClick={closeMenu}>Find your leaders</NavLink>
          <NavLink to="/law-assistant" onClick={closeMenu}>Law assistant</NavLink>
          <NavLink to="/understand-the-process" onClick={closeMenu}>How it works</NavLink>
          <NavLink to="/about" onClick={closeMenu}>About</NavLink>
        </nav>
        <div className="header-actions">
          <ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === "light" ? "dark" : "light")} />
          {user ? (
            <>
              <Link
                className="account-link"
                to={user.role === "citizen" ? "/dashboard" : "/admin"}
                aria-label={user.role === "citizen" ? "My citizen dashboard" : "Admin dashboard"}
              >
                {user.publicName || user.fullName.split(" ")[0]}
              </Link>
              <button className="button button-outline button-small" type="button" disabled={logout.isPending} onClick={() => logout.mutate()}>
                {logout.isPending ? "Signing out…" : "Sign out"}
              </button>
            </>
          ) : <Link className="signin-link" to="/signin">Sign in</Link>}
          <Link className="button button-red button-small submit-link" to="/ideas/new">Submit an idea <span aria-hidden="true">→</span></Link>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="site-footer">
        <div className="footer-top"><Brand /><p>Making the journey from citizen proposal to public record easier to follow.</p><div className="footer-links"><Link to="/understand-the-process">Understand Parliament</Link><Link to="/contact">Contact</Link><Link to="/about">About the platform</Link></div></div>
        <div className="footer-bottom"><span>Ideas to Parliament · Kenya</span><span>Public records are shown with their sources and verification status.</span><span><Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link></span></div>
      </footer>
    </>
  );
}

function IdeaCard({ idea }: { idea: Idea }) {
  return (
    <article className="idea-card">
      <div className="idea-card-top"><CategoryBadge category={idea.category} /><StatusBadge status={idea.status} verified={idea.verification === "verified"} /></div>
      <h3><Link to={`/ideas/${idea.slug}`}>{idea.title}</Link></h3>
      <p>{idea.problem}</p>
      <div className="idea-card-meta"><span>{idea.county} County</span><span>{idea.trackingCode}</span><span>{Number(idea.supportCount ?? 0).toLocaleString()} supporters</span></div>
      <div className="idea-card-bottom"><span>Published {formatDate(idea.publishedAt)}</span><Link className="inline-link" to={`/ideas/${idea.slug}`}>View idea <span aria-hidden="true">→</span></Link></div>
    </article>
  );
}

function useSession() {
  return useQuery({
    queryKey: ["session"],
    queryFn: () => api<{ user: User | null }>("/auth/me"),
  });
}

function HomePage() {
  const summary = useQuery({ queryKey: ["report-summary"], queryFn: () => api<ReportSummary>("/reports/summary") });
  const announcements = useQuery({
    queryKey: ["announcements"],
    queryFn: () => api<{ announcements: Array<{ id: string; title: string; body: string; publishedAt: string }> }>("/announcements"),
  });
  const recent = useQuery({
    queryKey: ["ideas", "home"],
    queryFn: () => api<{ ideas: Idea[] }>("/ideas?sort=newest&limit=3"),
  });

  return (
    <>
      <section className="hero-section">
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="overline"><span />CITIZEN VOICE, PUBLIC RECORD</p>
            <h1>Your ideas deserve a place in <em>Parliament.</em></h1>
            <p className="hero-lead">Raise the issues that matter in your community. Build public support. Follow every verified step as an idea moves through the legislative process.</p>
            <div className="hero-buttons"><Link className="button button-red" to="/ideas/new">Submit your idea <span aria-hidden="true">→</span></Link><Link className="button button-light-outline" to="/ideas">Explore ideas <span aria-hidden="true">↗</span></Link></div>
            <div className="hero-note"><span className="note-icon">i</span>Public support is not the same as parliamentary adoption. We keep each milestone distinct.</div>
          </div>
          <div className="hero-illustration" aria-label="Illustration of public ideas moving through a parliamentary process">
            <div className="parliament-drawing">
              <span className="drawing-label">THE CITIZEN VOICE →</span>
              <div className="assembly"><div className="assembly-roof" /><div className="assembly-floor"><i /><i /><i /><i /><i /><i /><i /></div><div className="assembly-base" /></div>
              <div className="path-line"><span /><span /><span /></div>
              <div className="idea-slip"><b>IDEA</b><i /><i /><i /></div>
              <div className="drawing-caption">From community priorities<br />to a traceable public record.</div>
              <div className="drawing-stamp">OPEN<br />RECORD</div>
            </div>
          </div>
        </div>
        <div className="hero-edge"><span>NAIROBI · KENYA</span><span>PARTICIPATE · TRACK · VERIFY</span></div>
      </section>

      <section className="stats-section content-width" aria-labelledby="stats-heading">
        <div className="section-intro"><p className="overline">PLATFORM ACTIVITY</p><h2 id="stats-heading">Platform activity</h2></div>
        {summary.isLoading && <Loading text="Loading published statistics…" />}
        {summary.isError && <ApiNotice error={summary.error} />}
        {summary.data && <div className="stat-grid">
          <div className="stat-box"><strong>{summary.data.ideas.toLocaleString()}</strong><span>Published ideas</span></div>
          <div className="stat-box"><strong>{summary.data.supporters.toLocaleString()}</strong><span>Unique supporter records</span></div>
          <div className="stat-box"><strong>{summary.data.verifiedLegislativeConnections.toLocaleString()}</strong><span>Verified legislative links</span></div>
          <div className="stat-box"><strong>{summary.data.enactedIdeas.toLocaleString()}</strong><span>Ideas linked to enacted laws</span></div>
        </div>}
      </section>

      {announcements.data?.announcements.length ? <section className="content-width section-block" aria-labelledby="announcements-heading">
        <div className="section-heading"><div><p className="overline">PLATFORM UPDATES</p><h2 id="announcements-heading">Latest announcements</h2></div></div>
        <div className="announcement-list">{announcements.data.announcements.map((announcement) => <article className="settings-card" key={announcement.id}><p className="overline">{formatDate(announcement.publishedAt)}</p><h3>{announcement.title}</h3><p>{announcement.body}</p></article>)}</div>
      </section> : announcements.isError && <section className="content-width section-block"><ApiNotice error={announcements.error} /></section>}

      <section className="content-width section-block">
        <div className="section-heading"><div><p className="overline">THE PUBLIC IDEA BOARD</p><h2>Ideas in the conversation</h2><p>Explore publicly reviewed proposals. Each idea has a tracking number and a clear status.</p></div><Link className="inline-link" to="/ideas">Browse all ideas <span aria-hidden="true">→</span></Link></div>
        {recent.isLoading && <Loading text="Loading published ideas…" />}
        {recent.isError && <ApiNotice error={recent.error} />}
        {recent.data?.ideas.length ? <div className="idea-grid">{recent.data.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} />)}</div>
          : recent.data && <EmptyState title="No published ideas yet">Once proposals are reviewed and published, they will appear here.</EmptyState>}
      </section>

      <section className="process-band">
        <div className="content-width process-band-inner">
          <div><p className="overline">A CLEARER WAY TO PARTICIPATE</p><h2>Follow the idea.<br /><em>Check the evidence.</em></h2><p>Every proposal gets a unique reference. Official milestones link to source material, while community updates are clearly labelled.</p><Link className="button button-white" to="/understand-the-process">Understand the process <span aria-hidden="true">→</span></Link></div>
          <div className="process-mini" aria-label="Idea pathway"><div><span>01</span><strong>Citizen idea</strong></div><i /><div><span>02</span><strong>Public discussion</strong></div><i /><div><span>03</span><strong>Verified action</strong></div><i /><div><span>04</span><strong>Public outcome</strong></div></div>
        </div>
      </section>
    </>
  );
}

function IdeasPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [county, setCounty] = useState("");
  const [sort, setSort] = useState("newest");
  const query = useMemo(() => {
    const params = new URLSearchParams({ sort, limit: "50" });
    if (search.trim()) params.set("q", search.trim());
    if (category) params.set("category", category);
    if (county.trim()) params.set("county", county.trim());
    return params.toString();
  }, [search, category, county, sort]);
  const ideasQuery = useQuery({ queryKey: ["ideas", query], queryFn: () => api<{ ideas: Idea[] }>(`/ideas?${query}`) });

  return <div className="content-width page-shell">
    <PageHeader overline="EXPLORE IDEAS" title="What communities are raising." description="Search reviewed proposals and follow their public status. Directory figures and records are populated only from the platform database." action={<Link className="button button-red" to="/ideas/new">Submit an idea <span aria-hidden="true">→</span></Link>} />
    <div className="filters-panel">
      <label className="search-field"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title, issue or tracking number" /></label>
      <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{Object.entries(categoryLabels).map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select>
      <input className="county-filter" value={county} onChange={(event) => setCounty(event.target.value)} placeholder="County" aria-label="Filter by county" />
      <select aria-label="Sort ideas" value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Recently published</option><option value="support">Most supported</option><option value="updated">Recently updated</option></select>
    </div>
    {ideasQuery.isLoading && <Loading text="Searching public ideas…" />}
    {ideasQuery.isError && <ApiNotice error={ideasQuery.error} />}
    {ideasQuery.data?.ideas.length ? <div className="idea-grid">{ideasQuery.data.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} />)}</div>
      : ideasQuery.data && <EmptyState title="No ideas match these filters">Try another search, or submit the first proposal in this area.</EmptyState>}
  </div>;
}

function PageHeader({ overline, title, description, action, backTo = "/" }: { overline: string; title: string; description: string; action?: ReactNode; backTo?: string }) {
  const navigate = useNavigate();
  const goBack = () => {
    const historyIndex = window.history.state?.idx;
    if (typeof historyIndex === "number" && historyIndex > 0) navigate(-1);
    else navigate(backTo);
  };
  return <>
    <button className="button button-outline button-small page-back" type="button" onClick={goBack}>← Back</button>
    <div className="page-header"><div><p className="overline">{overline}</p><h1>{title}</h1><p className="page-lead">{description}</p></div>{action && <div className="page-header-action">{action}</div>}</div>
  </>;
}

function SignInPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const mutation = useMutation({
    mutationFn: () => api<{ user: User; csrfToken: string }>("/auth/login", { method: "POST", body: jsonBody({ email, password }) }),
    onSuccess: (result) => {
      setCsrfToken(result.csrfToken);
      queryClient.setQueryData(["session"], { user: result.user });
      const requestedPath = params.get("next");
      const destination = result.user.role === "citizen"
        ? requestedPath?.startsWith("/") && !requestedPath.startsWith("//") ? requestedPath : "/dashboard"
        : "/admin";
      navigate(destination);
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Sign-in failed."),
  });
  useEffect(() => {
    if (params.get("verified")) setSuccess("Email verified. You can now sign in.");
  }, [params]);
  return <AuthFrame title="Welcome back" copy="Sign in to follow your ideas, support proposals and join the discussion.">
    {success && <div className="notice notice-success">{success}</div>}
    {error && <div className="notice notice-error" role="alert">{error}</div>}
    <form className="stack-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(); }}>
      <Field label="Email address"><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
      <Field label="Password"><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
      <button className="button button-red full-width" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Signing in…" : "Sign in"}</button>
    </form>
    <p className="auth-switch">New to the platform? <Link to="/register">Create an account</Link></p>
  </AuthFrame>;
}

function StaffInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api<{ user: User; csrfToken: string }>("/auth/staff-invitations/accept", {
      method: "POST",
      body: jsonBody({ token, password }),
    }),
    onSuccess: (result) => {
      setCsrfToken(result.csrfToken);
      queryClient.setQueryData(["session"], { user: result.user });
      navigate("/admin", { replace: true });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The invitation could not be accepted."),
  });
  return <div className="auth-page"><section className="auth-card">
    <p className="overline">STAFF ACCOUNT SETUP</p>
    <h1>Set your password</h1>
    <p className="auth-copy">Use the one-time invitation link to activate your staff account.</p>
    {!token ? <div className="notice notice-error" role="alert">This invitation link is missing its token.</div> : <>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      <form className="stack-form" onSubmit={(event) => {
        event.preventDefault();
        setError("");
        if (password !== confirmPassword) {
          setError("The passwords do not match.");
          return;
        }
        mutation.mutate();
      }}>
        <Field label="Password"><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} maxLength={128} required /><small>Use at least 12 characters.</small></Field>
        <Field label="Confirm password"><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={12} maxLength={128} required /></Field>
        <button className="button button-red full-width" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Activating account…" : "Set password and continue"}</button>
      </form>
    </>}
    <p className="privacy-note">This invitation can only be used once and expires after seven days.</p>
  </section></div>;
}

function RegisterPage() {
  const [form, setForm] = useState({ fullName: "", publicName: "", email: "", password: "", county: "", constituency: "" });
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ message: string; developmentVerificationUrl?: string } | null>(null);
  const mutation = useMutation({
    mutationFn: () => api<{ message: string; developmentVerificationUrl?: string }>("/auth/register", {
      method: "POST",
      body: jsonBody(form),
    }),
    onSuccess: setResult,
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Registration failed."),
  });
  const update = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement>) => setForm((value) => ({ ...value, [key]: event.target.value }));
  return <AuthFrame title="Join the conversation" copy="Create an account to submit proposals and participate. Political affiliation is not requested.">
    {result ? <div className="notice notice-success"><strong>{result.message}</strong>{result.developmentVerificationUrl && <p className="dev-verification">Development-only verification link: <a href={result.developmentVerificationUrl}>Verify this email</a></p>}</div> : <>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      <form className="stack-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(); }}>
        <Field label="Full name"><input autoComplete="name" value={form.fullName} onChange={update("fullName")} minLength={2} maxLength={160} required /></Field>
        <Field label="Public display name (optional)"><input value={form.publicName} onChange={update("publicName")} maxLength={100} /></Field>
        <Field label="Email address"><input type="email" autoComplete="email" value={form.email} onChange={update("email")} required /></Field>
        <Field label="Password"><input type="password" autoComplete="new-password" value={form.password} onChange={update("password")} minLength={12} maxLength={128} required /><small>Use at least 12 characters. Passwords are never stored as plain text.</small></Field>
        <div className="form-columns"><Field label="County"><input value={form.county} onChange={update("county")} required /></Field><Field label="Constituency (optional)"><input value={form.constituency} onChange={update("constituency")} /></Field></div>
        <button className="button button-red full-width" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Creating account…" : "Create account"}</button>
      </form>
    </>}
    <p className="auth-switch">Already registered? <Link to="/signin">Sign in</Link></p>
  </AuthFrame>;
}

function AuthFrame({ title, copy, children }: { title: string; copy: string; children: ReactNode }) {
  return <div className="auth-page"><section className="auth-card"><p className="overline">CITIZEN ACCOUNT</p><h1>{title}</h1><p className="auth-copy">{copy}</p>{children}<p className="privacy-note">Your account email and phone number are never shown publicly. <Link to="/privacy">Read our privacy approach</Link>.</p></section></div>;
}

function Field({ label: fieldLabel, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{fieldLabel}</span>{children}</label>;
}

function SubmissionPage({ user }: { user: User | null }) {
  const [form, setForm] = useState({
    title: "", problem: "", solution: "", whyItMatters: "", expectedImpact: "",
    department: "", institution: "", county: "", category: "",
  });
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ idea: Idea; duplicateSuggestions: Idea[]; message: string } | null>(null);
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: () => api<{ idea: Idea; duplicateSuggestions: Idea[]; message: string }>("/ideas", {
      method: "POST",
      body: jsonBody({ ...form, department: form.department || undefined, institution: form.institution || undefined }),
    }),
    onSuccess: (data) => setCreated(data),
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The idea could not be submitted."),
  });
  const update = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((value) => ({ ...value, [key]: event.target.value }));

  if (!user) return <div className="content-width page-shell"><PageHeader overline="SUBMIT AN IDEA" title="Start with the issue you want to change." description="An account is required so you can retain ownership and follow your proposal." /><EmptyState title="Sign in to submit a proposal"><Link className="inline-link" to="/signin?next=/ideas/new">Sign in or create an account →</Link></EmptyState></div>;
  if (!user.emailVerifiedAt) return <div className="content-width page-shell"><PageHeader overline="SUBMIT AN IDEA" title="Verify your email first." description="Email verification helps protect accounts and prevent duplicate or automated participation." /><EmptyState title="Check your email">Use the verification link we sent before submitting or supporting proposals.</EmptyState></div>;
  if (created) return <div className="content-width page-shell">
    <PageHeader overline="SUBMISSION RECEIVED" title="Your idea is in the review queue." description="It is not public until a moderator reviews and approves it." />
    <div className="submission-confirmation"><span className="confirm-mark">✓</span><div><h2>{created.idea.title}</h2><p>Tracking number <strong>{created.idea.trackingCode}</strong></p><p>{created.message}</p><button className="button button-navy" onClick={() => navigate(`/tracker?code=${encodeURIComponent(created.idea.trackingCode)}`)}>Track this submission <span aria-hidden="true">→</span></button></div></div>
    {!!created.duplicateSuggestions.length && <div className="duplicate-note"><strong>Similar published ideas to review</strong><p>These are only text-based suggestions. Your proposal was not merged or rejected.</p>{created.duplicateSuggestions.map((idea) => <Link key={idea.id} to={`/ideas/${idea.slug}`}>{idea.title} · {idea.trackingCode}</Link>)}</div>}
  </div>;

  return <div className="content-width page-shell">
    <PageHeader overline="IDEA SUBMISSION" title="Describe the change you want to see." description="Submitted proposals enter moderation. Only approved ideas are public. Keep personal contact information out of your proposal text." />
    {error && <div className="notice notice-error" role="alert">{error}</div>}
    <form className="submission-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(); }}>
      <div className="form-progress"><span className="progress-current">01</span><div><strong>Tell us what needs to change</strong><small>Required fields are marked in each form label.</small></div></div>
      <Field label="Idea title"><input value={form.title} onChange={update("title")} minLength={8} maxLength={160} placeholder="A short, specific proposal title" required /></Field>
      <Field label="What problem are you addressing?"><textarea value={form.problem} onChange={update("problem")} minLength={20} maxLength={5000} rows={4} required placeholder="Describe the issue, who is affected, and where it happens." /></Field>
      <Field label="What change do you propose?"><textarea value={form.solution} onChange={update("solution")} minLength={20} maxLength={5000} rows={4} required placeholder="Describe a practical solution. Supporting research can be added by a researcher later." /></Field>
      <div className="form-columns"><Field label="Why does this matter?"><textarea value={form.whyItMatters} onChange={update("whyItMatters")} minLength={10} maxLength={3000} rows={3} required /></Field><Field label="Expected impact"><textarea value={form.expectedImpact} onChange={update("expectedImpact")} minLength={10} maxLength={3000} rows={3} required /></Field></div>
      <div className="form-columns"><Field label="Category"><select value={form.category} onChange={update("category")} required><option value="">Choose one</option>{Object.entries(categoryLabels).map(([key, value]) => <option value={key} key={key}>{value}</option>)}</select></Field><Field label="County affected"><input value={form.county} onChange={update("county")} required maxLength={80} /></Field></div>
      <div className="form-columns"><Field label="Relevant department or ministry (optional)"><input value={form.department} onChange={update("department")} maxLength={160} /></Field><Field label="Relevant institution (optional)"><select value={form.institution} onChange={update("institution")}><option value="">Not sure yet</option><option>National Assembly</option><option>Senate</option><option>County Government</option><option>Other</option></select></Field></div>
      <div className="notice notice-info"><strong>What happens next?</strong><span>A moderator reviews the proposal. Similarity suggestions are advisory only; they do not merge proposals. You’ll receive a unique tracking number as soon as the submission is accepted for review.</span></div>
      <button className="button button-red" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Submitting…" : "Submit for review"} <span aria-hidden="true">→</span></button>
    </form>
  </div>;
}

function IdeaDetailPage({ user }: { user: User | null }) {
  const { slug = "" } = useParams();
  const queryClient = useQueryClient();
  const [commentText, setCommentText] = useState("");
  const [message, setMessage] = useState("");
  const [matchConsent, setMatchConsent] = useState(false);
  const detailsQuery = useQuery({ queryKey: ["idea", slug], queryFn: () => api<IdeaDetails>(`/ideas/${encodeURIComponent(slug)}`) });
  const commentsQuery = useQuery({ queryKey: ["comments", slug], queryFn: () => api<{ comments: Comment[] }>(`/ideas/${encodeURIComponent(slug)}/comments`), enabled: detailsQuery.isSuccess });
  const support = useMutation({
    mutationFn: () => api<{ supportCount: number }>(`/ideas/${encodeURIComponent(detailsQuery.data!.idea.id)}/support`, { method: "POST" }),
    onSuccess: (result) => {
      queryClient.setQueryData(["idea", slug], (current: IdeaDetails | undefined) => current ? { ...current, supportCount: result.supportCount } : current);
      setMessage("Your support has been recorded.");
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not record support."),
  });
  const comment = useMutation({
    mutationFn: () => api(`/ideas/${encodeURIComponent(detailsQuery.data!.idea.id)}/comments`, { method: "POST", body: jsonBody({ body: commentText }) }),
    onSuccess: () => {
      setCommentText("");
      setMessage("Your comment was added.");
      queryClient.invalidateQueries({ queryKey: ["comments", slug] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not post comment."),
  });
  const matching = useMutation({
    mutationFn: (ideaId: string) => api<{
      suggestions: Array<{
        relationship: string;
        rationale: string;
        source: { ref: string; title: string; citation: string; referenceLabel: string; sourceType: string; url: string };
      }>;
      note: string;
    }>(`/assistant/match/${encodeURIComponent(ideaId)}`, {
      method: "POST",
      body: jsonBody({ consent: true }),
    }),
  });
  if (detailsQuery.isLoading) return <div className="content-width page-shell"><Loading text="Loading idea and its public record…" /></div>;
  if (detailsQuery.isError) return <div className="content-width page-shell"><ApiNotice error={detailsQuery.error} /><Link className="inline-link" to="/ideas">← Back to ideas</Link></div>;
  const { idea, legislativeConnections, milestones, supportCount } = detailsQuery.data!;
  return <div className="content-width page-shell">
    <div className="breadcrumb"><Link to="/ideas">Explore ideas</Link><span>/</span><span>{idea.trackingCode}</span></div>
    <div className="detail-layout">
      <article className="detail-main">
        <div className="detail-tags"><CategoryBadge category={idea.category} /><StatusBadge status={idea.status} verified={idea.verification === "verified"} /></div>
        <h1>{idea.title}</h1>
        <p className="detail-summary">{idea.problem}</p>
        <div className="detail-meta"><span>{idea.county} County</span><span>Tracking number <strong>{idea.trackingCode}</strong></span><span>Published {formatDate(idea.publishedAt)}</span></div>
        <section className="detail-section"><h2>The proposed solution</h2><p>{idea.solution}</p></section>
        {idea.whyItMatters && <section className="detail-section"><h2>Why this matters</h2><p>{idea.whyItMatters}</p></section>}
        {idea.expectedImpact && <section className="detail-section"><h2>Expected impact</h2><p>{idea.expectedImpact}</p></section>}
        <section className="detail-section">
          <div className="section-heading compact"><div><p className="overline">PARLIAMENTARY TRACKER</p><h2>Progress and evidence</h2></div><Link className="inline-link" to={`/tracker?code=${encodeURIComponent(idea.trackingCode)}`}>Open tracker →</Link></div>
          <MilestoneList milestones={milestones} />
          <p className="explain-note">Public support is not proof of endorsement or adoption. Official milestones appear only with a verification status and source.</p>
          <div className="action-list">
            {legislativeConnections.length ? legislativeConnections.map((entry, index) => {
              const action = entry.action ?? entry;
              return <div className="action-record" key={entry.actionId ?? action.title ?? index}><span className="verified-check">✓</span><div><strong>{action.title ?? "Parliamentary record"}</strong><p>{label(action.actionType ?? "")} · {action.referenceNumber ?? "Reference not supplied"} · {action.status ?? "Status not recorded"}</p><small>{entry.relationship.replaceAll("_", " ")} · {entry.evidenceSummary}</small></div><a href={action.officialDocumentUrl ?? action.hansardUrl ?? action.kenyaLawUrl ?? "#"} target="_blank" rel="noreferrer">Source ↗</a></div>;
            }) : <EmptyState title="No verified parliamentary link yet">No formal action is connected to this idea in the published record.</EmptyState>}
          </div>
        </section>
        <section className="detail-section ai-match-panel">
          <p className="overline">AI-ASSISTED RESEARCH</p>
          <h2>Explore possible legal connections</h2>
          <p>This optional check compares the public proposal with verified legal and parliamentary excerpts. It does not prove that a legislator or Parliament adopted the idea.</p>
          <label className="toggle-row assistant-consent"><input type="checkbox" checked={matchConsent} onChange={(event) => setMatchConsent(event.target.checked)} /><span>I agree to send this publicly visible proposal to OpenAI for comparison. No account or author details are included.</span></label>
          <button className="button button-outline" disabled={!matchConsent || matching.isPending} onClick={() => matching.mutate(idea.id)}>{matching.isPending ? "Comparing verified sources…" : "Suggest possible connections"}</button>
          {matching.isError && <ApiNotice error={matching.error} />}
          {matching.data && <div className="match-suggestions"><p>{matching.data.note}</p>{matching.data.suggestions.map((suggestion) => <article className="simple-record" key={`${suggestion.source.ref}-${suggestion.relationship}`}><strong>{suggestion.source.citation} · {suggestion.source.referenceLabel}</strong><p>{label(suggestion.relationship)}: {suggestion.rationale}</p><a href={suggestion.source.url} target="_blank" rel="noreferrer">Review original source ↗</a></article>)}</div>}
        </section>
        <section className="detail-section discussion-section">
          <div className="section-heading compact"><div><p className="overline">COMMUNITY DISCUSSION</p><h2>Share a constructive response</h2></div></div>
          {message && <div className="form-message" role="status">{message}</div>}
          {user?.emailVerifiedAt ? <form className="comment-form" onSubmit={(event) => { event.preventDefault(); comment.mutate(); }}><textarea value={commentText} onChange={(event) => setCommentText(event.target.value)} rows={3} minLength={3} maxLength={5000} placeholder="Ask a question, suggest an improvement or share evidence…" required /><div className="comment-actions"><small>Be respectful. Personal information and abusive content may be moderated.</small><button className="button button-navy button-small" disabled={comment.isPending}>{comment.isPending ? "Posting…" : "Post comment"}</button></div></form>
            : <p className="muted-copy"><Link to="/signin">Sign in with a verified account</Link> to join the discussion.</p>}
          {commentsQuery.isLoading && <Loading text="Loading discussion…" />}
          {commentsQuery.isError && <ApiNotice error={commentsQuery.error} />}
          {commentsQuery.data?.comments.length ? <div className="comments-list">{commentsQuery.data.comments.map((item) => <div className="comment" key={item.id}><strong>{item.authorName}</strong><time>{formatDate(item.createdAt)}</time><p>{item.body}</p></div>)}</div> : commentsQuery.data && <EmptyState title="No comments yet">Start a respectful discussion or add evidence to help refine the proposal.</EmptyState>}
        </section>
      </article>
      <aside className="detail-aside">
        <div className="support-card"><span className="overline">COMMUNITY SUPPORT</span><strong>{supportCount.toLocaleString()}</strong><span>supporters</span>{user?.emailVerifiedAt ? <button className="button button-red full-width" onClick={() => support.mutate()} disabled={support.isPending}>{support.isPending ? "Recording…" : "I support this idea"}</button> : <Link className="button button-red full-width" to="/signin">Sign in to support</Link>}{message && <small role="status">{message}</small>}<p>One account can support an idea once. Support does not mean Parliament has adopted it.</p></div>
        <div className="aside-fact"><span className="fact-icon">#</span><div><strong>Unique tracking ID</strong><p>{idea.trackingCode}</p></div></div>
        <div className="aside-fact"><span className="fact-icon">◎</span><div><strong>Community location</strong><p>{idea.county} County</p></div></div>
        <div className="aside-fact"><span className="fact-icon">↗</span><div><strong>Shareable public record</strong><p>Copy this page URL to share this proposal.</p></div></div>
      </aside>
    </div>
  </div>;
}

function MilestoneList({ milestones }: { milestones: LegislativeMilestone[] }) {
  if (!milestones.length) return <EmptyState title="No milestones recorded">When a milestone is added, its source and verification state will be shown here.</EmptyState>;
  return <ol className="timeline">{milestones.map((milestone) => <li className="timeline-item" key={milestone.id}>
    <span className={`timeline-marker ${milestone.verification === "verified" ? "verified-marker" : ""}`}>{milestone.verification === "verified" ? "✓" : "·"}</span>
    <div className="timeline-content"><div className="timeline-title-row"><strong>{milestone.title || milestoneLabels[milestone.stage] || label(milestone.stage)}</strong><span className={`verification-chip ${milestone.verification === "verified" ? "verified" : ""}`}>{milestone.verification === "verified" ? "Official record verified" : "Reported · not verified"}</span></div><p>{milestone.description}</p><div className="timeline-meta"><time>{formatDate(milestone.occurredAt)}</time>{milestone.sourceUrl && <a href={milestone.sourceUrl} target="_blank" rel="noreferrer">View source ↗</a>}</div></div>
  </li>)}</ol>;
}

function TrackerPage() {
  const [params, setParams] = useSearchParams();
  const [code, setCode] = useState(params.get("code") ?? "");
  const [submittedCode, setSubmittedCode] = useState(params.get("code") ?? "");
  const tracker = useQuery({
    queryKey: ["tracking", submittedCode],
    queryFn: () => api<IdeaDetails>(`/ideas/tracking/${encodeURIComponent(submittedCode)}`),
    enabled: Boolean(submittedCode),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = code.trim();
    setSubmittedCode(normalized);
    setParams(normalized ? { code: normalized } : {});
  }
  const item = tracker.data;
  return <div className="content-width page-shell">
    <PageHeader overline="PARLIAMENTARY TRACKER" title="Follow an idea through every step." description="Enter a tracking number to see its current status, the timeline, and any verified parliamentary records. Reported updates are shown separately." />
    <form className="tracker-form" onSubmit={submit}><label htmlFor="tracker-code">Idea tracking number</label><div><input id="tracker-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="e.g. ITP-2026-AB12CD34" required /><button className="button button-red">Track idea <span aria-hidden="true">→</span></button></div></form>
    {tracker.isLoading && submittedCode && <Loading text="Looking up the public record…" />}
    {tracker.isError && <ApiNotice error={tracker.error} />}
    {item && <section className="tracker-result">
      <div className="tracker-result-header"><div><p className="overline">{item.idea.trackingCode}</p><h2>{item.idea.title}</h2><p>{item.idea.county} County · {categoryLabels[item.idea.category] ?? label(item.idea.category)}</p></div><StatusBadge status={item.idea.status} verified={item.idea.verification === "verified"} /></div>
      <div className="status-explainer"><strong>How to read this record</strong><p>Public support, a legislator’s interest, formal parliamentary action and enactment are distinct. A milestone marked “reported · not verified” is not an official parliamentary fact.</p></div>
      <MilestoneList milestones={item.milestones} />
      <h3 className="subsection-title">Linked parliamentary records</h3>
      {item.legislativeConnections.length ? <div className="action-list">{item.legislativeConnections.map((entry, index) => <div className="action-record" key={entry.actionId ?? index}><span className="verified-check">✓</span><div><strong>{entry.action?.title ?? entry.title}</strong><p>{entry.action?.referenceNumber ?? entry.referenceNumber ?? "Reference not supplied"} · {entry.action?.status ?? entry.status}</p><small>{entry.relationship.replaceAll("_", " ")} · {entry.evidenceSummary}</small></div></div>)}</div>
        : <EmptyState title="No verified parliamentary action is linked">This means no verified connection has been published, not necessarily that no related discussion exists.</EmptyState>}
    </section>}
    {!submittedCode && <div className="status-definitions">{["Public support", "Representative interest", "Formal parliamentary action", "Enacted into law"].map((item, index) => <div key={item}><span>0{index + 1}</span><strong>{item}</strong><p>{["Community interest; not an endorsement.", "A recorded expression of interest.", "A source-backed official parliamentary step.", "Confirmed publication as law."][index]}</p></div>)}</div>}
  </div>;
}

function LegislatorsPage() {
  const [search, setSearch] = useState("");
  const [county, setCounty] = useState("");
  const [constituency, setConstituency] = useState("");
  const [ward, setWard] = useState("");
  const [chamber, setChamber] = useState("");
  const [leaderLookup, setLeaderLookup] = useState<{ county: string; constituency?: string; ward?: string } | null>(null);
  const query = new URLSearchParams();
  if (search) query.set("q", search);
  if (county) query.set("county", county);
  if (constituency) query.set("constituency", constituency);
  if (ward) query.set("ward", ward);
  if (chamber) query.set("chamber", chamber);
  const legislatorsQuery = useQuery({ queryKey: ["legislators", search, county, constituency, ward, chamber], queryFn: () => api<{ legislators: Legislator[] }>(`/legislators?${query.toString()}`) });
  const leadersQuery = useQuery({
    queryKey: ["representatives", leaderLookup],
    queryFn: () => api<{ representatives: Legislator[] }>(`/representatives?${new URLSearchParams(leaderLookup ?? {}).toString()}`),
    enabled: leaderLookup !== null,
  });
  const submitLeaderLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const countyName = String(form.get("lookupCounty") ?? "").trim();
    const constituencyName = String(form.get("lookupConstituency") ?? "").trim();
    const wardName = String(form.get("lookupWard") ?? "").trim();
    setLeaderLookup({
      county: countyName,
      ...(constituencyName ? { constituency: constituencyName } : {}),
      ...(wardName ? { ward: wardName } : {}),
    });
  };
  return <div className="content-width page-shell">
    <PageHeader overline="LEADER LOOKUP" title="Who represents your area?" description="Find your Senator and Woman Representative by county; add your constituency for an MP and ward for an MCA." />
    <form className="filters-panel" onSubmit={submitLeaderLookup}>
      <input name="lookupCounty" placeholder="County (required)" aria-label="County for leader lookup" required />
      <input name="lookupConstituency" placeholder="Constituency (for MP)" aria-label="Constituency for leader lookup" />
      <input name="lookupWard" placeholder="Ward (for MCA)" aria-label="Ward for leader lookup" />
      <button className="button button-red" type="submit">Find my leaders</button>
    </form>
    <div className="notice notice-info"><strong>Official sources</strong><span>Parliament profiles link to their official records. MCA profiles are sourced from county assemblies.</span></div>
    {leadersQuery.isLoading && <Loading text="Looking up verified representatives…" />}
    {leadersQuery.isError && <ApiNotice error={leadersQuery.error} />}
    {leadersQuery.data && !leadersQuery.data.representatives.length && <EmptyState title="No verified leaders found for that area">Check the spelling, or try again after verified records for that county, constituency and ward have been added.</EmptyState>}
    {!!leadersQuery.data?.representatives.length && <div className="legislator-grid">{leadersQuery.data.representatives.map((legislator) => <LegislatorCard key={legislator.id} legislator={legislator} />)}</div>}
    <section className="section-block">
      <div className="section-heading"><div><p className="overline">PUBLIC RECORDS</p><h2>Browse verified leader profiles</h2><p>Search published records by name, party, county, constituency or ward.</p></div></div>
      <div className="filters-panel"><label className="search-field"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, party or location" aria-label="Search legislators" /></label><input className="county-filter" value={county} onChange={(event) => setCounty(event.target.value)} placeholder="County" aria-label="Filter by county" /><input value={constituency} onChange={(event) => setConstituency(event.target.value)} placeholder="Constituency" aria-label="Filter by constituency" /><input value={ward} onChange={(event) => setWard(event.target.value)} placeholder="Ward" aria-label="Filter by ward" /><select value={chamber} onChange={(event) => setChamber(event.target.value)} aria-label="Filter by chamber"><option value="">All offices</option><option>National Assembly</option><option>Senate</option><option>County Assembly</option></select></div>
    {legislatorsQuery.isLoading && <Loading text="Loading verified profiles…" />}
    {legislatorsQuery.isError && <ApiNotice error={legislatorsQuery.error} />}
    {legislatorsQuery.data && !legislatorsQuery.data.legislators.length && <EmptyState title="No verified profiles to display">The directory will populate when administrators add and verify official public records.</EmptyState>}
    {!!legislatorsQuery.data?.legislators.length && <div className="legislator-grid">{legislatorsQuery.data.legislators.map((legislator) => <LegislatorCard key={legislator.id} legislator={legislator} />)}</div>}
    </section>
  </div>;
}

function LegislatorCard({ legislator }: { legislator: Legislator }) {
  const initials = legislator.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const area = [legislator.ward, legislator.constituency, legislator.county].filter(Boolean).join(", ");
  return <article className="legislator-card"><div className="legislator-identity">{legislator.photoUrl ? <img src={legislator.photoUrl} alt="" /> : <span className="legislator-avatar">{initials}</span>}<div><h2><Link to={`/legislators/${legislator.id}`}>{legislator.fullName}</Link></h2><p>{legislator.position}</p></div></div><dl><div><dt>Office</dt><dd>{legislator.chamber}</dd></div><div><dt>Area</dt><dd>{area || "Not recorded"}</dd></div>{legislator.officeLocation && <div><dt>Office location</dt><dd>{legislator.officeLocation}</dd></div>}<div><dt>Party</dt><dd>{legislator.party ?? "Not recorded"}</dd></div></dl><Link className="inline-link" to={`/legislators/${legislator.id}`}>View verified activity →</Link></article>;
}

function LegislatorProfilePage() {
  const { id = "" } = useParams();
  const profile = useQuery({
    queryKey: ["legislator", id],
    queryFn: () => api<{ legislator: Legislator; actions: Array<{ id: string; title: string; actionType: string; status: string; referenceNumber: string | null; introducedAt: string | null; officialDocumentUrl: string | null }>; ideas: Array<{ id: string; slug: string; title: string; trackingCode: string; relationship: string; evidenceSummary: string }> }>(`/legislators/${id}`),
  });
  if (profile.isLoading) return <div className="content-width page-shell"><Loading text="Loading verified profile…" /></div>;
  if (profile.isError) return <div className="content-width page-shell"><ApiNotice error={profile.error} /></div>;
  const { legislator, actions, ideas: linkedIdeas } = profile.data!;
  return <div className="content-width page-shell">
    <div className="breadcrumb"><Link to="/legislators">Legislators</Link><span>/</span><span>{legislator.fullName}</span></div>
    <section className="profile-header">{legislator.photoUrl ? <img className="legislator-profile-photo" src={legislator.photoUrl} alt={`${legislator.fullName} portrait`} /> : <span className="legislator-avatar large">{legislator.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</span>}<div><p className="overline">VERIFIED PUBLIC PROFILE</p><h1>{legislator.fullName}</h1><p>{legislator.position} · {legislator.chamber}</p><p>{[legislator.ward, legislator.constituency, legislator.county].filter(Boolean).join(", ") || "Area not recorded"}{legislator.party ? ` · ${legislator.party}` : ""}</p>{legislator.officeLocation && <p>Office location: {legislator.officeLocation}</p>}{legislator.officialProfileUrl && <a className="inline-link" href={legislator.officialProfileUrl} target="_blank" rel="noreferrer">Official profile ↗</a>}</div></section>
    <div className="profile-stats"><div><strong>{linkedIdeas.length}</strong><span>Verified citizen idea links</span></div><div><strong>{actions.length}</strong><span>Verified parliamentary actions</span></div></div>
    <div className="profile-columns"><section><h2>Citizen proposals linked</h2>{linkedIdeas.length ? linkedIdeas.map((idea) => <article className="simple-record" key={idea.id}><Link to={`/ideas/${idea.slug}`}>{idea.title}</Link><p>{idea.trackingCode} · {idea.relationship.replaceAll("_", " ")}</p><small>{idea.evidenceSummary}</small></article>) : <EmptyState title="No verified proposal links">No citizen proposals have a verified relationship to this profile.</EmptyState>}</section><section><h2>Parliamentary activity</h2>{actions.length ? actions.map((action) => <article className="simple-record" key={action.id}><strong>{action.title}</strong><p>{label(action.actionType)} · {action.referenceNumber ?? "No reference supplied"} · {action.status}</p><small>{formatDate(action.introducedAt)}</small>{action.officialDocumentUrl && <a href={action.officialDocumentUrl} target="_blank" rel="noreferrer">Official source ↗</a>}</article>) : <EmptyState title="No verified actions">No verified parliamentary records are linked to this profile yet.</EmptyState>}</section></div>
  </div>;
}

function ReportsPage() {
  const [period, setPeriod] = useState<ReportSummary["period"]>("current_quarter");
  const report = useQuery({
    queryKey: ["report-summary", period],
    queryFn: () => api<ReportSummary>(`/reports/summary?period=${period}`),
  });
  return <div className="content-width page-shell">
    <PageHeader overline="PUBLIC IMPACT REPORTS" title="Progress, not just popularity." description="Quarterly reports show ideas submitted, public attention, verified legislative steps and unresolved issues. Counts come from the database, never from placeholder fixtures." />
    <div className="filters-panel report-filter"><label htmlFor="report-period">Reporting period</label><select id="report-period" value={period} onChange={(event) => setPeriod(event.target.value as ReportSummary["period"])}><option value="current_quarter">Current quarter</option><option value="last_quarter">Previous quarter</option><option value="all_time">All recorded data</option></select></div>
    {report.isLoading && <Loading text="Preparing public report…" />}
    {report.isError && <ApiNotice error={report.error} />}
    {report.data && <>
      <div className="report-period"><div><p className="overline">LIVE DATABASE SUMMARY</p><strong>{report.data.reportingPeriod}</strong><span>Updated {formatDate(report.data.generatedAt)}</span></div><span className="verified-flag">Source-backed figures</span></div>
      <div className="report-kpis"><div><strong>{report.data.ideasSubmitted.toLocaleString()}</strong><span>Ideas submitted in period</span></div><div><strong>{report.data.ideas.toLocaleString()}</strong><span>Ideas published in period</span></div><div><strong>{report.data.ideasWithAttention.toLocaleString()}</strong><span>Ideas receiving public attention</span></div><div><strong>{report.data.supporters.toLocaleString()}</strong><span>Support records in period</span></div><div><strong>{report.data.verifiedLegislativeConnections.toLocaleString()}</strong><span>Verified legislative links in period</span></div><div><strong>{report.data.verifiedMilestones.toLocaleString()}</strong><span>Verified milestones in period</span></div><div><strong>{report.data.enactedIdeas.toLocaleString()}</strong><span>Ideas recorded as enacted in period</span></div><div><strong>{report.data.unresolvedIdeas.toLocaleString()}</strong><span>Currently unresolved published ideas</span></div></div>
      <div className="report-columns"><section className="report-panel"><h2>By category</h2>{report.data.byCategory.length ? report.data.byCategory.map((row) => <div className="report-row" key={row.category}><span>{categoryLabels[row.category] ?? label(row.category)}</span><strong>{row.count}</strong></div>) : <EmptyState title="No published category data" />}</section><section className="report-panel"><h2>By recorded stage</h2>{report.data.byStatus.length ? report.data.byStatus.map((row) => <div className="report-row" key={row.status}><span>{ideaStatuses[row.status] ?? label(row.status)}</span><strong>{row.count}</strong></div>) : <EmptyState title="No published stage data" />}</section></div>
      <p className="report-footnote">“Public attention” means at least one support, visible comment or verified legislative connection in the period. “Unresolved” is a current snapshot of published ideas not marked enacted, rejected, withdrawn or closed. These counts are not a measure of a representative’s effectiveness. Popularity, expressions of interest, formal parliamentary action and enactment remain distinct.</p>
    </>}
  </div>;
}

function LawAssistantPage({ user }: { user: User | null }) {
  const [question, setQuestion] = useState("");
  const [consent, setConsent] = useState(false);
  const status = useQuery({
    queryKey: ["law-assistant-status"],
    queryFn: () => api<{ provider: "openai" | "ollama"; providerConfigured: boolean; model: string; verifiedSources: number }>("/assistant/status"),
  });
  const sources = useQuery({
    queryKey: ["law-sources"],
    queryFn: () => api<{ sources: Array<{ id: string; title: string; citation: string; sourceUrl: string; sourceType: string; publicationDate: string | null }> }>("/law-sources"),
  });
  const ask = useMutation({
    mutationFn: () => api<{
      answer: string;
      citations: Array<{ ref: string; title: string; citation: string; referenceLabel: string; sourceType: string; url: string }>;
      disclaimer: string;
    }>("/assistant/ask", { method: "POST", body: jsonBody({ question, consent }) }),
  });
  const isReady = Boolean(status.data?.providerConfigured && status.data.verifiedSources > 0);
  const providerLabel = status.data?.provider === "ollama" ? "the local Ollama model on this server" : "OpenAI";
  return <div className="content-width page-shell">
    <PageHeader overline="KENYAN LAW ASSISTANT" title="Explore the law, with sources." description="Ask general questions about Kenya’s Constitution, legislation and official parliamentary records. Answers are generated from staff-verified source excerpts and are not legal advice." backTo={user && user.role !== "citizen" ? undefined : "/"} />
    {status.isError && <ApiNotice error={status.error} />}
    {status.data && !status.data.providerConfigured && <div className="notice notice-info"><strong>{status.data.provider === "ollama" ? "Local model unavailable" : "AI provider not configured"}</strong><span>{status.data.provider === "ollama" ? `Start Ollama and pull ${status.data.model} on the application server to enable answers.` : "Set the server-side OPENAI_API_KEY to enable answers. The key is never sent to the browser."}</span></div>}
    {status.data && status.data.verifiedSources === 0 && <div className="notice notice-info"><strong>No verified law sources are indexed</strong><span>Import substantive legal text from Kenya Law, Parliament, or the Kenya Law Reform Commission. It becomes available to the assistant only after an authorized reviewer verifies the text and citation.</span>{user && ["super_admin", "platform_admin", "researcher"].includes(user.role) && <Link className="inline-link" to="/admin/legal-sources">Manage legal sources →</Link>}{user && ["super_admin", "platform_admin", "verification_officer"].includes(user.role) && <Link className="inline-link" to="/admin/verification">Review sources for verification →</Link>}</div>}
    <section className="assistant-card">
      <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); ask.mutate(); }}>
        <Field label="Your legal information question"><textarea value={question} onChange={(event) => setQuestion(event.target.value)} minLength={8} maxLength={2000} rows={5} placeholder="For example: What does the Constitution say about public participation in law-making?" required /></Field>
        <label className="toggle-row assistant-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>I understand my question will be processed by {providerLabel} to generate an answer. I will not include names, account details or other sensitive personal information.</span></label>
        <button className="button button-red" disabled={!isReady || !consent || ask.isPending}>{ask.isPending ? "Checking verified sources…" : "Ask about Kenyan law"}</button>
      </form>
      {ask.isError && <ApiNotice error={ask.error} />}
      {ask.data && <article className="assistant-answer"><p className="overline">INFORMATIONAL RESPONSE</p><p className="assistant-answer-text">{ask.data.answer}</p>{ask.data.citations.length > 0 && <div className="assistant-citations"><strong>Sources cited</strong>{ask.data.citations.map((source) => <a key={source.ref} href={source.url} target="_blank" rel="noreferrer">[{source.ref}] {source.citation} · {source.referenceLabel} ↗</a>)}</div>}<p className="report-footnote">{ask.data.disclaimer}</p></article>}
    </section>
    <section className="assistant-sources"><div className="section-heading"><div><p className="overline">VERIFIED KNOWLEDGE BASE</p><h2>Sources the assistant can use</h2></div></div>{sources.isLoading && <Loading />}{sources.isError && <ApiNotice error={sources.error} />}{sources.data?.sources.length ? sources.data.sources.map((source) => <article className="simple-record" key={source.id}><strong>{source.citation}</strong><p>{source.title} · {label(source.sourceType)}{source.publicationDate ? ` · Published ${formatDate(source.publicationDate)}` : ""}</p><a href={source.sourceUrl} target="_blank" rel="noreferrer">Open official source ↗</a></article>) : sources.data && <EmptyState title="No verified source documents yet">The assistant will not guess when no verified source text is available.</EmptyState>}</section>
    <p className="report-footnote">The platform does not save questions or answers. Questions are processed by {providerLabel}; local Ollama requests stay on the configured application server and are not sent to OpenAI. This tool provides general legal information, not legal advice, and may be incomplete or mistaken. Check the linked official source and consult a qualified Kenyan advocate for advice about a specific situation.</p>
  </div>;
}

function ProcessPage() {
  const steps = [
    ["01", "Submit an idea", "Write about the problem, proposed solution, why it matters and the expected impact. A moderator reviews the submission."],
    ["02", "Discuss and refine", "Once approved, people can support the idea and take part in moderated discussion."],
    ["03", "Build public visibility", "Support counts show community interest, not endorsement by a legislator or Parliament."],
    ["04", "Record representative interest", "A response is logged separately and should be linked to a source or dated record."],
    ["05", "Track formal parliamentary action", "Researchers record motions, petitions, bills, committee steps and other official pathways."],
    ["06", "Verify every connection", "A verification officer checks the evidence before an official event or relationship is marked verified."],
    ["07", "See the outcome", "If a related measure becomes law, its official source and the nature of the connection are shown."],
  ];
  return <div className="content-width page-shell">
    <PageHeader overline="UNDERSTAND THE PROCESS" title="How an idea can reach Parliament." description="The platform’s community advocacy workflow is separate from Kenya’s constitutional law-making process. Not every proposal follows every stage or becomes legislation." />
    <div className="process-layout"><ol className="process-steps">{steps.map(([number, title, copy]) => <li key={number}><span>{number}</span><div><h2>{title}</h2><p>{copy}</p></div></li>)}</ol><aside className="process-aside"><p className="overline">KEEP THE RECORD HONEST</p><h2>Support is not adoption.</h2><p>10,000 supporters would show public interest. It would not prove a legislator has taken it up, Parliament has acted, or a law has been enacted.</p><div className="process-key"><span className="key-reported" />Community-reported update</div><div className="process-key"><span className="key-verified" />Verified official record</div><Link className="inline-link" to="/tracker">Open the tracker →</Link></aside></div>
    <section className="education-panel"><p className="overline">KENYA'S LEGISLATIVE PROCESS</p><h2>Parliamentary steps can vary.</h2><p>In general, a bill may be introduced, read, considered by a committee, debated and voted on, then proceed through constitutionally required steps including presidential assent and publication. Petitions, questions and committee recommendations follow different pathways. This platform records source-backed events; it does not replace official parliamentary or legal publications.</p><div className="official-links"><a href="https://www.parliament.go.ke/" target="_blank" rel="noreferrer">Parliament of Kenya ↗</a><a href="https://new.kenyalaw.org/" target="_blank" rel="noreferrer">Kenya Law ↗</a></div></section>
  </div>;
}

function AboutPage() {
  return <div className="content-width page-shell">
    <PageHeader overline="ABOUT THE PLATFORM" title="A public-interest record for citizen ideas." description="Ideas to Parliament is designed as an independent, non-partisan civic participation and accountability platform." />
    <div className="about-grid"><section><h2>Our purpose</h2><p>Make it easier for people in Kenya to submit community priorities, see how proposals are reviewed, and follow any verified parliamentary engagement that may result.</p><h2>Our principles</h2><ul className="principle-list"><li>Equal access regardless of party, constituency or background.</li><li>Clear separation between popularity and formal legislative action.</li><li>Evidence-linked records with verification status and correction paths.</li><li>Respectful, moderated participation and protection of personal data.</li></ul></section><aside><p className="overline">INDEPENDENCE & LIMITS</p><h2>Transparency without false claims.</h2><p>The platform is not Parliament and cannot guarantee that an idea will be considered or enacted. Official records remain the authority for parliamentary and legal events.</p><Link className="inline-link" to="/understand-the-process">Read how tracking works →</Link></aside></div>
  </div>;
}

function ContactPage() {
  const [form, setForm] = useState({ name: "", email: "", enquiryType: "general", message: "" });
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: () => api("/contact", { method: "POST", body: jsonBody(form) }),
    onSuccess: () => setSent(true),
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not send message."),
  });
  const update = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((value) => ({ ...value, [key]: event.target.value }));
  return <div className="content-width page-shell">
    <PageHeader overline="CONTACT & PARTNERSHIPS" title="Get in touch." description="Use this form for general, media, partnership or technical enquiries. Do not include sensitive personal information." />
    <div className="contact-layout"><section>{sent ? <div className="notice notice-success"><strong>Message received.</strong><span>Thank you. The platform team will review your enquiry.</span></div> : <>
      {error && <div className="notice notice-error">{error}</div>}
      <form className="contact-form" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}><Field label="Name"><input value={form.name} onChange={update("name")} required /></Field><Field label="Email"><input type="email" value={form.email} onChange={update("email")} required /></Field><Field label="Enquiry type"><select value={form.enquiryType} onChange={update("enquiryType")}><option value="general">General</option><option value="media">Media</option><option value="partnership">Partnership</option><option value="technical">Technical support</option></select></Field><Field label="Message"><textarea value={form.message} onChange={update("message")} rows={5} minLength={10} maxLength={5000} required /></Field><button className="button button-red" disabled={mutation.isPending}>{mutation.isPending ? "Sending…" : "Send message"}</button></form>
    </>}</section><aside className="contact-aside"><p className="overline">WORK WITH US</p><h2>For organisations building public participation.</h2><p>We welcome conversations with civil society organisations, researchers, universities, media organisations and civic education initiatives.</p><p>Messages are stored for review by the platform team. Contact details are not published.</p></aside></div>
  </div>;
}

function DashboardPage({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const dashboard = useQuery({
    queryKey: ["account-dashboard"],
    queryFn: () => api<{ ideas: Idea[]; supportedIdeas: number; unreadNotifications: number; recentNotifications: Array<{ id: string; title: string; body: string; createdAt: string; readAt: string | null }> }>("/account/dashboard"),
    enabled: user?.role === "citizen",
  });
  if (!user) return <div className="content-width page-shell"><PageHeader overline="YOUR ACCOUNT" title="Sign in to view your dashboard." description="Track proposals you submitted, participation and notifications." /><Link className="button button-red" to="/signin">Sign in</Link></div>;
  if (user.role !== "citizen") return <Navigate to="/admin" replace />;
  return <div className="content-width page-shell">
    <PageHeader overline="CITIZEN DASHBOARD" title={`Kia ora, ${user.publicName || user.fullName.split(" ")[0]}.`} description="Follow your submissions, read updates and manage your contribution." action={<Link className="button button-red" to="/ideas/new">Submit an idea</Link>} />
    {dashboard.isLoading && <Loading />}
    {dashboard.isError && <ApiNotice error={dashboard.error} />}
    {dashboard.data && <>
      <div className="profile-stats"><div><strong>{dashboard.data.ideas.length}</strong><span>Ideas submitted</span></div><div><strong>{dashboard.data.supportedIdeas}</strong><span>Ideas supported</span></div><div><strong>{dashboard.data.unreadNotifications}</strong><span>Unread updates</span></div></div>
      <div className="dashboard-columns"><section><h2>Your submissions</h2>{dashboard.data.ideas.length ? dashboard.data.ideas.map((idea) => <article className="simple-record" key={idea.id}><Link to={idea.publishedAt ? `/ideas/${idea.slug}` : `/tracker?code=${encodeURIComponent(idea.trackingCode)}`}>{idea.title}</Link><p>{idea.trackingCode} · {ideaStatuses[idea.status] ?? label(idea.status)}</p><small>Submitted {formatDate(idea.createdAt)}</small></article>) : <EmptyState title="No submissions yet">Share your first proposal to start following its progress.</EmptyState>}</section><section><h2>Recent notifications</h2>{dashboard.data.recentNotifications.length ? dashboard.data.recentNotifications.map((notice) => <article className="simple-record" key={notice.id}><strong>{notice.title}</strong><p>{notice.body}</p><small>{formatDate(notice.createdAt)} {notice.readAt ? "· Read" : "· Unread"}</small></article>) : <EmptyState title="No notifications yet">We’ll show verified updates and account notices here.</EmptyState>}<button className="button button-outline" onClick={() => navigate("/account/settings")}>Account & notification settings</button></section></div>
    </>}
  </div>;
}

function AccountSettingsPage({ user }: { user: User | null }) {
  const [preferences, setPreferences] = useState({ emailUpdates: false, inAppUpdates: true });
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [deleteMessage, setDeleteMessage] = useState("");
  const prefsQuery = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: () => api<{ preferences: typeof preferences }>("/account/notification-preferences"),
    enabled: Boolean(user),
  });
  useEffect(() => { if (prefsQuery.data) setPreferences(prefsQuery.data.preferences); }, [prefsQuery.data]);
  const save = useMutation({
    mutationFn: () => api("/account/notification-preferences", { method: "PUT", body: jsonBody(preferences) }),
    onSuccess: () => setMessage("Notification preferences saved."),
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not save preferences."),
  });
  const remove = useMutation({
    mutationFn: () => api<void>("/account/account", { method: "DELETE", body: jsonBody({ password }) }),
    onSuccess: () => { setCsrfToken(null); window.location.assign("/"); },
    onError: (error) => setDeleteMessage(error instanceof Error ? error.message : "Could not delete the account."),
  });
  if (!user) return <div className="content-width page-shell"><PageHeader overline="ACCOUNT SETTINGS" title="Sign in to manage your account." description="Account and privacy settings require authentication." /><Link className="button button-red" to="/signin">Sign in</Link></div>;
  return <div className="content-width page-shell"><PageHeader overline="ACCOUNT SETTINGS" title="Your data and preferences." description="Manage optional notifications or request an export of your personal account data." />
    <div className="settings-card"><h2>Notifications</h2>{prefsQuery.isError && <ApiNotice error={prefsQuery.error} />}<label className="toggle-row"><input type="checkbox" checked={preferences.inAppUpdates} onChange={(event) => setPreferences((value) => ({ ...value, inAppUpdates: event.target.checked }))} /><span><strong>In-app updates</strong><small>Verified milestones, moderation updates and account notices.</small></span></label><label className="toggle-row"><input type="checkbox" checked={preferences.emailUpdates} onChange={(event) => setPreferences((value) => ({ ...value, emailUpdates: event.target.checked }))} /><span><strong>Email updates</strong><small>Optional email notifications when email delivery is configured.</small></span></label><button className="button button-navy" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save preferences"}</button>{message && <p role="status">{message}</p>}</div>
    <div className="settings-card"><h2>Download your data</h2><p>Export your profile, submissions, comments and support records as JSON.</p><a className="button button-outline" href="/api/account/export">Download account data</a></div>
    <div className="settings-card danger-zone"><h2>Delete your account</h2><p>Personal profile details will be anonymised and your support records removed. Public proposals and discussions may remain attributed to “Deleted user” to preserve the public record. This cannot be undone.</p>{deleteMessage && <div className="notice notice-error">{deleteMessage}</div>}<form onSubmit={(event) => { event.preventDefault(); if (window.confirm("Delete your account and anonymise your profile?")) remove.mutate(); }}><Field label="Confirm your password"><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field><button className="button button-danger" disabled={remove.isPending}>{remove.isPending ? "Deleting…" : "Delete my account"}</button></form></div>
  </div>;
}

function AdminPage({ user }: { user: User | null }) {
  const queryClient = useQueryClient();
  const isAdministrator = Boolean(user && ["super_admin", "platform_admin"].includes(user.role));
  const canModerateIdeas = Boolean(user && ["super_admin", "platform_admin", "moderator"].includes(user.role));
  const canManageSources = Boolean(user && ["super_admin", "platform_admin", "researcher"].includes(user.role));
  const canVerifyRecords = Boolean(user && ["super_admin", "platform_admin", "verification_officer"].includes(user.role));
  const overview = useQuery({ queryKey: ["admin-overview"], queryFn: () => api<Record<string, number>>("/admin/overview"), enabled: isAdministrator });
  const queue = useQuery({ queryKey: ["admin-queue"], queryFn: () => api<{ submissions: Array<Idea & { authorName: string; authorEmail: string }> }>("/admin/ideas?status=needs_review"), enabled: canModerateIdeas });
  const [actionError, setActionError] = useState("");
  const review = useMutation({
    mutationFn: (payload: { id: string; status: string; reason: string }) => api(`/admin/ideas/${payload.id}/status`, { method: "PATCH", body: jsonBody({ status: payload.status, reason: payload.reason }) }),
    onSuccess: () => {
      setActionError("");
      queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      queryClient.invalidateQueries({ queryKey: ["admin-queue"] });
    },
    onError: (error) => setActionError(error instanceof Error ? error.message : "The review action failed."),
  });
  const staffRole = user && ["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"].includes(user.role);
  if (!user || !staffRole) return <div className="content-width page-shell"><PageHeader overline="ADMINISTRATION" title="Staff access required." description="This route is protected by server-side role checks. A hidden button is not a permission boundary." /><Link className="button button-outline" to="/">Return home</Link></div>;
  const overviewMetrics: Array<{ key: string; title: string; detail: string; icon: AdminNavIconName }> = [
    { key: "submissions", title: "Submitted ideas", detail: "Across all proposal categories", icon: "review" },
    { key: "registeredUsers", title: "Registered accounts", detail: "Accounts on the platform", icon: "leaders" },
    { key: "verificationQueue", title: "Evidence to verify", detail: "Waiting for a verification officer", icon: "verify" },
    { key: "reportedContent", title: "Open reports", detail: "Awaiting moderator action", icon: "messages" },
  ];
  const activityMetrics: Array<{ key: string; title: string; icon: AdminNavIconName }> = [
    { key: "pendingSubmissions", title: "Ideas awaiting first review", icon: "review" },
    { key: "approvedIdeas", title: "Published ideas", icon: "dashboard" },
    { key: "legislativeActions", title: "Recorded legislative actions", icon: "legal" },
  ];
  const shortcuts: Array<{ to: string; title: string; icon: AdminNavIconName }> = [];
  if (canVerifyRecords) shortcuts.push({ to: "/admin/verification", title: "Evidence verification", icon: "verify" });
  if (canModerateIdeas) shortcuts.push({ to: "/admin/reports", title: "Review content reports", icon: "review" });
  if (canManageSources) shortcuts.push({ to: "/admin/legal-sources", title: "Manage legal sources", icon: "legal" });
  if (isAdministrator) {
    shortcuts.push({ to: "/admin/legislators", title: "Manage legislators", icon: "leaders" });
    shortcuts.push({ to: "/admin/committees", title: "Manage committees", icon: "committees" });
    shortcuts.push({ to: "/admin/contact", title: "Contact messages", icon: "messages" });
    shortcuts.push({ to: "/admin/announcements", title: "Announcements", icon: "announcements" });
    shortcuts.push({ to: "/admin/audit-log", title: "Audit log", icon: "audit" });
    if (user.role === "super_admin") shortcuts.push({ to: "/admin/users", title: "Staff and accounts", icon: "staff" });
  }
  return <div className="content-width page-shell">
    <PageHeader overline="PLATFORM OVERVIEW" title="Admin dashboard" description="A clear view of citizen proposals, review activity and verified public records." />
    {overview.isError && <ApiNotice error={overview.error} />}
    {overview.isLoading && <Loading />}
    {overview.data && <div className="admin-metric-grid">{overviewMetrics.map((metric) => <article className="admin-metric-card" key={metric.key}>
      <div className="admin-metric-heading"><span>{metric.title}</span><AdminNavIcon name={metric.icon} /></div>
      <strong>{(overview.data[metric.key] ?? 0).toLocaleString()}</strong>
      <small>{metric.detail}</small>
    </article>)}</div>}
    <div className="admin-dashboard-grid">
      {canModerateIdeas && <section className="admin-queue admin-dashboard-panel"><div className="admin-panel-heading"><div><p className="overline">CITIZEN PROPOSALS</p><h2>Submissions awaiting review</h2><p>Review incoming proposals and record a clear decision.</p></div><span className="admin-panel-mark"><AdminNavIcon name="review" /></span></div>
        {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}
        {queue.isLoading && <Loading />}
        {queue.isError && <ApiNotice error={queue.error} />}
        {queue.data?.submissions.length ? queue.data.submissions.map((idea) => <article className="queue-item" key={idea.id}><div><span className="idea-code">{idea.trackingCode} · {idea.county} · {categoryLabels[idea.category] ?? label(idea.category)}</span><h3>{idea.title}</h3><p>{idea.problem}</p><small>Submitted by {idea.authorName} · {idea.authorEmail} · {formatDate(idea.createdAt)}</small><p className="queue-proposal"><strong>Proposed solution:</strong> {idea.solution}</p></div><div className="queue-actions"><button className="button button-red button-small" onClick={() => review.mutate({ id: idea.id, status: "open_for_support", reason: "Approved and published after moderation review." })} disabled={review.isPending}>Approve & publish</button><button className="button button-outline button-small" onClick={() => { const reason = window.prompt("Explain what changes are needed:"); if (reason?.trim()) review.mutate({ id: idea.id, status: "under_review", reason: reason.trim() }); }} disabled={review.isPending}>Request changes</button><button className="button button-danger button-small" onClick={() => { const reason = window.prompt("Provide a reason for rejection:"); if (reason?.trim()) review.mutate({ id: idea.id, status: "rejected", reason: reason.trim() }); }} disabled={review.isPending}>Reject</button></div></article>) : queue.data && <EmptyState title="No submissions awaiting review">New submissions will appear after email verification.</EmptyState>}
      </section>}
      <aside className="admin-dashboard-aside">
        <section className="admin-dashboard-panel admin-quick-actions"><div className="admin-panel-heading"><div><p className="overline">WORKSPACE</p><h2>Quick actions</h2></div></div>
          {shortcuts.length ? <div className="admin-shortcut-list">{shortcuts.map((shortcut) => <Link to={shortcut.to} key={shortcut.to}><AdminNavIcon name={shortcut.icon} /><span>{shortcut.title}</span><span className="admin-shortcut-arrow" aria-hidden="true">→</span></Link>)}</div> : <p className="admin-panel-copy">Your assigned review queues are available in the left navigation.</p>}
        </section>
        {overview.data && <section className="admin-dashboard-panel admin-activity-panel"><div className="admin-panel-heading"><div><p className="overline">PUBLIC RECORD</p><h2>Platform activity</h2></div></div>
          <div className="admin-activity-list">{activityMetrics.map((metric) => <div key={metric.key}><span className="admin-activity-icon"><AdminNavIcon name={metric.icon} /></span><span>{metric.title}</span><strong>{(overview.data[metric.key] ?? 0).toLocaleString()}</strong></div>)}</div>
        </section>}
      </aside>
    </div>
  </div>;
}

function AdminSubpage({ user, kind }: { user: User | null; kind: string }) {
  const queryClient = useQueryClient();
  const allowedRoles = ["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"];
  const adminOnly = ["audit-log", "legislators", "contact", "announcements", "users", "committees"].includes(kind);
  const endpoint = kind === "audit-log" ? "/admin/audit-log"
    : kind === "verification queue" ? "/admin/verification-queue"
      : kind === "legislators" ? "/admin/legislators"
        : kind === "reports" ? "/admin/reports"
          : kind === "legal-sources" ? "/admin/legal-sources"
        : kind === "contact" ? "/admin/contact"
            : kind === "users" ? "/admin/users"
          : kind === "announcements" ? "/admin/announcements"
              : "/admin/committees";
  const roleCanAccess = (role: string) => kind === "users" || kind === "audit-log"
    ? role === "super_admin"
    : kind === "reports"
      ? ["super_admin", "platform_admin", "moderator"].includes(role)
      : !adminOnly || ["super_admin", "platform_admin"].includes(role);
  const query = useQuery({
    queryKey: ["admin-data", kind],
    queryFn: () => api<Record<string, unknown>>(endpoint),
    enabled: Boolean(user && allowedRoles.includes(user.role) && roleCanAccess(user.role) && kind !== "announcements"),
  });
  const canVerifyRecords = Boolean(user && ["super_admin", "platform_admin", "verification_officer"].includes(user.role));
  const verify = useMutation({
    mutationFn: (item: { type: "action" | "milestone" | "evidence" | "link" | "legislator" | "committee" | "legalSource"; id: string; ideaId?: string }) => {
      const routes = {
        action: `/admin/actions/${item.id}/verify`,
        milestone: `/admin/milestones/${item.id}/verify`,
        evidence: `/admin/evidence/${item.id}/verify`,
        link: `/admin/ideas/${item.ideaId}/actions/${item.id}/verify`,
        legislator: `/admin/legislators/${item.id}/verify`,
        committee: `/admin/committees/${item.id}/verify`,
        legalSource: `/admin/legal-sources/${item.id}/verify`,
      };
      return api(routes[item.type], {
        method: item.type === "action" ? "POST" : "PATCH",
        body: jsonBody({ verification: "verified", notes: "Reviewed against the linked official source." }),
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-data", kind] }),
  });
  const [formMessage, setFormMessage] = useState("");
  const createRecord = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(endpoint, { method: "POST", body: jsonBody(body) }),
    onSuccess: () => {
      setFormMessage("Record saved.");
      queryClient.invalidateQueries({ queryKey: ["admin-data", kind] });
    },
    onError: (error) => setFormMessage(error instanceof Error ? error.message : "The record could not be saved."),
  });
  const importRecord = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/admin/legal-sources/import", { method: "POST", body: jsonBody(body) }),
    onSuccess: () => {
      setFormMessage("Official page imported as pending verification.");
      queryClient.invalidateQueries({ queryKey: ["admin-data", kind] });
      queryClient.invalidateQueries({ queryKey: ["admin-data", "verification queue"] });
      queryClient.invalidateQueries({ queryKey: ["law-sources"] });
    },
    onError: (error) => setFormMessage(error instanceof Error ? error.message : "The official page could not be imported."),
  });
  const updateContact = useMutation({
    mutationFn: (message: { id: string; status: string }) => api(`/admin/contact/${message.id}`, {
      method: "PATCH",
      body: jsonBody({ status: message.status }),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-data", kind] }),
  });
  const updateReport = useMutation({
    mutationFn: (change: { id: string; body: Record<string, unknown> }) => api(`/admin/reports/${change.id}`, {
      method: "PATCH",
      body: jsonBody(change.body),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-data", kind] }),
  });
  const updateUser = useMutation({
    mutationFn: (change: { id: string; body: Record<string, unknown> }) => api(`/admin/users/${change.id}/${"role" in change.body ? "role" : "status"}`, {
      method: "PATCH",
      body: jsonBody(change.body),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-data", kind] }),
  });
  const [inviteResult, setInviteResult] = useState<{ message: string; url?: string } | null>(null);
  const inviteUser = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<{ message: string; developmentInvitationUrl?: string }>("/admin/users/invite", {
      method: "POST",
      body: jsonBody(body),
    }),
    onSuccess: (result) => {
      setInviteResult({ message: result.message, url: result.developmentInvitationUrl });
      queryClient.invalidateQueries({ queryKey: ["admin-data", kind] });
    },
  });
  const validRole = user && allowedRoles.includes(user.role) && roleCanAccess(user.role);
  if (!validRole) return <div className="content-width page-shell"><ApiNotice error={new ApiError("Staff permission is required.", 403)} /></div>;
  const records = (key: string) => Array.isArray(query.data?.[key]) ? query.data[key] as Array<Record<string, unknown>> : [];
  return <div className="content-width page-shell">
    <PageHeader overline="ADMINISTRATION" title={label(kind)} description="Staff actions are permission-checked and recorded for accountability." />
    {query.isLoading && <Loading />}
    {query.isError && <ApiNotice error={query.error} />}
    {verify.isError && <ApiNotice error={verify.error} />}
    {kind === "audit-log" && records("auditLog").map((entry, index) => <article className="settings-card" key={String(entry.id ?? index)}><strong>{String(entry.action)}</strong><p>{String(entry.entityType)} · {String(entry.entityId ?? "—")} · {formatDate(String(entry.createdAt))}</p><small>{JSON.stringify(entry.metadata)}</small></article>)}
    {kind === "reports" && <>{updateReport.isError && <ApiNotice error={updateReport.error} />}{records("reports").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.targetType)} report</strong><p>Target: {String(entry.targetId)} · {String(entry.reason)}</p><p>{String(entry.description ?? "")}</p><div className="queue-actions"><button className="button button-outline button-small" disabled={updateReport.isPending} onClick={() => updateReport.mutate({ id: String(entry.id), body: { status: "dismissed", moderationAction: "none", reason: "Reviewed by a moderator; no action required." } })}>Dismiss report</button><button className="button button-danger button-small" disabled={updateReport.isPending} onClick={() => { const reason = window.prompt("Explain why this content is being hidden:"); if (reason?.trim()) updateReport.mutate({ id: String(entry.id), body: { status: "resolved", moderationAction: "hide", reason: reason.trim() } }); }}>Resolve & hide content</button></div></article>)}</>}
    {kind === "verification queue" && (["actions", "milestones", "evidence", "links", "legislators", "committees", "legalSources"] as const).map((group) => <section className="admin-queue" key={group}><h2>{label(group)}</h2>{records(group).map((entry) => {
      const type = group === "actions" ? "action" : group === "milestones" ? "milestone" : group === "evidence" ? "evidence" : group === "links" ? "link" : group === "legislators" ? "legislator" : group === "committees" ? "committee" : "legalSource";
      const title = String(entry.title ?? entry.actionTitle ?? "Untitled record");
      const source = String(entry.officialDocumentUrl ?? entry.officialProfileUrl ?? entry.officialUrl ?? entry.sourceUrl ?? entry.hansardUrl ?? entry.kenyaLawUrl ?? "");
      const description = entry.evidenceSummary
        ? `${String(entry.ideaTitle)} → ${String(entry.actionTitle)}: ${String(entry.evidenceSummary)}`
        : String(entry.ideaTitle ?? entry.citation ?? entry.referenceNumber ?? entry.position ?? entry.chamber ?? entry.description ?? "");
      return <article className="queue-item" key={String(entry.id)}><div><h3>{title}</h3><p>{description}</p>{source && <a href={source} target="_blank" rel="noreferrer">Review supporting source ↗</a>}</div>{canVerifyRecords && <button className="button button-red button-small" disabled={verify.isPending} onClick={() => verify.mutate({ type, id: String(entry.id), ideaId: String(entry.ideaId ?? "") })}>Verify record</button>}</article>;
    })}{records(group).length === 0 && <p>No records awaiting verification.</p>}</section>)}
    {kind === "legislators" && <><form className="settings-card" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      createRecord.mutate({
        fullName: String(data.get("fullName")),
        position: String(data.get("position")),
        chamber: String(data.get("chamber")),
        constituency: String(data.get("constituency")) || undefined,
        county: String(data.get("county")) || undefined,
        party: String(data.get("party")) || undefined,
        officialProfileUrl: String(data.get("officialProfileUrl")) || undefined,
        isPublished: data.get("isPublished") === "on",
      });
      event.currentTarget.reset();
    }}><h2>Add legislator record</h2><Field label="Full name"><input name="fullName" required minLength={3} /></Field><Field label="Position"><input name="position" required placeholder="Member of Parliament" /></Field><Field label="Chamber"><input name="chamber" required placeholder="National Assembly, Senate or County Assembly" /></Field><Field label="Constituency"><input name="constituency" /></Field><Field label="Ward (for MCA)"><input name="ward" /></Field><Field label="County"><input name="county" /></Field><Field label="Office location (if officially listed)"><input name="officeLocation" /></Field><Field label="Party"><input name="party" /></Field><Field label="Official profile URL"><input name="officialProfileUrl" type="url" /></Field><label className="toggle-row"><input name="isPublished" type="checkbox" /><span>Publish immediately</span></label><button className="button button-red" disabled={createRecord.isPending}>Add record</button>{formMessage && <p role="status">{formMessage}</p>}</form>{records("legislators").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.fullName)}</strong><p>{String(entry.position)} · {String(entry.ward)} · {String(entry.constituency)} · {String(entry.county)} · {String(entry.party)} · {String(entry.verification)}</p></article>)}</>}
    {kind === "committees" && records("committees").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.name)}</strong><p>{String(entry.chamber)} · {String(entry.verification)}</p></article>)}
    {kind === "committees" && <form className="settings-card" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      createRecord.mutate({ name: String(data.get("name")), chamber: String(data.get("chamber")), officialUrl: String(data.get("officialUrl")) || undefined });
      event.currentTarget.reset();
    }}><h2>Add a committee</h2><Field label="Committee name"><input name="name" required minLength={3} /></Field><Field label="Chamber"><input name="chamber" required minLength={2} /></Field><Field label="Official source URL"><input name="officialUrl" type="url" /></Field><button className="button button-red" disabled={createRecord.isPending}>Add committee</button>{formMessage && <p role="status">{formMessage}</p>}</form>}
    {kind === "legal-sources" && <>{records("sources").map((source) => <article className="settings-card" key={String(source.id)}><strong>{String(source.citation)}</strong><p>{String(source.title)} · {label(String(source.sourceType))} · {label(String(source.verification))}</p><a href={String(source.sourceUrl)} target="_blank" rel="noreferrer">Open official source ↗</a></article>)}{["super_admin", "platform_admin", "researcher"].includes(user.role) && <><form className="settings-card legal-source-form" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      importRecord.mutate({
        title: String(data.get("title")),
        citation: String(data.get("citation")),
        sourceUrl: String(data.get("sourceUrl")),
        sourceType: String(data.get("sourceType")),
        publicationDate: String(data.get("publicationDate")) || undefined,
      });
    }}><h2>Import an official HTML or text source</h2><p>Only HTTPS pages on Kenya Law, the Parliament of Kenya, or the Kenya Law Reform Commission domains are accepted. PDFs must be added using the text form below. Imported material remains pending until independently checked.</p><Field label="Document title"><input name="title" required minLength={4} maxLength={240} placeholder="Constitution of Kenya, 2010" /></Field><Field label="Citation"><input name="citation" required minLength={4} maxLength={240} placeholder="Constitution of Kenya, 2010" /></Field><Field label="Official source URL"><input name="sourceUrl" type="url" required placeholder="https://new.kenyalaw.org/..." /></Field><div className="form-columns"><Field label="Source type"><select name="sourceType" required><option value="constitution">Constitution</option><option value="statute">Statute</option><option value="parliamentary_record">Parliamentary record</option><option value="official_guidance">Official guidance</option></select></Field><Field label="Publication date (optional)"><input name="publicationDate" type="date" /></Field></div><button className="button button-outline" disabled={importRecord.isPending}>{importRecord.isPending ? "Fetching official page…" : "Import page"}</button></form>
    <form className="settings-card legal-source-form" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      createRecord.mutate({
        title: String(data.get("title")),
        citation: String(data.get("citation")),
        sourceUrl: String(data.get("sourceUrl")),
        sourceType: String(data.get("sourceType")),
        publicationDate: String(data.get("publicationDate")) || undefined,
        fullText: String(data.get("fullText")),
      });
    }}><h2>Add official text to the legal corpus</h2><p>Use text copied from the linked official source. New documents remain unavailable to the assistant until a verification officer checks the source, version and excerpt text.</p><Field label="Document title"><input name="title" required minLength={4} maxLength={240} placeholder="Constitution of Kenya, 2010" /></Field><Field label="Citation"><input name="citation" required minLength={4} maxLength={240} placeholder="Constitution of Kenya, 2010" /></Field><Field label="Official source URL"><input name="sourceUrl" type="url" required placeholder="https://new.kenyalaw.org/..." /></Field><div className="form-columns"><Field label="Source type"><select name="sourceType" required><option value="constitution">Constitution</option><option value="statute">Statute</option><option value="parliamentary_record">Parliamentary record</option><option value="official_guidance">Official guidance</option></select></Field><Field label="Publication date (optional)"><input name="publicationDate" type="date" /></Field></div><Field label="Text from the official document"><textarea name="fullText" minLength={100} maxLength={500000} rows={12} required /></Field><button className="button button-red" disabled={createRecord.isPending}>{createRecord.isPending ? "Indexing source text…" : "Add as pending verification"}</button>{formMessage && <p role="status">{formMessage}</p>}</form></>}{importRecord.isError && <ApiNotice error={importRecord.error} />}{createRecord.isError && <ApiNotice error={createRecord.error} />}</>}
    {kind === "contact" && <>{updateContact.isError && <ApiNotice error={updateContact.error} />}{records("messages").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.subject)}</strong><p>{String(entry.name)} · {String(entry.email)} · {String(entry.status)}</p><p>{String(entry.message)}</p><button className="button button-outline button-small" disabled={updateContact.isPending} onClick={() => updateContact.mutate({ id: String(entry.id), status: entry.status === "resolved" ? "in_review" : "resolved" })}>{entry.status === "resolved" ? "Reopen" : "Mark resolved"}</button></article>)}</>}
    {kind === "users" && <>
      {inviteUser.isError && <ApiNotice error={inviteUser.error} />}
      {inviteResult && <div className="notice notice-success"><strong>{inviteResult.message}</strong>{inviteResult.url && <p className="dev-verification">Development-only invitation link: <a href={inviteResult.url}>Set up staff account</a></p>}</div>}
      <form className="settings-card" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        inviteUser.mutate({
          fullName: String(data.get("fullName")),
          email: String(data.get("email")),
          role: String(data.get("role")),
        });
        event.currentTarget.reset();
      }}>
        <h2>Invite a staff account</h2>
        <p>They’ll receive a one-time link to create their password. Invitations expire after seven days.</p>
        <Field label="Full name"><input name="fullName" minLength={2} maxLength={160} required /></Field>
        <Field label="Email address"><input name="email" type="email" maxLength={320} required /></Field>
        <Field label="Staff role"><select name="role" defaultValue="platform_admin">
          {["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"].map((role) => <option value={role} key={role}>{label(role)}</option>)}
        </select></Field>
        <button className="button button-red" disabled={inviteUser.isPending}>{inviteUser.isPending ? "Sending invitation…" : "Send invitation"}</button>
      </form>
      {updateUser.isError && <ApiNotice error={updateUser.error} />}
      {records("users").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.fullName)}</strong><p>{String(entry.email)} · joined {formatDate(String(entry.createdAt))}</p><div className="queue-actions"><label>Role <select value={String(entry.role)} disabled={updateUser.isPending || entry.id === user.id} onChange={(event) => updateUser.mutate({ id: String(entry.id), body: { role: event.target.value } })}>{["citizen", "moderator", "researcher", "verification_officer", "platform_admin", "super_admin"].map((role) => <option value={role} key={role}>{label(role)}</option>)}</select></label><span>Account: {String(entry.status)}</span><button className="button button-outline button-small" disabled={updateUser.isPending || entry.id === user.id} onClick={() => updateUser.mutate({ id: String(entry.id), body: { status: entry.status === "active" ? "suspended" : "active" } })}>{entry.status === "active" ? "Suspend" : "Reactivate"}</button></div></article>)}
    </>}
    {kind === "announcements" && <form className="settings-card" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      createRecord.mutate({ title: String(data.get("title")), body: String(data.get("body")), publish: data.get("publish") === "on" });
      event.currentTarget.reset();
    }}><h2>Create a public announcement</h2><Field label="Title"><input name="title" required minLength={4} /></Field><Field label="Message"><textarea name="body" required minLength={10} /></Field><label className="toggle-row"><input name="publish" type="checkbox" /><span>Publish immediately</span></label><button className="button button-red" disabled={createRecord.isPending}>Save announcement</button>{formMessage && <p role="status">{formMessage}</p>}</form>}
  </div>;
}

function ContactLegalPage({ title }: { title: string }) {
  const privacy = title === "Privacy";
  return <div className="content-width page-shell"><PageHeader overline={privacy ? "PRIVACY" : "TERMS"} title={privacy ? "Your participation is yours." : "Use the platform respectfully."} description={privacy ? "The platform should collect only what it needs to operate and protect your account." : "Ideas to Parliament is a civic participation and public information service, not an official Parliament system."} /><section className="legal-copy"><h2>{privacy ? "Personal information" : "Public records and participation"}</h2><p>{privacy ? "Account email addresses and contact details are not displayed publicly. Public display names are optional. Political affiliation is not collected. You can export your account data or request account deletion from settings." : "Do not submit unlawful, abusive or private information. Public support is not a guarantee of official consideration or enactment. Parliamentary and legal source documents remain authoritative."}</p><h2>Transparency and verification</h2><p>Official legislative events are only presented as verified when a designated reviewer has checked supporting evidence. Community-reported content is labelled separately. Corrections can be sent through the contact form.</p><p>These prototype policy summaries are not a substitute for reviewed legal terms. A production launch requires a complete legal/privacy review under applicable Kenyan law.</p></section></div>;
}

function NotFoundPage() {
  return <div className="content-width page-shell not-found"><p className="overline">404 · NOT FOUND</p><h1>This page is not in the public record.</h1><p>It may have moved, or it may not be published yet.</p><Link className="button button-red" to="/">Return home</Link></div>;
}

function VerifyEmailHandler() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("verify");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!token) return;
    let active = true;
    api<{ message: string }>("/auth/verify-email", { method: "POST", body: jsonBody({ token }) })
      .then(() => { if (active) navigate("/signin?verified=1", { replace: true }); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Verification failed."); });
    return () => { active = false; };
  }, [navigate, token]);
  if (!token) return null;
  return <div className="verify-overlay"><div>{error ? <><h2>Email verification failed</h2><p>{error}</p><Link to="/signin">Go to sign in</Link></> : <><span className="loading-dot" /><p>Verifying your email address…</p></>}</div></div>;
}

export default function App() {
  const session = useSession();
  const user = session.data?.user ?? null;
  const [searchParams] = useSearchParams();
  const verificationToken = searchParams.get("verify");
  if (session.isLoading) return <div className="app-loading"><Loading text="Loading Ideas to Parliament…" /></div>;
  return <>
    <Layout user={user}>
      {session.isError && <div className="session-warning content-width"><ApiNotice error={session.error} /></div>}
      <Routes>
        <Route path="/" element={user && user.role !== "citizen" ? <Navigate to="/admin" replace /> : <HomePage />} />
        <Route path="/ideas" element={<IdeasPage />} />
        <Route path="/ideas/new" element={<SubmissionPage user={user} />} />
        <Route path="/ideas/:slug" element={<IdeaDetailPage user={user} />} />
        <Route path="/tracker" element={<TrackerPage />} />
        <Route path="/legislators" element={<LegislatorsPage />} />
        <Route path="/legislators/:id" element={<LegislatorProfilePage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/law-assistant" element={<LawAssistantPage user={user} />} />
        <Route path="/understand-the-process" element={<ProcessPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/staff-invitation" element={<StaffInvitationPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<DashboardPage user={user} />} />
        <Route path="/account/settings" element={<AccountSettingsPage user={user} />} />
        <Route path="/admin" element={<AdminPage user={user} />} />
        <Route path="/admin/audit-log" element={<AdminSubpage user={user} kind="audit-log" />} />
        <Route path="/admin/verification" element={<AdminSubpage user={user} kind="verification queue" />} />
        <Route path="/admin/reports" element={<AdminSubpage user={user} kind="reports" />} />
        <Route path="/admin/legislators" element={<AdminSubpage user={user} kind="legislators" />} />
        <Route path="/admin/committees" element={<AdminSubpage user={user} kind="committees" />} />
        <Route path="/admin/legal-sources" element={<AdminSubpage user={user} kind="legal-sources" />} />
        <Route path="/admin/contact" element={<AdminSubpage user={user} kind="contact" />} />
        <Route path="/admin/announcements" element={<AdminSubpage user={user} kind="announcements" />} />
        <Route path="/admin/users" element={<AdminSubpage user={user} kind="users" />} />
        <Route path="/privacy" element={<ContactLegalPage title="Privacy" />} />
        <Route path="/terms" element={<ContactLegalPage title="Terms" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
    {verificationToken && <VerifyEmailHandler />}
  </>;
}
