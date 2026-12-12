import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, jsonBody, setCsrfToken } from "./api";
import { getIntlLocale, persistLocale, readLocale, setActiveLocale, t } from "./localization";
import type { Locale } from "./localization";
import type {
  Comment,
  Idea,
  IdeaDetails,
  LegislativeMilestone,
  Legislator,
  Consultation,
  ReportSummary,
  User,
} from "./types";

const brandLogo = new URL("../logo.png", import.meta.url).href;

interface TurnstileWidgetOptions {
  sitekey: string;
  theme: "auto";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileWidgetOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

interface AuthConfig {
  googleEnabled: boolean;
  captchaRequired: boolean;
  captchaSiteKey: string | null;
}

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
  return t(value.split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" "));
}

function formatDate(value: string | null | undefined) {
  if (!value) return t("Date not recorded");
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? t("Date not recorded") : new Intl.DateTimeFormat(getIntlLocale(), { dateStyle: "medium" }).format(date);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return t("Not set");
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? t("Not set") : new Intl.DateTimeFormat(getIntlLocale(), { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function ApiNotice({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : t("The service could not be reached.");
  const configurationIssue = error instanceof ApiError && error.status === 503;
  return (
    <div className="notice notice-error" role="alert">
      <strong>{configurationIssue ? t("Platform data is not connected yet") : t("We could not load this information")}</strong>
      <span>{message}</span>
      {configurationIssue && <small>{t("Configure a PostgreSQL connection using the setup steps in README.md, then run the database migrations.")}</small>}
    </div>
  );
}

function Loading({ text = "Loading…" }: { text?: string }) {
  return <div className="loading-line" role="status"><span className="loading-dot" />{t(text)}</div>;
}

function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty-state"><span className="empty-mark" aria-hidden="true">{t("—")}</span><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

function StatusBadge({ status, verified }: { status: string; verified?: boolean }) {
  return <span className={`status-badge ${verified ? "verified" : ""}`}><i aria-hidden="true" />{verified ? t("Verified · ") : ""}{t(ideaStatuses[status] ?? label(status))}</span>;
}

function CategoryBadge({ category }: { category: string }) {
  return <span className="category-badge">{t(categoryLabels[category] ?? label(category))}</span>;
}

function Brand() {
  return (
    <Link className="brand" to="/" aria-label={t("Ideas to Parliament home")}>
      <img className="brand-logo" src={brandLogo} alt={t("")} />
      <span className="brand-text"><strong>{t("Ideas to Parliament")}</strong><small>{t("Your idea. Our future.")}</small></span>
    </Link>
  );
}

type AdminNavIconName = "dashboard" | "review" | "verify" | "legal" | "leaders" | "committees" | "messages" | "announcements" | "audit" | "staff" | "calendar";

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
  calendar: "M8 3v4m8-4v4M4 9h16M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1zm3 8h3m-3 4h3m3-4h2",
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

type PrimaryDropdownId = "participate" | "parliament" | "resources";

function PrimaryNavDropdown({ id, label: groupLabel, active, open, onToggle, onHoverStart, onHoverEnd, onNavigate, items }: {
  id: PrimaryDropdownId;
  label: string;
  active: boolean;
  open: boolean;
  onToggle: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onNavigate: () => void;
  items: Array<{ to: string; label: string }>;
}) {
  const menuId = `primary-nav-${id}`;
  const pointerOver = useRef(false);
  return <div
    className={`nav-dropdown${open ? " open" : ""}`}
    onPointerEnter={(event) => {
      if (event.pointerType === "touch") return;
      pointerOver.current = true;
      onHoverStart();
    }}
    onPointerLeave={(event) => {
      if (event.pointerType === "touch") return;
      pointerOver.current = false;
      if (!event.currentTarget.contains(document.activeElement)) onHoverEnd();
    }}
    onBlur={(event) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) onHoverEnd();
    }}
  >
    <button className={`nav-dropdown-trigger${active ? " active" : ""}`} type="button" aria-expanded={open} aria-controls={menuId} onClick={() => { if (!pointerOver.current) onToggle(); }}>
      <span>{groupLabel}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
    </button>
    {open && <div className="nav-dropdown-menu" id={menuId}>
      {items.map((item) => <NavLink key={item.to} to={item.to} onClick={onNavigate}>{t(item.label)}</NavLink>)}
    </div>}
  </div>;
}

function AdminSidebar({ user, menuOpen, closeMenu }: { user: User; menuOpen: boolean; closeMenu: () => void }) {
  const isAdministrator = ["super_admin", "platform_admin"].includes(user.role);
  const canModerateIdeas = ["super_admin", "platform_admin", "moderator"].includes(user.role);
  const canManageSources = ["super_admin", "platform_admin", "researcher"].includes(user.role);
  const canVerifyRecords = ["super_admin", "platform_admin", "verification_officer"].includes(user.role);
  const canManageConsultations = ["super_admin", "platform_admin", "researcher", "verification_officer"].includes(user.role);

  return <>
    {menuOpen && <button className="admin-sidebar-scrim" type="button" aria-label={t("Close administration menu")} onClick={closeMenu} />}
    <aside className={`admin-sidebar${menuOpen ? " open" : ""}`} aria-label={t("Administration sidebar")}>
      <div className="admin-sidebar-brand"><div className="admin-sidebar-brand-row"><Brand /><button className="admin-sidebar-close" type="button" aria-label={t("Close administration menu")} onClick={closeMenu}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></div><span>{t("STAFF WORKSPACE")}</span></div>
      <nav className="admin-sidebar-nav" aria-label={t("Administration")}>
        <section className="admin-nav-section"><h2>{t("OVERVIEW")}</h2><AdminNavLink to="/admin" label={t("Dashboard")} icon="dashboard" closeMenu={closeMenu} end /></section>
        {(canModerateIdeas || canVerifyRecords || canManageSources) && <section className="admin-nav-section"><h2>{t("CITIZEN PARTICIPATION")}</h2>
          {canModerateIdeas && <AdminNavLink to="/admin/reports" label={t("Content reports")} icon="review" closeMenu={closeMenu} />}
          {canVerifyRecords && <AdminNavLink to="/admin/verification" label={t("Evidence verification")} icon="verify" closeMenu={closeMenu} />}
          {canManageSources && <AdminNavLink to="/admin/legal-sources" label={t("Legal sources")} icon="legal" closeMenu={closeMenu} />}
          {canManageConsultations && <AdminNavLink to="/admin/consultations" label={t("Consultations")} icon="calendar" closeMenu={closeMenu} />}
        </section>}
        {isAdministrator && <section className="admin-nav-section"><h2>{t("PARLIAMENT")}</h2>
          <AdminNavLink to="/admin/legislators" label={t("Legislators")} icon="leaders" closeMenu={closeMenu} />
          <AdminNavLink to="/admin/committees" label={t("Committees")} icon="committees" closeMenu={closeMenu} />
        </section>}
        {isAdministrator && <section className="admin-nav-section"><h2>{t("PLATFORM")}</h2>
          <AdminNavLink to="/admin/contact" label={t("Contact messages")} icon="messages" closeMenu={closeMenu} />
          <AdminNavLink to="/admin/announcements" label={t("Announcements")} icon="announcements" closeMenu={closeMenu} />
          <AdminNavLink to="/admin/audit-log" label={t("Audit log")} icon="audit" closeMenu={closeMenu} />
          {user.role === "super_admin" && <AdminNavLink to="/admin/users" label={t("Staff and accounts")} icon="staff" closeMenu={closeMenu} />}
        </section>}
      </nav>
      <Link className="admin-sidebar-public" to="/ideas" onClick={closeMenu}><span aria-hidden="true">{t("↗")}</span> {t("View public site")}</Link>
    </aside>
  </>;
}

function ThemeToggle({ theme, onToggle }: { theme: "light" | "dark"; onToggle: () => void }) {
  const label = t(`Switch to ${theme === "light" ? "dark" : "light"} mode`);
  return <button
    className="button button-outline button-small theme-toggle"
    type="button"
    aria-label={label}
    aria-pressed={theme === "dark"}
    title={label}
    onClick={onToggle}
  >
    {theme === "light"
      ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.1A8.5 8.5 0 0 1 8.9 3.5 8.5 8.5 0 1 0 20.5 15.1Z" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
      : <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>}
  </button>;
}

function LanguageSelector({ locale, onChange }: { locale: Locale; onChange: (locale: Locale) => void }) {
  return <label className="language-control">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
    </svg>
    <select aria-label={t("Select language")} value={locale} onChange={(event) => onChange(event.target.value === "sw" ? "sw" : "en")}>
      <option value="en" aria-label={t("English")} title={t("English")}>EN</option>
      <option value="sw" aria-label={t("Kiswahili")} title={t("Kiswahili")}>SW</option>
    </select>
  </label>;
}

function updateMetaContent(attribute: "name" | "property", key: string, value: string) {
  const selector = `meta[${attribute}="${key}"]`;
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.append(element);
  }
  element.content = value;
}

function RouteMetadata({ locale }: { locale: Locale }) {
  const { pathname } = useLocation();
  useEffect(() => {
    const routes: Array<{ matches: (path: string) => boolean; title: string; description: string }> = [
      { matches: (path) => path === "/", title: "Ideas to Parliament | Your idea, our future", description: "Share civic ideas, build public support and follow verified steps through Kenya's legislative process." },
      { matches: (path) => path === "/ideas", title: "Explore ideas | Ideas to Parliament", description: "Search and follow publicly reviewed ideas from communities across Kenya." },
      { matches: (path) => path === "/consultations" || path.startsWith("/consultations/"), title: "Public consultations | Ideas to Parliament", description: "Find public consultations and hearings listed from verified official notices." },
      { matches: (path) => path === "/tracker", title: "Parliamentary tracker | Ideas to Parliament", description: "Follow the status and verified public record of an idea submission." },
      { matches: (path) => path.startsWith("/legislators"), title: "Find your leaders | Ideas to Parliament", description: "Search verified public profiles and official links for elected representatives." },
      { matches: (path) => path === "/reports", title: "Public impact reports | Ideas to Parliament", description: "Review published proposals, community participation and verified legislative activity." },
      { matches: (path) => path === "/law-assistant", title: "Kenyan law assistant | Ideas to Parliament", description: "Explore general information about Kenyan law using verified source excerpts." },
      { matches: (path) => path === "/understand-the-process", title: "How the process works | Ideas to Parliament", description: "Learn how citizen ideas, public support and formal parliamentary action differ." },
      { matches: (path) => path === "/about", title: "About | Ideas to Parliament", description: "Learn how Ideas to Parliament helps people share civic ideas and follow verified legislative records in Kenya." },
      { matches: (path) => path === "/ideas/new", title: "Submit an idea | Ideas to Parliament", description: "Draft or submit a civic proposal for review by the Ideas to Parliament moderation team." },
      { matches: (path) => path.startsWith("/ideas/"), title: "Public idea | Ideas to Parliament", description: "Read a public proposal and follow its verified progress and community discussion." },
    ];
    const page = routes.find((route) => route.matches(pathname));
    const isPrivate = pathname.startsWith("/admin") || pathname.startsWith("/account") || ["/signin", "/register", "/forgot-password", "/reset-password", "/staff-invitation", "/dashboard", "/ideas/new"].includes(pathname);
    const title = page?.title ?? "Ideas to Parliament | Your idea, our future";
    const description = page?.description ?? "Ideas to Parliament supports informed citizen participation and legislative transparency in Kenya.";
    document.title = t(title);
    updateMetaContent("name", "description", t(description));
    updateMetaContent("property", "og:title", t(title));
    updateMetaContent("property", "og:description", t(description));
    updateMetaContent("property", "og:type", "website");
    updateMetaContent("name", "robots", isPrivate ? "noindex,nofollow" : "index,follow");
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!isPrivate) {
      updateMetaContent("property", "og:url", new URL(pathname, window.location.origin).toString());
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.rel = "canonical";
        document.head.append(canonical);
      }
      canonical.href = new URL(pathname, window.location.origin).toString();
    } else {
      canonical?.remove();
      document.head.querySelector('meta[property="og:url"]')?.remove();
    }
  }, [pathname, locale]);
  return null;
}

function Layout({ user, children, locale, onLocaleChange }: {
  user: User | null;
  children: ReactNode;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<PrimaryDropdownId | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    window.localStorage.getItem("ideas-to-parliament-theme") === "dark" ? "dark" : "light",
  );
  const navRef = useRef<HTMLElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const isStaffUser = Boolean(user && user.role !== "citizen");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("ideas-to-parliament-theme", theme);
  }, [theme]);
  useEffect(() => {
    setOpenDropdown(null);
    setMenuOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!openDropdown) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !navRef.current?.contains(event.target)) setOpenDropdown(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      navRef.current?.querySelector<HTMLButtonElement>(".nav-dropdown-trigger[aria-expanded='true']")?.focus();
      setOpenDropdown(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openDropdown]);
  const logout = useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.setQueryData(["session"], { user: null });
      setCsrfToken(null);
      navigate("/");
    },
  });
  const closeMenu = () => {
    setMenuOpen(false);
    setOpenDropdown(null);
  };
  const toggleDropdown = (id: PrimaryDropdownId) => setOpenDropdown((current) => current === id ? null : id);
  const closeDropdown = (id: PrimaryDropdownId) => setOpenDropdown((current) => current === id ? null : current);
  if (isStaffUser && user) {
    return <div className="admin-console">
      <RouteMetadata locale={locale} />
      <a className="skip-link" href="#main-content">{t("Skip to main content")}</a>
      <AdminSidebar user={user} menuOpen={menuOpen} closeMenu={closeMenu} />
      <div className="admin-main-column">
        <header className="admin-topbar">
          <button className="admin-mobile-toggle" type="button" aria-expanded={menuOpen} aria-label={t(menuOpen ? "Close administration menu" : "Open administration menu")} onClick={() => setMenuOpen((open) => !open)}>
            <span /><span /><span />
          </button>
          <div className="admin-topbar-title"><strong>{t("Ideas to Parliament")}</strong><span>{t("ADMIN CONSOLE · ")}{label(user.role).toUpperCase()}</span></div>
          <div className="admin-topbar-actions">
            <LanguageSelector locale={locale} onChange={onLocaleChange} />
            <ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === "light" ? "dark" : "light")} />
            <Link className="admin-public-link" to="/ideas">{t("Public site")}</Link>
            <div className="admin-topbar-user"><strong>{user.publicName || user.fullName.split(" ")[0]}</strong><span>{label(user.role)}</span></div>
            <button className="button button-outline button-small admin-signout" type="button" disabled={logout.isPending} onClick={() => logout.mutate()}>
              {t(logout.isPending ? "Signing out…" : "Sign out")}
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
      <RouteMetadata locale={locale} />
      <a className="skip-link" href="#main-content">{t("Skip to main content")}</a>
      <div className="utility-bar"><span className="utility-dot" />{t("Independent civic participation · Non-partisan · Evidence-led")}</div>
      <header className="site-header">
        <Brand />
        <button className="mobile-toggle" type="button" aria-expanded={menuOpen} aria-label={t(menuOpen ? "Close menu" : "Open menu")} onClick={() => setMenuOpen((open) => !open)}>
          <span /><span /><span />
        </button>
        <nav ref={navRef} className={`primary-nav ${menuOpen ? "open" : ""}`} aria-label={t("Main navigation")}>
          <NavLink to="/" end onClick={closeMenu}>{t("Home")}</NavLink>
          <PrimaryNavDropdown id="participate" label={t("Participate")} active={location.pathname.startsWith("/ideas") || location.pathname.startsWith("/consultations")} open={openDropdown === "participate"} onToggle={() => toggleDropdown("participate")} onHoverStart={() => setOpenDropdown("participate")} onHoverEnd={() => closeDropdown("participate")} onNavigate={closeMenu} items={[
            { to: "/ideas", label: "Explore ideas" },
            { to: "/consultations", label: "Consultations" },
          ]} />
          <PrimaryNavDropdown id="parliament" label={t("Parliament")} active={location.pathname.startsWith("/tracker") || location.pathname.startsWith("/legislators")} open={openDropdown === "parliament"} onToggle={() => toggleDropdown("parliament")} onHoverStart={() => setOpenDropdown("parliament")} onHoverEnd={() => closeDropdown("parliament")} onNavigate={closeMenu} items={[
            { to: "/tracker", label: "Parliamentary tracker" },
            { to: "/legislators", label: "Find your leaders" },
          ]} />
          <PrimaryNavDropdown id="resources" label={t("Resources")} active={["/reports", "/law-assistant", "/understand-the-process", "/about"].some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`))} open={openDropdown === "resources"} onToggle={() => toggleDropdown("resources")} onHoverStart={() => setOpenDropdown("resources")} onHoverEnd={() => closeDropdown("resources")} onNavigate={closeMenu} items={[
            { to: "/reports", label: "Public impact reports" },
            { to: "/law-assistant", label: "Law assistant" },
            { to: "/understand-the-process", label: "How it works" },
            { to: "/about", label: "About" },
          ]} />
        </nav>
        <div className="header-actions">
          <LanguageSelector locale={locale} onChange={onLocaleChange} />
          <ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === "light" ? "dark" : "light")} />
          {user ? (
            <>
              <Link
                className="account-link"
                to={user.role === "citizen" ? "/dashboard" : "/admin"}
                aria-label={t(user.role === "citizen" ? "My citizen dashboard" : "Admin dashboard")}
              >
                {user.publicName || user.fullName.split(" ")[0]}
              </Link>
              <button className="button button-outline button-small" type="button" disabled={logout.isPending} onClick={() => logout.mutate()}>
                {t(logout.isPending ? "Signing out…" : "Sign out")}
              </button>
            </>
          ) : <Link className="signin-link" to="/signin">{t("Sign in")}</Link>}
          <Link className="button button-red button-small submit-link" to="/ideas/new">{t("Submit an idea ")}<span aria-hidden="true">{t("→")}</span></Link>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="site-footer">
        <div className="footer-top"><Brand /><p>{t("Making the journey from citizen proposal to public record easier to follow.")}</p><div className="footer-links"><Link to="/understand-the-process">{t("Understand Parliament")}</Link><Link to="/contact">{t("Contact")}</Link><Link to="/about">{t("About the platform")}</Link></div></div>
        <div className="footer-bottom"><span>{t("Ideas to Parliament · Kenya")}</span><span>{t("Public records are shown with their sources and verification status.")}</span><span><Link to="/privacy">{t("Privacy")}</Link> {t("· ")}<Link to="/terms">{t("Terms")}</Link></span></div>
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
      <div className="idea-card-meta"><span>{idea.county} {t("County")}</span><span>{idea.trackingCode}</span><span>{Number(idea.supportCount ?? 0).toLocaleString(getIntlLocale())} {t("supporters")}</span></div>
      <div className="idea-card-bottom"><span>{t("Published ")}{formatDate(idea.publishedAt)}</span><Link className="inline-link" to={`/ideas/${idea.slug}`}>{t("View idea ")}<span aria-hidden="true">{t("→")}</span></Link></div>
    </article>
  );
}

function useSession() {
  return useQuery({
    queryKey: ["session"],
    queryFn: () => api<{ user: User | null }>("/auth/me"),
  });
}

function useAuthConfig() {
  return useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api<AuthConfig>("/auth/config"),
  });
}

function useCaptcha() {
  const config = useAuthConfig();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const required = config.data?.captchaRequired ?? true;
  const siteKey = config.data?.captchaSiteKey ?? "";
  const field = <TurnstileField siteKey={siteKey} required={required} token={token} error={error} onTokenChange={setToken} onError={setError} />;
  return { token, setToken, error, setError, required, siteKey, field };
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
            <p className="overline"><span />{t("CITIZEN VOICE, PUBLIC RECORD")}</p>
            <h1>{t("Your ideas deserve a place in ")}<em>{t("Parliament.")}</em></h1>
            <p className="hero-lead">{t("Turn a community concern into a structured proposal. Invite public discussion, then follow any documented response through source-linked records.")}</p>
            <div className="hero-buttons"><Link className="button button-red" to="/ideas/new">{t("Submit your idea ")}<span aria-hidden="true">{t("→")}</span></Link><Link className="button button-light-outline" to="/ideas">{t("Explore ideas ")}<span aria-hidden="true">{t("↗")}</span></Link></div>
            <div className="hero-platform-points" aria-label={t("Platform features")}><span>{t("Private drafts")}</span><span>{t("Reviewed publication")}</span><span>{t("Source-linked records")}</span></div>
            <div className="hero-note"><span className="note-icon">{t("i")}</span>{t("Independent civic platform, not an official petition channel. Public support shows interest; it does not mean Parliament has acted.")}</div>
          </div>
          <div className="hero-illustration" aria-label={t("Illustration of public ideas moving through a parliamentary process")}>
            <div className="parliament-drawing">
              <span className="drawing-label">{t("THE CITIZEN VOICE →")}</span>
              <div className="assembly"><div className="assembly-roof" /><div className="assembly-floor"><i /><i /><i /><i /><i /><i /><i /></div><div className="assembly-base" /></div>
              <div className="path-line"><span /><span /><span /></div>
              <div className="idea-slip"><b>{t("IDEA")}</b><i /><i /><i /></div>
              <div className="drawing-caption">{t("From community priorities")}<br />{t("to a traceable public record.")}</div>
              <div className="drawing-stamp">{t("OPEN")}<br />{t("RECORD")}</div>
            </div>
          </div>
        </div>
        <div className="hero-edge"><span>{t("NAIROBI · KENYA")}</span><span>{t("PARTICIPATE · TRACK · VERIFY")}</span></div>
      </section>

      <section className="stats-section content-width" aria-labelledby="stats-heading">
        <div className="section-intro"><p className="overline">{t("PLATFORM ACTIVITY")}</p><h2 id="stats-heading">{t("Platform activity")}</h2></div>
        {summary.isLoading && <Loading text={t("Loading published statistics…")} />}
        {summary.isError && <ApiNotice error={summary.error} />}
        {summary.data && <div className="stat-grid">
          <div className="stat-box"><strong>{summary.data.ideas.toLocaleString(getIntlLocale())}</strong><span>{t("Published ideas")}</span></div>
          <div className="stat-box"><strong>{summary.data.supporters.toLocaleString(getIntlLocale())}</strong><span>{t("Unique supporter records")}</span></div>
          <div className="stat-box"><strong>{summary.data.verifiedLegislativeConnections.toLocaleString(getIntlLocale())}</strong><span>{t("Verified legislative links")}</span></div>
          <div className="stat-box"><strong>{summary.data.enactedIdeas.toLocaleString(getIntlLocale())}</strong><span>{t("Ideas linked to enacted laws")}</span></div>
        </div>}
      </section>

      <section className="content-width section-block home-features" aria-labelledby="home-features-heading">
        <div className="section-heading"><div><p className="overline">{t("HOW THE PLATFORM WORKS")}</p><h2 id="home-features-heading">{t("One place for the idea and its public record.")}</h2><p>{t("Each stage is kept distinct, so community participation is not confused with formal parliamentary action.")}</p></div></div>
        <div className="home-feature-grid">
          <article className="home-feature-card"><span className="home-feature-step">{t("01 · PREPARE")}</span><h3>{t("Make your case")}</h3><p>{t("Explain the problem, who is affected, the change you propose and why it matters. Save an unfinished draft privately and return to it later.")}</p><Link className="inline-link" to="/ideas/new">{t("Start a proposal →")}</Link></article>
          <article className="home-feature-card"><span className="home-feature-step">{t("02 · PARTICIPATE")}</span><h3>{t("Share and discuss")}</h3><p>{t("Ideas are reviewed before publication. People can support published proposals and contribute to moderated discussion; support totals are not votes.")}</p><Link className="inline-link" to="/ideas">{t("Explore public ideas →")}</Link></article>
          <article className="home-feature-card"><span className="home-feature-step">{t("03 · FOLLOW")}</span><h3>{t("Check the evidence")}</h3><p>{t("Tracking references help follow proposals. Community reports are distinguished from verified milestones, with official sources linked where available.")}</p><Link className="inline-link" to="/tracker">{t("Open the tracker →")}</Link></article>
          <article className="home-feature-card"><span className="home-feature-step">{t("04 · TAKE PART")}</span><h3>{t("Find consultations")}</h3><p>{t("Browse upcoming consultations and hearings listed from verified official notices. Always confirm current deadlines and requirements with the linked institution.")}</p><Link className="inline-link" to="/consultations">{t("View consultations →")}</Link></article>
        </div>
        <p className="home-boundary-note"><strong>{t("Important distinction:")}</strong> {t("Ideas to Parliament helps organise civic participation; it does not file formal petitions or guarantee that Parliament will consider a proposal. ")}<Link to="/understand-the-process">{t("Understand the official process")}</Link>{t(".")}</p>
      </section>

      {announcements.data?.announcements.length ? <section className="content-width section-block" aria-labelledby="announcements-heading">
        <div className="section-heading"><div><p className="overline">{t("PLATFORM UPDATES")}</p><h2 id="announcements-heading">{t("Latest announcements")}</h2></div></div>
        <div className="announcement-list">{announcements.data.announcements.map((announcement) => <article className="settings-card" key={announcement.id}><p className="overline">{formatDate(announcement.publishedAt)}</p><h3>{announcement.title}</h3><p>{announcement.body}</p></article>)}</div>
      </section> : announcements.isError && <section className="content-width section-block"><ApiNotice error={announcements.error} /></section>}

      <section className="content-width section-block">
        <div className="section-heading"><div><p className="overline">{t("THE PUBLIC IDEA BOARD")}</p><h2>{t("Ideas in the conversation")}</h2><p>{t("Explore publicly reviewed proposals. Each idea has a tracking number and a clear status.")}</p></div><Link className="inline-link" to="/ideas">{t("Browse all ideas ")}<span aria-hidden="true">{t("→")}</span></Link></div>
        {recent.isLoading && <Loading text={t("Loading published ideas…")} />}
        {recent.isError && <ApiNotice error={recent.error} />}
        {recent.data?.ideas.length ? <div className="idea-grid">{recent.data.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} />)}</div>
          : recent.data && <EmptyState title={t("No published ideas yet")}>{t("Once proposals are reviewed and published, they will appear here.")}</EmptyState>}
      </section>

      <section className="process-band">
        <div className="content-width process-band-inner">
          <div><p className="overline">{t("A CLEARER WAY TO PARTICIPATE")}</p><h2>{t("Follow the idea.")}<br /><em>{t("Check the evidence.")}</em></h2><p>{t("Every proposal gets a unique reference. Official milestones link to source material, while community updates are clearly labelled.")}</p><Link className="button button-white" to="/understand-the-process">{t("Understand the process ")}<span aria-hidden="true">{t("→")}</span></Link></div>
          <div className="process-mini" aria-label={t("Idea pathway")}><div><span>{t("01")}</span><strong>{t("Citizen idea")}</strong></div><i /><div><span>{t("02")}</span><strong>{t("Public discussion")}</strong></div><i /><div><span>{t("03")}</span><strong>{t("Verified action")}</strong></div><i /><div><span>{t("04")}</span><strong>{t("Public outcome")}</strong></div></div>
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
    <PageHeader overline={t("EXPLORE IDEAS")} title={t("What communities are raising.")} description={t("Search reviewed proposals and follow their public status. Directory figures and records are populated only from the platform database.")} action={<Link className="button button-red" to="/ideas/new">{t("Submit an idea ")}<span aria-hidden="true">{t("→")}</span></Link>} />
    <div className="filters-panel">
      <label className="search-field"><span aria-hidden="true">{t("⌕")}</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search title, issue or tracking number")} /></label>
      <select aria-label={t("Filter by category")} value={category} onChange={(event) => setCategory(event.target.value)}><option value="">{t("All categories")}</option>{Object.entries(categoryLabels).map(([value, name]) => <option value={value} key={value}>{t(name)}</option>)}</select>
      <input className="county-filter" value={county} onChange={(event) => setCounty(event.target.value)} placeholder={t("County")} aria-label={t("Filter by county")} />
      <select aria-label={t("Sort ideas")} value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">{t("Recently published")}</option><option value="support">{t("Most supported")}</option><option value="updated">{t("Recently updated")}</option></select>
    </div>
    {ideasQuery.isLoading && <Loading text={t("Searching public ideas…")} />}
    {ideasQuery.isError && <ApiNotice error={ideasQuery.error} />}
    {ideasQuery.data?.ideas.length ? <div className="idea-grid">{ideasQuery.data.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} />)}</div>
      : ideasQuery.data && <EmptyState title={t("No ideas match these filters")}>{t("Try another search, or submit the first proposal in this area.")}</EmptyState>}
  </div>;
}

function ConsultationsPage({ user }: { user: User | null }) {
  const { id } = useParams();
  const [county, setCounty] = useState("");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const listQuery = useQuery({
    queryKey: ["consultations", county.trim()],
    queryFn: () => api<{ consultations: Consultation[] }>(`/consultations${county.trim() ? `?county=${encodeURIComponent(county.trim())}` : ""}`),
    enabled: !id,
  });
  const detailQuery = useQuery({
    queryKey: ["consultation", id, user?.id ?? null],
    queryFn: () => api<{ consultation: Consultation; subscribed: boolean }>(`/consultations/${id}`),
    enabled: Boolean(id),
  });
  const subscription = useMutation({
    mutationFn: (subscribed: boolean) => api(`/consultations/${id}/subscribe`, {
      method: subscribed ? "DELETE" : "POST",
      ...(subscribed ? {} : { body: jsonBody({}) }),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["consultation", id] }),
  });

  if (id) {
    const event = detailQuery.data?.consultation;
    return <div className="content-width page-shell">
      <PageHeader overline={t("PUBLIC PARTICIPATION")} title={event?.title ?? "Consultation details"} description={event?.summary ?? "Read the verified source before participating in this public consultation."} />
      {detailQuery.isLoading && <Loading text={t("Loading consultation details…")} />}
      {detailQuery.isError && <ApiNotice error={detailQuery.error} />}
      {event && <>
        <article className="settings-card consultation-detail">
          <div className="consultation-meta"><span>{event.county ? `${event.county} ${t("County")}` : t("National consultation")}</span><span>{t("Organised by ")}{event.organizer}</span></div>
          {event.status === "cancelled" && <div className="notice notice-error"><strong>{t("This consultation was cancelled.")}</strong>{t("Confirm any changes with the official notice.")}</div>}
          {event.status === "completed" && <div className="notice notice-info"><strong>{t("This consultation is marked completed.")}</strong></div>}
          <h2>{t("Dates and participation")}</h2>
          <dl className="consultation-facts">
            <div><dt>{t("Starts")}</dt><dd>{formatDateTime(event.startsAt)}</dd></div>
            <div><dt>{t("Response deadline")}</dt><dd>{formatDateTime(event.deadlineAt)}</dd></div>
            <div><dt>{t("Location")}</dt><dd>{event.location || t("See official notice")}</dd></div>
          </dl>
          {event.description && <p className="consultation-description">{event.description}</p>}
          {event.onlineUrl && <p><a className="button button-outline" href={event.onlineUrl} target="_blank" rel="noreferrer">{t("Join or submit online ↗")}</a></p>}
          <p><a className="inline-link" href={event.sourceUrl} target="_blank" rel="noreferrer">{t("Open verified official notice ↗")}</a></p>
          {event.status === "published" && (user?.emailVerifiedAt
            ? <button className={`button ${detailQuery.data?.subscribed ? "button-outline" : "button-red"}`} disabled={subscription.isPending} onClick={() => subscription.mutate(Boolean(detailQuery.data?.subscribed))}>
              {subscription.isPending ? t("Saving…") : detailQuery.data?.subscribed ? t("Stop following updates") : t("Follow consultation updates")}
            </button>
            : user
              ? <div className="notice notice-info">{t("Verify your email address before following consultation updates.")}</div>
              : <button className="button button-red" onClick={() => navigate(`/signin?next=${encodeURIComponent(`/consultations/${id}`)}`)}>{t("Sign in to follow updates")}</button>)}
          {event.status !== "published" && detailQuery.data?.subscribed && user?.emailVerifiedAt && <button className="button button-outline" disabled={subscription.isPending} onClick={() => subscription.mutate(true)}>{t("Stop following updates")}</button>}
          {subscription.isError && <ApiNotice error={subscription.error} />}
        </article>
        <p className="consultation-verification"><span className="status-badge verified"><i aria-hidden="true" />{t("Verified official source")}</span> {t("Reviewed ")}{formatDate(event.verifiedAt)}{t(". Confirm current details with the official notice before travelling or submitting a response.")}</p>
      </>}
      <Link className="inline-link" to="/consultations">{t("← All consultations")}</Link>
    </div>;
  }

  return <div className="content-width page-shell">
    <PageHeader overline={t("PUBLIC PARTICIPATION")} title={t("Consultations and public hearings")} description={t("Find upcoming consultations from official notices. Events are published only after a staff member verifies their source.")} />
    <label className="consultation-filter"><span>{t("Filter by county")}</span><input value={county} onChange={(event) => setCounty(event.target.value)} placeholder={t("All counties")} aria-label={t("Filter consultations by county")} /></label>
    {listQuery.isLoading && <Loading text={t("Loading verified consultations…")} />}
    {listQuery.isError && <ApiNotice error={listQuery.error} />}
    {listQuery.data?.consultations.length ? <div className="consultation-list">
      {listQuery.data.consultations.map((consultation) => <article className="consultation-card" key={consultation.id}>
        <div className="consultation-meta"><span>{consultation.county ? `${consultation.county} ${t("County")}` : t("National consultation")}</span><span>{formatDateTime(consultation.startsAt)}</span></div>
        <h2><Link to={`/consultations/${consultation.id}`}>{consultation.title}</Link></h2>
        <p>{consultation.summary}</p>
        <div className="consultation-card-bottom"><span>{t("Organised by ")}{consultation.organizer}{consultation.deadlineAt ? ` · ${t("Responses by ")}${formatDateTime(consultation.deadlineAt)}` : ""}</span><Link className="inline-link" to={`/consultations/${consultation.id}`}>{t("Details and participation →")}</Link></div>
      </article>)}
    </div> : listQuery.data && <EmptyState title={t("No upcoming verified consultations")}>{county.trim() ? t("Try another county filter, or check again later.") : t("Verified public notices will appear here when available.")}</EmptyState>}
  </div>;
}

function PageHeader({ overline, title, description, action }: { overline: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-header"><div><p className="overline">{overline}</p><h1>{title}</h1><p className="page-lead">{description}</p></div>{action && <div className="page-header-action">{action}</div>}</div>;
}

function SignInPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const captcha = useCaptcha();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const mutation = useMutation({
    mutationFn: () => api<{ user: User; csrfToken: string }>("/auth/login", { method: "POST", body: jsonBody({ email, password, captchaToken: captcha.token || undefined }) }),
    onSuccess: (result) => {
      setCsrfToken(result.csrfToken);
      queryClient.setQueryData(["session"], { user: result.user });
      const requestedPath = params.get("next");
      const destination = result.user.role === "citizen"
        ? requestedPath?.startsWith("/") && !requestedPath.startsWith("//") ? requestedPath : "/dashboard"
        : "/admin";
      navigate(destination);
    },
    onError: (reason) => {
      captcha.setToken("");
      setError(reason instanceof Error ? reason.message : "Sign-in failed.");
    },
  });
  useEffect(() => {
    if (params.get("verified")) setSuccess("Email verified. You can now sign in.");
    if (params.get("google_error")) setError("Google sign-in could not be completed. Try again or sign in with email and password.");
  }, [params]);
  return <AuthFrame title={t("Welcome back")} copy={t("Sign in to follow your ideas, support proposals and join the discussion.")}>
    {success && <div className="notice notice-success">{success}</div>}
    {error && <div className="notice notice-error" role="alert">{error}</div>}
    <form className="stack-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(); }}>
      <Field label={t("Email address")}><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
      <Field label={t("Password")}><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
      {captcha.field}
      <button className="button button-red full-width" type="submit" disabled={mutation.isPending || (captcha.required && (!captcha.siteKey || !captcha.token))}>{mutation.isPending ? t("Signing in…") : t("Sign in")}</button>
    </form>
    <GoogleAuthButton next={params.get("next") ?? undefined} />
    <p className="auth-switch"><Link to="/forgot-password">{t("Forgot your password?")}</Link></p>
    <p className="auth-switch">{t("New to the platform? ")}<Link to="/register">{t("Create an account")}</Link></p>
  </AuthFrame>;
}

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [developmentResetUrl, setDevelopmentResetUrl] = useState("");
  const captcha = useCaptcha();
  const mutation = useMutation({
    mutationFn: () => api<{ message: string; developmentResetUrl?: string }>("/auth/password/forgot", {
      method: "POST",
      body: jsonBody({ email, captchaToken: captcha.token || undefined }),
    }),
    onSuccess: (result) => {
      setMessage(result.message);
      setDevelopmentResetUrl(result.developmentResetUrl ?? "");
    },
    onError: (reason) => {
      captcha.setToken("");
      setError(reason instanceof Error ? reason.message : "Could not request a password reset.");
    },
  });
  return <AuthFrame title={t("Reset your password")} copy={t("Enter the email address on your account. If it is eligible, we’ll send a one-time reset link.")}>
    {message && <div className="notice notice-success" role="status">{message}{developmentResetUrl && <p className="dev-verification">{t("Development-only reset link: ")}<a href={developmentResetUrl}>{t("Reset password")}</a></p>}</div>}
    {error && <div className="notice notice-error" role="alert">{error}</div>}
    {!message && <form className="stack-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(); }}>
      <Field label={t("Email address")}><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
      {captcha.field}
      <button className="button button-red full-width" type="submit" disabled={mutation.isPending || (captcha.required && (!captcha.siteKey || !captcha.token))}>{mutation.isPending ? t("Requesting link…") : t("Send reset link")}</button>
    </form>}
    <p className="auth-switch"><Link to="/signin">{t("Return to sign in")}</Link></p>
  </AuthFrame>;
}

function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const captcha = useCaptcha();
  const mutation = useMutation({
    mutationFn: () => api<{ message: string }>("/auth/password/reset", {
      method: "POST",
      body: jsonBody({ token, password, captchaToken: captcha.token || undefined }),
    }),
    onSuccess: (result) => setMessage(result.message),
    onError: (reason) => {
      captcha.setToken("");
      setError(reason instanceof Error ? reason.message : "Could not reset the password.");
    },
  });
  return <AuthFrame title={t("Choose a new password")} copy={t("Reset links are single-use and expire after 30 minutes.")}>
    {!token ? <div className="notice notice-error" role="alert">{t("This reset link is missing its token. Request a new link to continue.")}</div> : <>
      {message && <div className="notice notice-success" role="status">{message} <Link to="/signin">{t("Sign in")}</Link></div>}
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {!message && <form className="stack-form" onSubmit={(event) => {
        event.preventDefault();
        setError("");
        if (password !== confirmPassword) {
          setError("The passwords do not match.");
          return;
        }
        mutation.mutate();
      }}>
        <Field label={t("New password")}><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} maxLength={128} required /><small>{t("Use at least 12 characters.")}</small></Field>
        <Field label={t("Confirm new password")}><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={12} maxLength={128} required /></Field>
        {captcha.field}
        <button className="button button-red full-width" type="submit" disabled={mutation.isPending || (captcha.required && (!captcha.siteKey || !captcha.token))}>{mutation.isPending ? t("Updating password…") : t("Set new password")}</button>
      </form>}
    </>}
    <p className="auth-switch"><Link to="/forgot-password">{t("Request another reset link")}</Link></p>
  </AuthFrame>;
}

function StaffInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const captcha = useCaptcha();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api<{ user: User; csrfToken: string }>("/auth/staff-invitations/accept", {
      method: "POST",
      body: jsonBody({ token, password, captchaToken: captcha.token || undefined }),
    }),
    onSuccess: (result) => {
      setCsrfToken(result.csrfToken);
      queryClient.setQueryData(["session"], { user: result.user });
      navigate("/admin", { replace: true });
    },
    onError: (reason) => {
      captcha.setToken("");
      setError(reason instanceof Error ? reason.message : "The invitation could not be accepted.");
    },
  });
  return <div className="auth-page"><section className="auth-card">
    <p className="overline">{t("STAFF ACCOUNT SETUP")}</p>
    <h1>{t("Set your password")}</h1>
    <p className="auth-copy">{t("Use the one-time invitation link to activate your staff account.")}</p>
    {!token ? <div className="notice notice-error" role="alert">{t("This invitation link is missing its token.")}</div> : <>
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
        <Field label={t("Password")}><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} maxLength={128} required /><small>{t("Use at least 12 characters.")}</small></Field>
        <Field label={t("Confirm password")}><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={12} maxLength={128} required /></Field>
        {captcha.field}
        <button className="button button-red full-width" type="submit" disabled={mutation.isPending || (captcha.required && (!captcha.siteKey || !captcha.token))}>{mutation.isPending ? t("Activating account…") : t("Set password and continue")}</button>
      </form>
    </>}
    <p className="privacy-note">{t("This invitation can only be used once and expires after seven days.")}</p>
  </section></div>;
}

function RegisterPage() {
  const [form, setForm] = useState({ fullName: "", publicName: "", email: "", password: "", county: "", constituency: "" });
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ message: string; developmentVerificationUrl?: string } | null>(null);
  const captcha = useCaptcha();
  const mutation = useMutation({
    mutationFn: () => api<{ message: string; developmentVerificationUrl?: string }>("/auth/register", {
      method: "POST",
      body: jsonBody({ ...form, captchaToken: captcha.token || undefined }),
    }),
    onSuccess: setResult,
    onError: (reason) => {
      captcha.setToken("");
      setError(reason instanceof Error ? reason.message : "Registration failed.");
    },
  });
  const update = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement>) => setForm((value) => ({ ...value, [key]: event.target.value }));
  return <AuthFrame title={t("Join the conversation")} copy={t("Create an account to submit proposals and participate. Political affiliation is not requested.")}>
    {result ? <div className="notice notice-success"><strong>{result.message}</strong>{result.developmentVerificationUrl && <p className="dev-verification">{t("Development-only verification link: ")}<a href={result.developmentVerificationUrl}>{t("Verify this email")}</a></p>}</div> : <>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      <form className="stack-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(); }}>
        <Field label={t("Full name")}><input autoComplete="name" value={form.fullName} onChange={update("fullName")} minLength={2} maxLength={160} required /></Field>
        <Field label={t("Public display name (optional)")}><input value={form.publicName} onChange={update("publicName")} maxLength={100} /></Field>
        <Field label={t("Email address")}><input type="email" autoComplete="email" value={form.email} onChange={update("email")} required /></Field>
        <Field label={t("Password")}><input type="password" autoComplete="new-password" value={form.password} onChange={update("password")} minLength={12} maxLength={128} required /><small>{t("Use at least 12 characters. Passwords are never stored as plain text.")}</small></Field>
        <div className="form-columns"><Field label={t("County")}><input value={form.county} onChange={update("county")} required /></Field><Field label={t("Constituency (optional)")}><input value={form.constituency} onChange={update("constituency")} /></Field></div>
        {captcha.field}
        <button className="button button-red full-width" type="submit" disabled={mutation.isPending || (captcha.required && (!captcha.siteKey || !captcha.token))}>{mutation.isPending ? t("Creating account…") : t("Create account")}</button>
      </form>
    </>}
    <GoogleAuthButton />
    <p className="auth-switch">{t("Already registered? ")}<Link to="/signin">{t("Sign in")}</Link></p>
  </AuthFrame>;
}

function AuthFrame({ title, copy, children }: { title: string; copy: string; children: ReactNode }) {
  return <div className="auth-page"><section className="auth-card"><p className="overline">{t("CITIZEN ACCOUNT")}</p><h1>{title}</h1><p className="auth-copy">{copy}</p>{children}<p className="privacy-note">{t("Your account email and phone number are never shown publicly. ")}<Link to="/privacy">{t("Read our privacy approach")}</Link>{t(".")}</p></section></div>;
}

function GoogleAuthButton({ next }: { next?: string }) {
  const authConfig = useAuthConfig();
  if (!authConfig.data?.googleEnabled) return null;
  const query = next ? `?next=${encodeURIComponent(next)}` : "";
  return <div className="auth-provider">
    <div className="auth-divider"><span>{t("or")}</span></div>
    <a className="button button-outline full-width google-auth-button" href={`/api/auth/google/start${query}`}>{t("Continue with Google")}</a>
  </div>;
}

function TurnstileField({ siteKey, required, token, error, onTokenChange, onError }: {
  siteKey: string;
  required: boolean;
  token: string;
  error: string;
  onTokenChange: (token: string) => void;
  onError: (message: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onTokenChange, onError });
  callbacksRef.current = { onTokenChange, onError };

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    let script = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
    const showLoadError = () => {
      if (cancelled) return;
      if (script) script.dataset.failed = "true";
      callbacksRef.current.onError("Security check could not load. Check your connection and try again.");
    };
    const renderWidget = () => {
      if (cancelled || !window.turnstile || !containerRef.current || widgetIdRef.current) return;
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: "auto",
        callback: (verifiedToken) => {
          callbacksRef.current.onError("");
          callbacksRef.current.onTokenChange(verifiedToken);
        },
        "expired-callback": () => {
          callbacksRef.current.onTokenChange("");
          callbacksRef.current.onError("Security check expired. Complete it again.");
        },
        "error-callback": () => {
          callbacksRef.current.onTokenChange("");
          callbacksRef.current.onError("Security check failed. Try again.");
        },
      });
      callbacksRef.current.onError("");
    };
    const handleLoad = () => {
      if (!script) return;
      script.dataset.loaded = "true";
      if (window.turnstile) renderWidget();
      else showLoadError();
    };
    if (window.turnstile) {
      renderWidget();
    } else {
      if (script?.dataset.failed === "true") {
        script.remove();
        script = null;
      }
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.turnstile = "true";
      }
      script.addEventListener("load", handleLoad);
      script.addEventListener("error", showLoadError);
      if (script.dataset.loaded === "true") handleLoad();
      else if (!script.isConnected) document.head.append(script);
    }
    return () => {
      cancelled = true;
      script?.removeEventListener("load", handleLoad);
      script?.removeEventListener("error", showLoadError);
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (!token && widgetIdRef.current && window.turnstile) window.turnstile.reset(widgetIdRef.current);
  }, [token]);

  if (!required) return null;
  if (!siteKey) return <div className="captcha-field"><span>{t("Security check")}</span><p className="captcha-error" role="alert">{t("Security verification is not configured. Please contact the site administrator.")}</p></div>;
  return <div className="captcha-field" role="group" aria-label={t("Security verification")}>
    <span>{t("Security check")}</span>
    <div className="captcha-widget" ref={containerRef} />
    {error && <p className="captcha-error" role="alert">{error}</p>}
  </div>;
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
  const [draftMessage, setDraftMessage] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [created, setCreated] = useState<{ idea: Idea; duplicateSuggestions: Idea[]; message: string } | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const draftsQuery = useQuery({
    queryKey: ["idea-drafts"],
    queryFn: () => api<{ drafts: Array<{ id: string; content: Record<string, string>; updatedAt: string }> }>("/ideas/drafts"),
    enabled: Boolean(user),
  });
  const mutation = useMutation({
    mutationFn: (values: typeof form) => api<{ idea: Idea; duplicateSuggestions: Idea[]; message: string }>(
      draftId ? `/ideas/drafts/${draftId}/submit` : "/ideas",
      {
      method: "POST",
      body: jsonBody({ ...values, department: values.department || undefined, institution: values.institution || undefined }),
      },
    ),
    onSuccess: (data) => {
      setCreated(data);
      queryClient.invalidateQueries({ queryKey: ["idea-drafts"] });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "The idea could not be submitted."),
  });
  const saveDraft = useMutation({
    mutationFn: (values: typeof form) => api<{ draft: { id: string } }>(
      draftId ? `/ideas/drafts/${draftId}` : "/ideas/drafts",
      {
        method: draftId ? "PATCH" : "POST",
        body: jsonBody(values),
      },
    ),
    onSuccess: (result) => {
      setDraftId(result.draft.id);
      setDraftMessage("Draft saved privately. You can return and edit it before submitting.");
      queryClient.invalidateQueries({ queryKey: ["idea-drafts"] });
    },
    onError: (reason) => setDraftMessage(reason instanceof Error ? reason.message : "The draft could not be saved."),
  });
  const deleteDraft = useMutation({
    mutationFn: (id: string) => api<void>(`/ideas/drafts/${id}`, { method: "DELETE" }),
    onSuccess: (_result, id) => {
      if (draftId === id) setDraftId(null);
      queryClient.invalidateQueries({ queryKey: ["idea-drafts"] });
    },
  });
  const update = (key: keyof typeof form) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((value) => ({ ...value, [key]: event.target.value }));
  const loadDraft = (draft: { id: string; content: Record<string, string> }) => {
    setForm({
      title: draft.content.title ?? "",
      problem: draft.content.problem ?? "",
      solution: draft.content.solution ?? "",
      whyItMatters: draft.content.whyItMatters ?? "",
      expectedImpact: draft.content.expectedImpact ?? "",
      department: draft.content.department ?? "",
      institution: draft.content.institution ?? "",
      county: draft.content.county ?? "",
      category: draft.content.category ?? "",
    });
    setDraftId(draft.id);
    setDraftMessage("Draft loaded. Save changes or submit when ready.");
    setError("");
  };

  if (!user) return <div className="content-width page-shell"><PageHeader overline={t("SUBMIT AN IDEA")} title={t("Start with the issue you want to change.")} description={t("An account is required so you can retain ownership and follow your proposal.")} /><EmptyState title={t("Sign in to submit a proposal")}><Link className="inline-link" to="/signin?next=/ideas/new">{t("Sign in or create an account →")}</Link></EmptyState></div>;
  if (!user.emailVerifiedAt) return <div className="content-width page-shell"><PageHeader overline={t("SUBMIT AN IDEA")} title={t("Verify your email first.")} description={t("Email verification helps protect accounts and prevent duplicate or automated participation.")} /><EmptyState title={t("Check your email")}>{t("Use the verification link we sent before submitting or supporting proposals.")}</EmptyState></div>;
  if (created) return <div className="content-width page-shell">
    <PageHeader overline={t("SUBMISSION RECEIVED")} title={t("Your idea is in the review queue.")} description={t("It is not public until a moderator reviews and approves it.")} />
    <div className="submission-confirmation"><span className="confirm-mark">{t("✓")}</span><div><h2>{created.idea.title}</h2><p>{t("Tracking number ")}<strong>{created.idea.trackingCode}</strong></p><p>{created.message}</p><button className="button button-navy" onClick={() => navigate(`/tracker?code=${encodeURIComponent(created.idea.trackingCode)}`)}>{t("Track this submission ")}<span aria-hidden="true">{t("→")}</span></button></div></div>
    {!!created.duplicateSuggestions.length && <div className="duplicate-note"><strong>{t("Similar published ideas to review")}</strong><p>{t("These are only text-based suggestions. Your proposal was not merged or rejected.")}</p>{created.duplicateSuggestions.map((idea) => <Link key={idea.id} to={`/ideas/${idea.slug}`}>{idea.title} {t("· ")}{idea.trackingCode}</Link>)}</div>}
  </div>;

  return <div className="content-width page-shell">
    <PageHeader overline={t("IDEA SUBMISSION")} title={t("Describe the change you want to see.")} description={t("Save a private draft and return later, or submit a complete proposal for moderation. Only approved ideas are public. Keep personal contact information out of your proposal text.")} />
    {draftsQuery.isError && <ApiNotice error={draftsQuery.error} />}
    {draftsQuery.data?.drafts.length ? <section className="saved-drafts"><h2>{t("Your saved drafts")}</h2>{draftsQuery.data.drafts.map((draft) => <article className="simple-record" key={draft.id}><strong>{draft.content.title || "Untitled draft"}</strong><p>{t("Last saved ")}{formatDate(draft.updatedAt)}</p><div className="queue-actions"><button className="button button-outline button-small" type="button" onClick={() => loadDraft(draft)}>{t("Continue editing")}</button><button className="button button-danger button-small" type="button" disabled={deleteDraft.isPending} onClick={() => { if (window.confirm("Delete this saved draft? This cannot be undone.")) deleteDraft.mutate(draft.id); }}>{t("Delete draft")}</button></div></article>)}</section> : null}
    {deleteDraft.isError && <ApiNotice error={deleteDraft.error} />}
    {error && <div className="notice notice-error" role="alert">{error}</div>}
    <form className="submission-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(form); }}>
      <div className="form-progress"><span className="progress-current">{t("01")}</span><div><strong>{t("Tell us what needs to change")}</strong><small>{t("Required fields are marked in each form label.")}</small></div></div>
      {draftId && <div className="notice notice-info"><strong>{t("Editing a saved draft")}</strong><span>{t("Changes remain private until you submit the complete proposal.")}</span></div>}
      <Field label={t("Idea title")}><input value={form.title} onChange={update("title")} minLength={8} maxLength={160} placeholder={t("A short, specific proposal title")} required /></Field>
      <Field label={t("What problem are you addressing?")}><textarea value={form.problem} onChange={update("problem")} minLength={20} maxLength={5000} rows={4} required placeholder={t("Describe the issue, who is affected, and where it happens.")} /></Field>
      <Field label={t("What change do you propose?")}><textarea value={form.solution} onChange={update("solution")} minLength={20} maxLength={5000} rows={4} required placeholder={t("Describe a practical solution. Supporting research can be added by a researcher later.")} /></Field>
      <div className="form-columns"><Field label={t("Why does this matter?")}><textarea value={form.whyItMatters} onChange={update("whyItMatters")} minLength={10} maxLength={3000} rows={3} required /></Field><Field label={t("Expected impact")}><textarea value={form.expectedImpact} onChange={update("expectedImpact")} minLength={10} maxLength={3000} rows={3} required /></Field></div>
      <div className="form-columns"><Field label={t("Category")}><select value={form.category} onChange={update("category")} required><option value="">{t("Choose one")}</option>{Object.entries(categoryLabels).map(([key, value]) => <option value={key} key={key}>{value}</option>)}</select></Field><Field label={t("County affected")}><input value={form.county} onChange={update("county")} required maxLength={80} /></Field></div>
      <div className="form-columns"><Field label={t("Relevant department or ministry (optional)")}><input value={form.department} onChange={update("department")} maxLength={160} /></Field><Field label={t("Relevant institution (optional)")}><select value={form.institution} onChange={update("institution")}><option value="">{t("Not sure yet")}</option><option>{t("National Assembly")}</option><option>{t("Senate")}</option><option>{t("County Government")}</option><option>{t("Other")}</option></select></Field></div>
      <div className="notice notice-info"><strong>{t("What happens next?")}</strong><span>{t("A moderator reviews the proposal. Similarity suggestions are advisory only; they do not merge proposals. You’ll receive a unique tracking number as soon as the submission is accepted for review.")}</span></div>
      <div className="submission-actions">
        <button className="button button-outline" type="button" disabled={saveDraft.isPending} onClick={() => { setError(""); setDraftMessage(""); saveDraft.mutate(form); }}>{saveDraft.isPending ? t("Saving draft…") : t("Save draft")}</button>
        <button className="button button-red" type="submit" disabled={mutation.isPending}>{mutation.isPending ? t("Submitting…") : t("Submit for review")} <span aria-hidden="true">{t("→")}</span></button>
      </div>
      {draftMessage && <p role="status">{draftMessage}</p>}
    </form>
  </div>;
}

interface CommentThreadNode extends Comment {
  replies: CommentThreadNode[];
}

function CommentThreadItem({ comment, canReply, onReply }: {
  comment: CommentThreadNode;
  canReply: boolean;
  onReply: (comment: Comment) => void;
}) {
  return <article className="comment">
    <strong>{comment.authorName}</strong><time>{formatDate(comment.createdAt)}</time>
    <p>{comment.body}</p>
    {canReply && <button className="comment-reply-button" type="button" onClick={() => onReply(comment)}>{t("Reply")}</button>}
    {comment.replies.length > 0 && <div className="comment-replies">{comment.replies.map((reply) => <CommentThreadItem key={reply.id} comment={reply} canReply={canReply} onReply={onReply} />)}</div>}
  </article>;
}

function IdeaDetailPage({ user }: { user: User | null }) {
  const { slug = "" } = useParams();
  const queryClient = useQueryClient();
  const [commentText, setCommentText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [message, setMessage] = useState("");
  const [matchConsent, setMatchConsent] = useState(false);
  const detailsQuery = useQuery({ queryKey: ["idea", slug, user?.id ?? null], queryFn: () => api<IdeaDetails>(`/ideas/${encodeURIComponent(slug)}`) });
  const commentsQuery = useQuery({ queryKey: ["comments", slug], queryFn: () => api<{ comments: Comment[] }>(`/ideas/${encodeURIComponent(slug)}/comments`), enabled: detailsQuery.isSuccess });
  const commentTree = useMemo(() => {
    const nodes = new Map<string, CommentThreadNode>();
    for (const item of commentsQuery.data?.comments ?? []) nodes.set(item.id, { ...item, replies: [] });
    const roots: CommentThreadNode[] = [];
    for (const item of commentsQuery.data?.comments ?? []) {
      const node = nodes.get(item.id)!;
      const parent = item.parentId ? nodes.get(item.parentId) : undefined;
      if (parent) parent.replies.push(node);
      else roots.push(node);
    }
    return roots;
  }, [commentsQuery.data?.comments]);
  useEffect(() => {
    const idea = detailsQuery.data?.idea;
    if (!idea) return;
    document.title = `${idea.title} | Ideas to Parliament`;
    const description = idea.problem.slice(0, 155);
    updateMetaContent("name", "description", description);
    updateMetaContent("property", "og:title", document.title);
    updateMetaContent("property", "og:description", description);
  }, [detailsQuery.data?.idea]);
  const support = useMutation({
    mutationFn: () => api<{ supportCount: number }>(`/ideas/${encodeURIComponent(detailsQuery.data!.idea.id)}/support`, { method: "POST" }),
    onSuccess: (result) => {
      queryClient.setQueryData(["idea", slug, user?.id ?? null], (current: IdeaDetails | undefined) => current ? { ...current, supportCount: result.supportCount } : current);
      setMessage("Your support has been recorded.");
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not record support."),
  });
  const comment = useMutation({
    mutationFn: () => api(`/ideas/${encodeURIComponent(detailsQuery.data!.idea.id)}/comments`, {
      method: "POST",
      body: jsonBody({ body: commentText, parentId: replyTo?.id }),
    }),
    onSuccess: () => {
      setCommentText("");
      setMessage(replyTo ? "Your reply was added." : "Your comment was added.");
      setReplyTo(null);
      queryClient.invalidateQueries({ queryKey: ["comments", slug] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not post comment."),
  });
  const bookmark = useMutation({
    mutationFn: (saved: boolean) => api<{ saved: boolean }>(`/ideas/${encodeURIComponent(detailsQuery.data!.idea.id)}/save`, {
      method: saved ? "DELETE" : "POST",
      ...(saved ? {} : { body: jsonBody({}) }),
    }),
    onSuccess: (result) => {
      queryClient.setQueryData(
        ["idea", slug, user?.id ?? null],
        (current: IdeaDetails | undefined) => current ? { ...current, saved: result.saved } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["saved-ideas"] });
    },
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
  if (detailsQuery.isLoading) return <div className="content-width page-shell"><Loading text={t("Loading idea and its public record…")} /></div>;
  if (detailsQuery.isError) return <div className="content-width page-shell"><ApiNotice error={detailsQuery.error} /><Link className="inline-link" to="/ideas">{t("← Back to ideas")}</Link></div>;
  const { idea, legislativeConnections, milestones, supportCount } = detailsQuery.data!;
  return <div className="content-width page-shell">
    <div className="breadcrumb"><Link to="/ideas">{t("Explore ideas")}</Link><span>{t("/")}</span><span>{idea.trackingCode}</span></div>
    <div className="detail-layout">
      <article className="detail-main">
        <div className="detail-tags"><CategoryBadge category={idea.category} /><StatusBadge status={idea.status} verified={idea.verification === "verified"} /></div>
        <h1>{idea.title}</h1>
        <p className="detail-summary">{idea.problem}</p>
        <div className="detail-meta"><span>{idea.county} {t("County")}</span><span>{t("Tracking number ")}<strong>{idea.trackingCode}</strong></span><span>{t("Published ")}{formatDate(idea.publishedAt)}</span></div>
        <section className="detail-section"><h2>{t("The proposed solution")}</h2><p>{idea.solution}</p></section>
        {idea.whyItMatters && <section className="detail-section"><h2>{t("Why this matters")}</h2><p>{idea.whyItMatters}</p></section>}
        {idea.expectedImpact && <section className="detail-section"><h2>{t("Expected impact")}</h2><p>{idea.expectedImpact}</p></section>}
        <section className="detail-section">
          <div className="section-heading compact"><div><p className="overline">{t("PARLIAMENTARY TRACKER")}</p><h2>{t("Progress and evidence")}</h2></div><Link className="inline-link" to={`/tracker?code=${encodeURIComponent(idea.trackingCode)}`}>{t("Open tracker →")}</Link></div>
          <MilestoneList milestones={milestones} />
          <p className="explain-note">{t("Public support is not proof of endorsement or adoption. Official milestones appear only with a verification status and source.")}</p>
          <div className="action-list">
            {legislativeConnections.length ? legislativeConnections.map((entry, index) => {
              const action = entry.action ?? entry;
              return <div className="action-record" key={entry.actionId ?? action.title ?? index}><span className="verified-check">{t("✓")}</span><div><strong>{action.title ?? "Parliamentary record"}</strong><p>{label(action.actionType ?? "")} {t("· ")}{action.referenceNumber ?? "Reference not supplied"} {t("· ")}{action.status ?? "Status not recorded"}</p><small>{entry.relationship.replaceAll("_", " ")} {t("· ")}{entry.evidenceSummary}</small></div><a href={action.officialDocumentUrl ?? action.hansardUrl ?? action.kenyaLawUrl ?? "#"} target="_blank" rel="noreferrer">{t("Source ↗")}</a></div>;
            }) : <EmptyState title={t("No verified parliamentary link yet")}>{t("No formal action is connected to this idea in the published record.")}</EmptyState>}
          </div>
        </section>
        <section className="detail-section ai-match-panel">
          <p className="overline">{t("AI-ASSISTED RESEARCH")}</p>
          <h2>{t("Explore possible legal connections")}</h2>
          <p>{t("This optional check compares the public proposal with verified legal and parliamentary excerpts. It does not prove that a legislator or Parliament adopted the idea.")}</p>
          <label className="toggle-row assistant-consent"><input type="checkbox" checked={matchConsent} onChange={(event) => setMatchConsent(event.target.checked)} /><span>{t("I agree to send this publicly visible proposal to OpenAI for comparison. No account or author details are included.")}</span></label>
          <button className="button button-outline" disabled={!matchConsent || matching.isPending} onClick={() => matching.mutate(idea.id)}>{matching.isPending ? t("Comparing verified sources…") : t("Suggest possible connections")}</button>
          {matching.isError && <ApiNotice error={matching.error} />}
          {matching.data && <div className="match-suggestions"><p>{matching.data.note}</p>{matching.data.suggestions.map((suggestion) => <article className="simple-record" key={`${suggestion.source.ref}-${suggestion.relationship}`}><strong>{suggestion.source.citation} {t("· ")}{suggestion.source.referenceLabel}</strong><p>{label(suggestion.relationship)}{t(": ")}{suggestion.rationale}</p><a href={suggestion.source.url} target="_blank" rel="noreferrer">{t("Review original source ↗")}</a></article>)}</div>}
        </section>
        <section className="detail-section discussion-section">
          <div className="section-heading compact"><div><p className="overline">{t("COMMUNITY DISCUSSION")}</p><h2>{t("Share a constructive response")}</h2></div></div>
          {message && <div className="form-message" role="status">{message}</div>}
          {user?.emailVerifiedAt ? <form className="comment-form" onSubmit={(event) => { event.preventDefault(); comment.mutate(); }}>
            {replyTo && <div className="replying-to"><span>{t("Replying to ")}{replyTo.authorName}</span><button type="button" onClick={() => setReplyTo(null)}>{t("Cancel reply")}</button></div>}
            <textarea value={commentText} onChange={(event) => setCommentText(event.target.value)} rows={3} minLength={3} maxLength={5000} placeholder={replyTo ? "Write a respectful reply…" : "Ask a question, suggest an improvement or share evidence…"} required />
            <div className="comment-actions"><small>{t("Be respectful. Personal information and abusive content may be moderated.")}</small><button className="button button-navy button-small" disabled={comment.isPending}>{comment.isPending ? t("Posting…") : replyTo ? t("Post reply") : t("Post comment")}</button></div>
          </form>
            : <p className="muted-copy"><Link to="/signin">{t("Sign in with a verified account")}</Link> {t("to join the discussion.")}</p>}
          {commentsQuery.isLoading && <Loading text={t("Loading discussion…")} />}
          {commentsQuery.isError && <ApiNotice error={commentsQuery.error} />}
          {commentsQuery.data?.comments.length ? <div className="comments-list">{commentTree.map((item) => <CommentThreadItem key={item.id} comment={item} canReply={Boolean(user?.emailVerifiedAt)} onReply={setReplyTo} />)}</div> : commentsQuery.data && <EmptyState title={t("No comments yet")}>{t("Start a respectful discussion or add evidence to help refine the proposal.")}</EmptyState>}
        </section>
      </article>
      <aside className="detail-aside">
        <div className="support-card"><span className="overline">{t("COMMUNITY SUPPORT")}</span><strong>{supportCount.toLocaleString(getIntlLocale())}</strong><span>{t("supporters")}</span>{user?.emailVerifiedAt ? <button className="button button-red full-width" onClick={() => support.mutate()} disabled={support.isPending}>{support.isPending ? t("Recording…") : t("I support this idea")}</button> : <Link className="button button-red full-width" to="/signin">{t("Sign in to support")}</Link>}{message && <small role="status">{message}</small>}<p>{t("One account can support an idea once. Support does not mean Parliament has adopted it.")}</p></div>
        <div className="aside-fact bookmark-card">
          <div><strong>{t("Save this idea")}</strong><p>{t("Keep this proposal in your private saved list.")}</p></div>
          {user
            ? <button className="button button-outline button-small" disabled={bookmark.isPending} onClick={() => bookmark.mutate(Boolean(detailsQuery.data?.saved))}>{bookmark.isPending ? t("Saving…") : detailsQuery.data?.saved ? t("Remove saved idea") : t("Save idea")}</button>
            : <Link className="inline-link" to={`/signin?next=${encodeURIComponent(`/ideas/${idea.slug}`)}`}>{t("Sign in to save →")}</Link>}
          {bookmark.isError && <ApiNotice error={bookmark.error} />}
        </div>
        <div className="aside-fact"><span className="fact-icon">{t("#")}</span><div><strong>{t("Unique tracking ID")}</strong><p>{idea.trackingCode}</p></div></div>
        <div className="aside-fact"><span className="fact-icon">{t("◎")}</span><div><strong>{t("Community location")}</strong><p>{idea.county} {t("County")}</p></div></div>
        <div className="aside-fact"><span className="fact-icon">{t("↗")}</span><div><strong>{t("Shareable public record")}</strong><p>{t("Copy this page URL to share this proposal.")}</p></div></div>
      </aside>
    </div>
  </div>;
}

function MilestoneList({ milestones }: { milestones: LegislativeMilestone[] }) {
  if (!milestones.length) return <EmptyState title={t("No milestones recorded")}>{t("When a milestone is added, its source and verification state will be shown here.")}</EmptyState>;
  return <ol className="timeline">{milestones.map((milestone) => <li className="timeline-item" key={milestone.id}>
    <span className={`timeline-marker ${milestone.verification === "verified" ? "verified-marker" : ""}`}>{milestone.verification === "verified" ? t("✓") : t("·")}</span>
    <div className="timeline-content"><div className="timeline-title-row"><strong>{milestone.title || milestoneLabels[milestone.stage] || label(milestone.stage)}</strong><span className={`verification-chip ${milestone.verification === "verified" ? "verified" : ""}`}>{milestone.verification === "verified" ? t("Official record verified") : t("Reported · not verified")}</span></div><p>{milestone.description}</p><div className="timeline-meta"><time>{formatDate(milestone.occurredAt)}</time>{milestone.sourceUrl && <a href={milestone.sourceUrl} target="_blank" rel="noreferrer">{t("View source ↗")}</a>}</div></div>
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
    <PageHeader overline={t("PARLIAMENTARY TRACKER")} title={t("Follow an idea through every step.")} description={t("Enter a tracking number to see its current status, the timeline, and any verified parliamentary records. Reported updates are shown separately.")} />
    <form className="tracker-form" onSubmit={submit}><label htmlFor="tracker-code">{t("Idea tracking number")}</label><div><input id="tracker-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder={t("e.g. ITP-2026-AB12CD34")} required /><button className="button button-red">{t("Track idea ")}<span aria-hidden="true">{t("→")}</span></button></div></form>
    {tracker.isLoading && submittedCode && <Loading text={t("Looking up the public record…")} />}
    {tracker.isError && <ApiNotice error={tracker.error} />}
    {item && <section className="tracker-result">
      <div className="tracker-result-header"><div><p className="overline">{item.idea.trackingCode}</p><h2>{item.idea.title}</h2><p>{item.idea.county} {t("County · ")}{categoryLabels[item.idea.category] ?? label(item.idea.category)}</p></div><StatusBadge status={item.idea.status} verified={item.idea.verification === "verified"} /></div>
      <div className="status-explainer"><strong>{t("How to read this record")}</strong><p>{t("Public support, a legislator’s interest, formal parliamentary action and enactment are distinct. A milestone marked “reported · not verified” is not an official parliamentary fact.")}</p></div>
      <MilestoneList milestones={item.milestones} />
      <h3 className="subsection-title">{t("Linked parliamentary records")}</h3>
      {item.legislativeConnections.length ? <div className="action-list">{item.legislativeConnections.map((entry, index) => <div className="action-record" key={entry.actionId ?? index}><span className="verified-check">{t("✓")}</span><div><strong>{entry.action?.title ?? entry.title}</strong><p>{entry.action?.referenceNumber ?? entry.referenceNumber ?? "Reference not supplied"} {t("· ")}{entry.action?.status ?? entry.status}</p><small>{entry.relationship.replaceAll("_", " ")} {t("· ")}{entry.evidenceSummary}</small></div></div>)}</div>
        : <EmptyState title={t("No verified parliamentary action is linked")}>{t("This means no verified connection has been published, not necessarily that no related discussion exists.")}</EmptyState>}
    </section>}
    {!submittedCode && <div className="status-definitions">{["Public support", "Representative interest", "Formal parliamentary action", "Enacted into law"].map((item, index) => <div key={item}><span>{t("0")}{index + 1}</span><strong>{t(item)}</strong><p>{t(["Community interest; not an endorsement.", "A recorded expression of interest.", "A source-backed official parliamentary step.", "Confirmed publication as law."][index])}</p></div>)}</div>}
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
  const leaderLocation = leaderLookup
    ? [leaderLookup.county, leaderLookup.constituency, leaderLookup.ward].filter(Boolean).join(" · ")
    : "";
  return <div className="content-width page-shell">
    <section className="leader-directory-hero">
      <div><p className="overline">{t("LEADERSHIP DIRECTORY · KENYA")}</p><h1>{t("Know who represents you.")}</h1><p>{t("Find elected leaders by county, constituency and ward, then explore their public profiles and verified activity.")}</p></div>
      <div className="leader-office-list" aria-label={t("Offices in the directory")}><span>{t("Senators")}</span><span>{t("National Assembly")}</span><span>{t("County Assembly")}</span></div>
    </section>
    <section className="leader-lookup-panel" aria-labelledby="leader-lookup-title">
      <div className="leader-panel-heading"><div><p className="overline">{t("START WITH YOUR LOCATION")}</p><h2 id="leader-lookup-title">{t("Find your representatives")}</h2><p>{t("County shows your Senator and Woman Representative. Add a constituency or ward to include your MP or MCA.")}</p></div><span className="leader-panel-icon" aria-hidden="true">{t("⌖")}</span></div>
      <form className="leader-lookup-form" onSubmit={submitLeaderLookup}>
        <label><span>{t("County ")}<b>{t("Required")}</b></span><input name="lookupCounty" placeholder={t("e.g. Nakuru")} aria-label={t("County for leader lookup")} required /></label>
        <label><span>{t("Constituency ")}<small>{t("Optional")}</small></span><input name="lookupConstituency" placeholder={t("e.g. Naivasha")} aria-label={t("Constituency for leader lookup")} /></label>
        <label><span>{t("Ward ")}<small>{t("Optional")}</small></span><input name="lookupWard" placeholder={t("e.g. Biashara")} aria-label={t("Ward for leader lookup")} /></label>
        <button className="button button-red" type="submit">{t("Find my leaders ")}<span aria-hidden="true">{t("→")}</span></button>
      </form>
      <p className="leader-source-note"><span aria-hidden="true">{t("i")}</span> {t("Profiles are based on verified public records. Parliament profiles link to official records; MCA profiles are sourced from county assemblies.")}</p>
    </section>
    {leadersQuery.isLoading && <Loading text={t("Looking up verified representatives…")} />}
    {leadersQuery.isError && <ApiNotice error={leadersQuery.error} />}
    {leadersQuery.data && !leadersQuery.data.representatives.length && <EmptyState title={t("No verified leaders found for that area")}>{t("Check the spelling, or try again after verified records for that county, constituency and ward have been added.")}</EmptyState>}
    {!!leadersQuery.data?.representatives.length && <section className="leader-results-section">
      <div className="leader-section-heading"><div><p className="overline">{t("YOUR REPRESENTATIVES")}</p><h2>{t("Verified leaders for ")}{leaderLocation}</h2><p>{t("Review their public profiles and activity.")}</p></div><span>{leadersQuery.data.representatives.length} {leadersQuery.data.representatives.length === 1 ? t("profile") : t("profiles")}</span></div>
      <div className="legislator-grid">{leadersQuery.data.representatives.map((legislator) => <LegislatorCard key={legislator.id} legislator={legislator} />)}</div>
    </section>}
    <section className="leader-directory-section">
      <div className="leader-section-heading"><div><p className="overline">{t("PUBLIC RECORDS")}</p><h2>{t("Browse leader profiles")}</h2><p>{t("Search by name, party or area, then narrow the results by office.")}</p></div></div>
      <div className="leader-directory-filters">
        <label className="leader-search-field"><span>{t("Search profiles")}</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Name, party or location")} aria-label={t("Search legislators")} /></label>
        <label><span>{t("County")}</span><input value={county} onChange={(event) => setCounty(event.target.value)} placeholder={t("Any county")} aria-label={t("Filter by county")} /></label>
        <label><span>{t("Constituency")}</span><input value={constituency} onChange={(event) => setConstituency(event.target.value)} placeholder={t("Any constituency")} aria-label={t("Filter by constituency")} /></label>
        <label><span>{t("Ward")}</span><input value={ward} onChange={(event) => setWard(event.target.value)} placeholder={t("Any ward")} aria-label={t("Filter by ward")} /></label>
        <label><span>{t("Office")}</span><select value={chamber} onChange={(event) => setChamber(event.target.value)} aria-label={t("Filter by chamber")}><option value="">{t("All offices")}</option><option>{t("National Assembly")}</option><option>{t("Senate")}</option><option>{t("County Assembly")}</option></select></label>
      </div>
      {legislatorsQuery.isLoading && <Loading text={t("Loading verified profiles…")} />}
      {legislatorsQuery.isError && <ApiNotice error={legislatorsQuery.error} />}
      {legislatorsQuery.data && !legislatorsQuery.data.legislators.length && <EmptyState title={t("No verified profiles to display")}>{t("The directory will populate when administrators add and verify official public records.")}</EmptyState>}
      {!!legislatorsQuery.data?.legislators.length && <div className="legislator-grid">{legislatorsQuery.data.legislators.map((legislator) => <LegislatorCard key={legislator.id} legislator={legislator} />)}</div>}
    </section>
  </div>;
}

function LegislatorCard({ legislator }: { legislator: Legislator }) {
  const initials = legislator.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const area = [legislator.ward, legislator.constituency, legislator.county].filter(Boolean).join(", ");
  return <article className="legislator-card">
    <div className="legislator-identity">
      {legislator.photoUrl ? <img src={legislator.photoUrl} alt={t("")} /> : <span className="legislator-avatar">{initials}</span>}
      <div><span className="leader-chamber-tag">{legislator.chamber}</span><h2><Link to={`/legislators/${legislator.id}`}>{legislator.fullName}</Link></h2><p>{legislator.position}</p></div>
    </div>
    <div className="leader-card-area"><span>{t("REPRESENTING")}</span><strong>{area || "Area not recorded"}</strong></div>
    <dl>{legislator.party && <div><dt>{t("Party")}</dt><dd>{legislator.party}</dd></div>}{legislator.officeLocation && <div><dt>{t("Office")}</dt><dd>{legislator.officeLocation}</dd></div>}</dl>
    <Link className="leader-card-link" to={`/legislators/${legislator.id}`}>{t("View profile ")}<span aria-hidden="true">{t("↗")}</span></Link>
  </article>;
}

function LegislatorProfilePage() {
  const { id = "" } = useParams();
  const profile = useQuery({
    queryKey: ["legislator", id],
    queryFn: () => api<{ legislator: Legislator; actions: Array<{ id: string; title: string; actionType: string; status: string; referenceNumber: string | null; introducedAt: string | null; officialDocumentUrl: string | null }>; ideas: Array<{ id: string; slug: string; title: string; trackingCode: string; relationship: string; evidenceSummary: string }> }>(`/legislators/${id}`),
  });
  if (profile.isLoading) return <div className="content-width page-shell"><Loading text={t("Loading verified profile…")} /></div>;
  if (profile.isError) return <div className="content-width page-shell"><ApiNotice error={profile.error} /></div>;
  const { legislator, actions, ideas: linkedIdeas } = profile.data!;
  return <div className="content-width page-shell">
    <div className="breadcrumb"><Link to="/legislators">{t("Legislators")}</Link><span>{t("/")}</span><span>{legislator.fullName}</span></div>
    <section className="profile-header">{legislator.photoUrl ? <img className="legislator-profile-photo" src={legislator.photoUrl} alt={`${legislator.fullName} portrait`} /> : <span className="legislator-avatar large">{legislator.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</span>}<div><p className="overline">{t("VERIFIED PUBLIC PROFILE")}</p><h1>{legislator.fullName}</h1><p>{legislator.position} {t("· ")}{legislator.chamber}</p><p>{[legislator.ward, legislator.constituency, legislator.county].filter(Boolean).join(", ") || "Area not recorded"}{legislator.party ? ` · ${legislator.party}` : ""}</p>{legislator.officeLocation && <p>{t("Office location: ")}{legislator.officeLocation}</p>}{legislator.officialProfileUrl && <a className="inline-link" href={legislator.officialProfileUrl} target="_blank" rel="noreferrer">{t("Official profile ↗")}</a>}</div></section>
    <div className="profile-stats"><div><strong>{linkedIdeas.length}</strong><span>{t("Verified citizen idea links")}</span></div><div><strong>{actions.length}</strong><span>{t("Verified parliamentary actions")}</span></div></div>
    <div className="profile-columns"><section><h2>{t("Citizen proposals linked")}</h2>{linkedIdeas.length ? linkedIdeas.map((idea) => <article className="simple-record" key={idea.id}><Link to={`/ideas/${idea.slug}`}>{idea.title}</Link><p>{idea.trackingCode} {t("· ")}{idea.relationship.replaceAll("_", " ")}</p><small>{idea.evidenceSummary}</small></article>) : <EmptyState title={t("No verified proposal links")}>{t("No citizen proposals have a verified relationship to this profile.")}</EmptyState>}</section><section><h2>{t("Parliamentary activity")}</h2>{actions.length ? actions.map((action) => <article className="simple-record" key={action.id}><strong>{action.title}</strong><p>{label(action.actionType)} {t("· ")}{action.referenceNumber ?? "No reference supplied"} {t("· ")}{action.status}</p><small>{formatDate(action.introducedAt)}</small>{action.officialDocumentUrl && <a href={action.officialDocumentUrl} target="_blank" rel="noreferrer">{t("Official source ↗")}</a>}</article>) : <EmptyState title={t("No verified actions")}>{t("No verified parliamentary records are linked to this profile yet.")}</EmptyState>}</section></div>
  </div>;
}

function ReportsPage() {
  const [period, setPeriod] = useState<ReportSummary["period"]>("current_quarter");
  const report = useQuery({
    queryKey: ["report-summary", period],
    queryFn: () => api<ReportSummary>(`/reports/summary?period=${period}`),
  });
  const countyParticipation = useQuery({
    queryKey: ["county-participation"],
    queryFn: () => api<{ counties: Array<{ county: string; count: number }> }>("/reports/county-participation"),
  });
  return <div className="content-width page-shell">
    <PageHeader overline={t("PUBLIC IMPACT REPORTS")} title={t("Progress, not just popularity.")} description={t("Quarterly reports show ideas submitted, public attention, verified legislative steps and unresolved issues. Counts come from the database, never from placeholder fixtures.")} />
    <div className="filters-panel report-filter"><label htmlFor="report-period">{t("Reporting period")}</label><select id="report-period" value={period} onChange={(event) => setPeriod(event.target.value as ReportSummary["period"])}><option value="current_quarter">{t("Current quarter")}</option><option value="last_quarter">{t("Previous quarter")}</option><option value="all_time">{t("All recorded data")}</option></select></div>
    {report.isLoading && <Loading text={t("Preparing public report…")} />}
    {report.isError && <ApiNotice error={report.error} />}
    {report.data && <>
      <div className="report-period"><div><p className="overline">{t("LIVE DATABASE SUMMARY")}</p><strong>{report.data.reportingPeriod}</strong><span>{t("Updated ")}{formatDate(report.data.generatedAt)}</span></div><span className="verified-flag">{t("Source-backed figures")}</span></div>
      <div className="report-kpis"><div><strong>{report.data.ideasSubmitted.toLocaleString(getIntlLocale())}</strong><span>{t("Ideas submitted in period")}</span></div><div><strong>{report.data.ideas.toLocaleString(getIntlLocale())}</strong><span>{t("Ideas published in period")}</span></div><div><strong>{report.data.ideasWithAttention.toLocaleString(getIntlLocale())}</strong><span>{t("Ideas receiving public attention")}</span></div><div><strong>{report.data.supporters.toLocaleString(getIntlLocale())}</strong><span>{t("Support records in period")}</span></div><div><strong>{report.data.verifiedLegislativeConnections.toLocaleString(getIntlLocale())}</strong><span>{t("Verified legislative links in period")}</span></div><div><strong>{report.data.verifiedMilestones.toLocaleString(getIntlLocale())}</strong><span>{t("Verified milestones in period")}</span></div><div><strong>{report.data.enactedIdeas.toLocaleString(getIntlLocale())}</strong><span>{t("Ideas recorded as enacted in period")}</span></div><div><strong>{report.data.unresolvedIdeas.toLocaleString(getIntlLocale())}</strong><span>{t("Currently unresolved published ideas")}</span></div></div>
      <div className="report-columns"><section className="report-panel"><h2>{t("By category")}</h2>{report.data.byCategory.length ? report.data.byCategory.map((row) => <div className="report-row" key={row.category}><span>{categoryLabels[row.category] ?? label(row.category)}</span><strong>{row.count}</strong></div>) : <EmptyState title={t("No published category data")} />}</section><section className="report-panel"><h2>{t("By recorded stage")}</h2>{report.data.byStatus.length ? report.data.byStatus.map((row) => <div className="report-row" key={row.status}><span>{ideaStatuses[row.status] ?? label(row.status)}</span><strong>{row.count}</strong></div>) : <EmptyState title={t("No published stage data")} />}</section></div>
      <p className="report-footnote">{t("“Public attention” means at least one support, visible comment or verified legislative connection in the period. “Unresolved” is a current snapshot of published ideas not marked enacted, rejected, withdrawn or closed. These counts are not a measure of a representative’s effectiveness. Popularity, expressions of interest, formal parliamentary action and enactment remain distinct.")}</p>
    </>}
    <section className="county-participation" aria-labelledby="county-participation-heading">
      <div><p className="overline">{t("AGGREGATED PUBLIC RECORD")}</p><h2 id="county-participation-heading">{t("Published ideas by county")}</h2><p>{t("Counts include published proposals only. Counties with fewer than five published ideas are omitted to reduce the risk of identifying individual contributors.")}</p></div>
      {countyParticipation.isLoading && <Loading text={t("Loading county totals…")} />}
      {countyParticipation.isError && <ApiNotice error={countyParticipation.error} />}
      {countyParticipation.data?.counties.length ? <ol>{(() => {
        const max = Math.max(...countyParticipation.data.counties.map((row) => row.count));
        return countyParticipation.data.counties.map((row) => <li key={row.county}><span>{row.county}</span><div className="county-activity-track" role="progressbar" aria-label={`${row.count} published ideas in ${row.county}`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={row.count}><i style={{ width: `${Math.max(4, row.count / max * 100)}%` }} /></div><strong>{row.count}</strong></li>);
      })()}</ol> : countyParticipation.data && <EmptyState title={t("No counties meet the display threshold")}>{t("More published ideas are needed before county totals are shown.")}</EmptyState>}
    </section>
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
  const questionExamples = [
    { label: "Public participation", question: "What does the Constitution say about public participation?" },
    { label: "Bills and law-making", question: "What are the usual stages a bill goes through in Parliament?" },
    { label: "Finding official records", question: "Where can I check the official text of a Kenyan law?" },
  ];
  return <div className="content-width page-shell">
    <section className="law-assistant-hero">
      <div><p className="overline">{t("KENYAN LAW ASSISTANT · SOURCE FIRST")}</p><h1>{t("Explore Kenyan law with evidence.")}</h1><p>{t("Ask general questions about the Constitution, legislation and parliamentary records. Responses use staff-verified source excerpts and link to citations where available.")}</p></div>
      <div className="law-assistant-source-count"><span>{t("VERIFIED SOURCE LIBRARY")}</span><strong>{status.isLoading ? t("…") : status.data?.verifiedSources ?? "—"}</strong><small>{t("reviewed documents available")}</small></div>
    </section>
    {status.isError && <ApiNotice error={status.error} />}
    {status.data && !status.data.providerConfigured && <div className="notice notice-info"><strong>{status.data.provider === "ollama" ? t("Local model unavailable") : t("AI provider not configured")}</strong><span>{status.data.provider === "ollama" ? `Start Ollama and pull ${status.data.model} on the application server to enable answers.` : t("Set the server-side OPENAI_API_KEY to enable answers. The key is never sent to the browser.")}</span></div>}
    {status.data && status.data.verifiedSources === 0 && <div className="notice notice-info"><strong>{t("No verified law sources are indexed")}</strong><span>{t("Import substantive legal text from Kenya Law, Parliament, or the Kenya Law Reform Commission. It becomes available to the assistant only after an authorized reviewer verifies the text and citation.")}</span>{user && ["super_admin", "platform_admin", "researcher"].includes(user.role) && <Link className="inline-link" to="/admin/legal-sources">{t("Manage legal sources →")}</Link>}{user && ["super_admin", "platform_admin", "verification_officer"].includes(user.role) && <Link className="inline-link" to="/admin/verification">{t("Review sources for verification →")}</Link>}</div>}
    <div className="law-assistant-workspace">
      <section className="assistant-card" aria-labelledby="law-question-title">
        <div className="assistant-card-heading"><div><p className="overline">{t("ASK A QUESTION")}</p><h2 id="law-question-title">{t("What would you like to understand?")}</h2><p>{t("Keep it general and check the cited sources for the full context.")}</p></div><span aria-hidden="true">{t("01")}</span></div>
        <div className="assistant-examples" aria-label={t("Example questions")}>{questionExamples.map((example) => <button key={example.label} type="button" onClick={() => setQuestion(example.question)}>{example.label}</button>)}</div>
        <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); ask.mutate(); }}>
          <Field label={t("Your legal information question")}><textarea value={question} onChange={(event) => setQuestion(event.target.value)} minLength={8} maxLength={2000} rows={5} placeholder={t("For example: What does the Constitution say about public participation in law-making?")} required /></Field>
          <label className="toggle-row assistant-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>{t("I understand my question will be processed by ")}{providerLabel} {t("to generate an answer. I will not include names, account details or other sensitive personal information.")}</span></label>
          <button className="button button-red" disabled={!isReady || !consent || ask.isPending}>{ask.isPending ? t("Checking verified sources…") : t("Ask about Kenyan law")} <span aria-hidden="true">{t("→")}</span></button>
        </form>
        {ask.isError && <ApiNotice error={ask.error} />}
        {ask.data && <article className="assistant-answer"><p className="overline">{t("INFORMATIONAL RESPONSE")}</p><p className="assistant-answer-text">{ask.data.answer}</p>{ask.data.citations.length > 0 && <div className="assistant-citations"><strong>{t("Sources cited")}</strong>{ask.data.citations.map((source) => <a key={source.ref} href={source.url} target="_blank" rel="noreferrer">{t("[")}{source.ref}{t("] ")}{source.citation} {t("· ")}{source.referenceLabel} {t("↗")}</a>)}</div>}<p className="report-footnote">{ask.data.disclaimer}</p></article>}
      </section>
      <aside className="law-assistant-guide">
        <p className="overline">{t("HOW IT WORKS")}</p><h2>{t("Evidence before answers.")}</h2>
        <ol><li><span>{t("1")}</span><div><strong>{t("Ask a general question")}</strong><p>{t("Do not include names or sensitive personal details.")}</p></div></li><li><span>{t("2")}</span><div><strong>{t("Search reviewed sources")}</strong><p>{t("The assistant can use only source text that an authorized reviewer has verified.")}</p></div></li><li><span>{t("3")}</span><div><strong>{t("Check the citations")}</strong><p>{t("Open the linked material and confirm the wording and current version.")}</p></div></li></ol>
        <p className="law-assistant-guide-note">{t("This tool provides general legal information, not legal advice.")}</p>
      </aside>
    </div>
    <section className="assistant-sources">
      <div className="assistant-sources-heading"><div><p className="overline">{t("VERIFIED KNOWLEDGE BASE")}</p><h2>{t("Sources available to the assistant")}</h2><p>{t("These documents are checked before their text can be used to answer questions.")}</p></div><span>{sources.data?.sources.length ?? 0} {t("sources")}</span></div>
      {sources.isLoading && <Loading />}
      {sources.isError && <ApiNotice error={sources.error} />}
      {sources.data?.sources.length ? <div className="assistant-source-grid">{sources.data.sources.map((source) => <article className="assistant-source-card" key={source.id}><p className="overline">{label(source.sourceType)}{source.publicationDate ? ` · ${formatDate(source.publicationDate)}` : ""}</p><h3>{source.citation}</h3><p>{source.title}</p><a href={source.sourceUrl} target="_blank" rel="noreferrer">{t("Open official source ")}<span aria-hidden="true">{t("↗")}</span></a></article>)}</div> : sources.data && <EmptyState title={t("No verified source documents yet")}>{t("The assistant will not guess when no verified source text is available.")}</EmptyState>}
    </section>
    <p className="report-footnote law-assistant-privacy-note">{t("The platform does not save questions or answers. Questions are processed by ")}{providerLabel}{t("; local Ollama requests stay on the configured application server and are not sent to OpenAI. This tool may be incomplete or mistaken. Check linked official sources and consult a qualified Kenyan advocate for advice about a specific situation.")}</p>
  </div>;
}

function ProcessPage() {
  const steps = [
    ["01", "Define the issue and the change you want", "Explain who is affected, where the problem occurs, what should change and why. Add evidence and distinguish facts, personal experience and proposed solutions."],
    ["02", "Submit a proposal for platform review", "A moderator reviews submissions for clarity, relevance, safety and compliance. Drafts remain private until submitted; publication here is not a formal petition or submission to Parliament."],
    ["03", "Invite public discussion", "If approved and published, people can support the proposal and join moderated discussion. Support indicates interest on this platform; it is not a vote, public-participation submission or parliamentary endorsement."],
    ["04", "Choose an appropriate official channel", "Depending on the issue and any open notice, you may send comments to a consultation, contact a representative or committee, or follow the House's formal petition procedure. Check current official requirements and deadlines."],
    ["05", "Record any response with its source", "A meeting, letter or public statement can be recorded as engagement when it is attributable and dated. It does not by itself mean a question, motion or bill has been formally introduced."],
    ["06", "Follow formal steps separately", "A petition, committee inquiry or bill has its own official process. The tracker links a proposal to these events only when there is evidence supporting that specific connection."],
    ["07", "Check the decision and what follows", "Record whether a proposal progressed, changed, stalled, was rejected or became law. A bill's passage, assent, publication and commencement are distinct details; check the official record for the actual outcome."],
  ];
  return <div className="content-width page-shell">
    <PageHeader overline={t("UNDERSTAND THE PROCESS")} title={t("From a community concern to a public record.")} description={t("See what you can do, which formal routes may apply and how to tell the difference between public interest and parliamentary action. The platform helps track evidence; it does not file petitions or guarantee consideration.")} />
    <div className="process-layout"><ol className="process-steps">{steps.map(([number, title, copy]) => <li key={number}><span>{number}</span><div><h2>{title}</h2><p>{copy}</p></div></li>)}</ol><aside className="process-aside"><p className="overline">{t("KEEP THE RECORD HONEST")}</p><h2>{t("Evidence matters more than a count.")}</h2><p>{t("Support totals show participation on this platform. They do not prove a representative has taken up an issue, a House has acted, or a law has been enacted.")}</p><div className="process-key"><span className="key-reported" />{t("Community-reported update")}</div><div className="process-key"><span className="key-verified" />{t("Verified official record")}</div><Link className="inline-link" to="/tracker">{t("Open the tracker →")}</Link></aside></div>
    <section className="process-detail-section">
      <div className="process-section-heading"><p className="overline">{t("POSSIBLE FORMAL ROUTES")}</p><h2>{t("Choose the channel that fits.")}</h2><p>{t("Use the institution's current notice or procedure. Requirements and deadlines can differ by House, committee and type of process.")}</p></div>
      <div className="process-route-grid">
        <article className="process-route-card"><p className="overline">{t("WHEN A NOTICE IS OPEN")}</p><h3>{t("Submit to a consultation")}</h3><p>{t("Parliamentary committees and public bodies may invite written comments or hold hearings on a bill, inquiry or policy issue.")}</p><ul><li>{t("Read the notice for the topic, eligibility, format and deadline.")}</li><li>{t("Address the questions asked and send your submission using the stated official channel.")}</li><li>{t("Keep a copy and any acknowledgement; an invitation to comment is not a promise that a recommendation will be adopted.")}</li></ul></article>
        <article className="process-route-card"><p className="overline">{t("A FORMAL REQUEST")}</p><h3>{t("Make a petition")}</h3><p>{t("A petition is a formal request considered under the relevant House's procedures, not simply a proposal posted online.")}</p><ul><li>{t("Check the current petition guidance and required format for the appropriate House.")}</li><li>{t("Confirm where and how the petition must be lodged, and whether supporting information is required.")}</li><li>{t("Use the official submission route and retain proof of receipt.")}</li></ul></article>
        <article className="process-route-card"><p className="overline">{t("DIRECT ADVOCACY")}</p><h3>{t("Contact a representative or committee")}</h3><p>{t("Share a concise explanation, supporting evidence and a specific request with the relevant elected representative or committee.")}</p><ul><li>{t("Identify the right level of government and office for the issue.")}</li><li>{t("Ask what follow-up is possible and whether there is an official record or reference.")}</li><li>{t("Record replies accurately; contact alone is not a motion, bill or formal House decision.")}</li></ul></article>
        <article className="process-route-card"><p className="overline">{t("FOLLOW A BILL")}</p><h3>{t("Track legislation and amendments")}</h3><p>{t("If a related bill exists, follow its official title, number, sponsor, House and published documents rather than relying on summaries alone.")}</p><ul><li>{t("Compare the bill text and amendments as they change.")}</li><li>{t("Check committee notices and opportunities for public input.")}</li><li>{t("Verify passage, assent, publication and commencement from official records.")}</li></ul></article>
      </div>
    </section>
    <section className="process-detail-section">
      <div className="process-section-heading"><p className="overline">{t("A TYPICAL BILL PATHWAY")}</p><h2>{t("Follow each stage, not just the headline.")}</h2><p>{t("The exact route varies with the kind of bill, the House handling it and constitutional requirements. Treat this as a guide to common stages, not a timetable.")}</p></div>
      <ol className="process-bill-path">
        <li><span>{t("01")}</span><strong>{t("Publication and introduction")}</strong><p>{t("A bill is published and formally introduced in the relevant House.")}</p></li>
        <li><span>{t("02")}</span><strong>{t("Committee scrutiny")}</strong><p>{t("A committee may examine the bill and invite public views before reporting.")}</p></li>
        <li><span>{t("03")}</span><strong>{t("Debate and amendments")}</strong><p>{t("Members debate the bill and may propose changes during consideration.")}</p></li>
        <li><span>{t("04")}</span><strong>{t("House decisions")}</strong><p>{t("The House votes. Another House may also consider it where the Constitution requires.")}</p></li>
        <li><span>{t("05")}</span><strong>{t("Assent and publication")}</strong><p>{t("After the required steps, check for assent, publication and the law's commencement date.")}</p></li>
      </ol>
    </section>
    <section className="process-detail-section process-preparation">
      <div className="process-section-heading"><p className="overline">{t("BEFORE YOU SEND A SUBMISSION")}</p><h2>{t("Make your case clear and useful.")}</h2></div>
      <ul className="process-prep-grid">
        <li><strong>{t("Describe the problem.")}</strong> {t("Name the people and places affected, and explain what is happening.")}</li>
        <li><strong>{t("Make a specific request.")}</strong> {t("State the change or action you want and who has authority to take it.")}</li>
        <li><strong>{t("Support your claims.")}</strong> {t("Link reliable evidence and clearly label personal experience or estimates.")}</li>
        <li><strong>{t("Follow the instructions.")}</strong> {t("Check the current deadline, format and privacy guidance; avoid publishing sensitive personal details.")}</li>
      </ul>
    </section>
    <section className="education-panel"><p className="overline">{t("OFFICIAL SOURCES")}</p><h2>{t("Confirm the current rules and records.")}</h2><p>{t("Procedures, notices and bill documents can change. Use official parliamentary material and authoritative legal publications to confirm deadlines, requirements, bill text, decisions and whether a law is in force. This guide is general information, not legal advice.")}</p><div className="official-links"><a href="https://www.parliament.go.ke/" target="_blank" rel="noreferrer">{t("Parliament of Kenya ↗")}</a><a href="https://new.kenyalaw.org/" target="_blank" rel="noreferrer">{t("Kenya Law ↗")}</a></div></section>
  </div>;
}

function AboutPage() {
  return <div className="content-width page-shell">
    <PageHeader overline={t("ABOUT THE PLATFORM")} title={t("A public-interest record for citizen ideas.")} description={t("Ideas to Parliament is an independent, non-partisan civic platform that helps people bring community priorities into public discussion and follow the evidence when related parliamentary action is recorded.")} />
    <div className="about-grid">
      <section>
        <h2>{t("Our purpose")}</h2>
        <p>{t("People across Kenya experience problems and develop practical ideas for addressing them. Ideas to Parliament gives those proposals a clear place to be explained, discussed and followed. The aim is to make the journey from a citizen's idea to any documented public or parliamentary response easier to understand.")}</p>
        <p>{t("The platform keeps community participation separate from formal government processes. It can organise a public proposal and record a verified connection to an official source; it cannot file a petition, compel a response or guarantee that a proposal will be adopted.")}</p>
        <h2>{t("How participation works")}</h2>
        <ol className="principle-list about-journey">
          <li><strong>{t("Draft and explain:")}</strong> {t("describe the issue, the people affected, a possible solution and why it matters. Drafts are private to the account.")}</li>
          <li><strong>{t("Review:")}</strong> {t("a moderator may review a submission for clarity, relevance, safety and compliance before publication.")}</li>
          <li><strong>{t("Discuss and support:")}</strong> {t("people can support published ideas, save them privately and take part in moderated comments.")}</li>
          <li><strong>{t("Record developments:")}</strong> {t("staff can add reported milestones, consultations and legislative records with links to supporting evidence.")}</li>
          <li><strong>{t("Verify and follow:")}</strong> {t("a designated reviewer checks evidence before an item is marked verified. The tracker shows what is known and what remains unverified.")}</li>
        </ol>
        <h2>{t("What progress means")}</h2>
        <p>{t("A support count is a measure of platform participation, not a vote, public mandate or endorsement. A legislator's interest is not the same as a formal parliamentary action. Motions, bills, committee steps and enacted laws are shown as separate stages, with sources linked wherever available.")}</p>
        <h2>{t("Our principles")}</h2>
        <ul className="principle-list">
          <li>{t("Non-partisan participation regardless of party, county or constituency.")}</li>
          <li>{t("Clear distinctions between community reports and verified official records.")}</li>
          <li>{t("Corrections and evidence are valued more than unsupported claims.")}</li>
          <li>{t("Respectful discussion and responsible handling of personal information.")}</li>
        </ul>
      </section>
      <aside>
        <p className="overline">{t("INDEPENDENCE & LIMITS")}</p>
        <h2>{t("Transparency without false claims.")}</h2>
        <p>{t("Ideas to Parliament is not owned by Parliament and is not an official government service. Unless an official partnership is expressly announced, the platform does not speak for Parliament, a legislator or a public institution.")}</p>
        <p>{t("Official records and the relevant institution remain authoritative. Always check linked sources for current dates, deadlines and formal submission requirements.")}</p>
        <Link className="inline-link" to="/understand-the-process">{t("Read how tracking works →")}</Link>
        <h2>{t("Who is behind it?")}</h2>
        <p>{t("The project is being developed under Litoh Technologies as an independent civic technology initiative. The concept was inspired by a public suggestion to connect citizen ideas with legislative tracking, and has been developed into a platform for proposals, discussion and evidence-based follow-up.")}</p>
        <a className="inline-link" href="https://www.litohtechnologies.co.ke" target="_blank" rel="noreferrer">{t("Learn about Litoh Technologies ↗")}</a>
        <h2>{t("Take part")}</h2>
        <p>{t("Explore current proposals, contribute constructively and use official sources to confirm important information.")}</p>
        <Link className="inline-link" to="/contact">{t("Contact the platform team →")}</Link>
      </aside>
    </div>
    <div className="about-detail-grid">
      <article className="about-detail-card">
        <p className="overline">{t("PUBLIC PARTICIPATION")}</p>
        <h2>{t("More than an idea box")}</h2>
        <p>{t("People can save unfinished drafts, submit ideas for review, discuss published proposals, follow selected consultations and keep a private list of saved ideas. Email and account details are not part of a public proposal page.")}</p>
      </article>
      <article className="about-detail-card">
        <p className="overline">{t("EVIDENCE & VERIFICATION")}</p>
        <h2>{t("Show the source")}</h2>
        <p>{t("Legislative milestones and consultation notices should point to official records. A staff verification label means a reviewer checked the supporting source; it does not mean the platform guarantees every detail or predicts an outcome.")}</p>
      </article>
      <article className="about-detail-card">
        <p className="overline">{t("CIVIC EDUCATION")}</p>
        <h2>{t("Understand the process")}</h2>
        <p>{t("The platform explains how public support, legislator engagement, parliamentary action and enacted law differ. It offers general information and links to authoritative sources, not legal advice or a replacement for official channels.")}</p>
      </article>
    </div>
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
    <PageHeader overline={t("CONTACT & PARTNERSHIPS")} title={t("Get in touch.")} description={t("Use this form for general, media, partnership or technical enquiries. Do not include sensitive personal information.")} />
    <div className="contact-layout"><section>{sent ? <div className="notice notice-success"><strong>{t("Message received.")}</strong><span>{t("Thank you. The platform team will review your enquiry.")}</span></div> : <>
      {error && <div className="notice notice-error">{error}</div>}
      <form className="contact-form" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}><Field label={t("Name")}><input value={form.name} onChange={update("name")} required /></Field><Field label={t("Email")}><input type="email" value={form.email} onChange={update("email")} required /></Field><Field label={t("Enquiry type")}><select value={form.enquiryType} onChange={update("enquiryType")}><option value="general">{t("General")}</option><option value="media">{t("Media")}</option><option value="partnership">{t("Partnership")}</option><option value="technical">{t("Technical support")}</option></select></Field><Field label={t("Message")}><textarea value={form.message} onChange={update("message")} rows={5} minLength={10} maxLength={5000} required /></Field><button className="button button-red" disabled={mutation.isPending}>{mutation.isPending ? t("Sending…") : t("Send message")}</button></form>
    </>}</section><aside className="contact-aside"><p className="overline">{t("WORK WITH US")}</p><h2>{t("For organisations building public participation.")}</h2><p>{t("We welcome conversations with civil society organisations, researchers, universities, media organisations and civic education initiatives.")}</p><p>{t("Messages are stored for review by the platform team. Contact details are not published.")}</p></aside></div>
  </div>;
}

function DashboardPage({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const dashboard = useQuery({
    queryKey: ["account-dashboard"],
    queryFn: () => api<{ ideas: Idea[]; supportedIdeas: number; unreadNotifications: number; recentNotifications: Array<{ id: string; title: string; body: string; createdAt: string; readAt: string | null }> }>("/account/dashboard"),
    enabled: user?.role === "citizen",
  });
  const savedIdeas = useQuery({
    queryKey: ["saved-ideas"],
    queryFn: () => api<{ ideas: Idea[] }>("/ideas/saved"),
    enabled: user?.role === "citizen",
  });
  if (!user) return <div className="content-width page-shell"><PageHeader overline={t("YOUR ACCOUNT")} title={t("Sign in to view your dashboard.")} description={t("Track proposals you submitted, participation and notifications.")} /><Link className="button button-red" to="/signin">{t("Sign in")}</Link></div>;
  if (user.role !== "citizen") return <Navigate to="/admin" replace />;
  return <div className="content-width page-shell">
    <PageHeader overline={t("CITIZEN DASHBOARD")} title={`Hello, ${user.publicName || user.fullName.split(" ")[0]}.`} description={t("Follow your submissions, read updates and manage your contribution.")} action={<Link className="button button-red" to="/ideas/new">{t("Submit an idea")}</Link>} />
    {dashboard.isLoading && <Loading />}
    {dashboard.isError && <ApiNotice error={dashboard.error} />}
    {dashboard.data && <>
      <div className="profile-stats"><div><strong>{dashboard.data.ideas.length}</strong><span>{t("Ideas submitted")}</span></div><div><strong>{dashboard.data.supportedIdeas}</strong><span>{t("Ideas supported")}</span></div><div><strong>{dashboard.data.unreadNotifications}</strong><span>{t("Unread updates")}</span></div></div>
      <div className="dashboard-columns"><section><h2>{t("Your submissions")}</h2>{dashboard.data.ideas.length ? dashboard.data.ideas.map((idea) => <article className="simple-record" key={idea.id}><Link to={idea.publishedAt ? `/ideas/${idea.slug}` : `/tracker?code=${encodeURIComponent(idea.trackingCode)}`}>{idea.title}</Link><p>{idea.trackingCode} {t("· ")}{ideaStatuses[idea.status] ?? label(idea.status)}</p><small>{t("Submitted ")}{formatDate(idea.createdAt)}</small></article>) : <EmptyState title={t("No submissions yet")}>{t("Share your first proposal to start following its progress.")}</EmptyState>}</section><section><h2>{t("Recent notifications")}</h2>{dashboard.data.recentNotifications.length ? dashboard.data.recentNotifications.map((notice) => <article className="simple-record" key={notice.id}><strong>{notice.title}</strong><p>{notice.body}</p><small>{formatDate(notice.createdAt)} {notice.readAt ? t("· Read") : t("· Unread")}</small></article>) : <EmptyState title={t("No notifications yet")}>{t("We’ll show verified updates and account notices here.")}</EmptyState>}<button className="button button-outline" onClick={() => navigate("/account/settings")}>{t("Account & notification settings")}</button></section></div>
      <section className="dashboard-saved-ideas"><h2>{t("Saved ideas")}</h2>{savedIdeas.isLoading && <Loading text={t("Loading your saved ideas…")} />}{savedIdeas.isError && <ApiNotice error={savedIdeas.error} />}{savedIdeas.data?.ideas.length ? savedIdeas.data.ideas.map((idea) => <article className="simple-record" key={idea.id}><Link to={`/ideas/${idea.slug}`}>{idea.title}</Link><p>{idea.county} {t("County · ")}{ideaStatuses[idea.status] ?? label(idea.status)}</p><small>{Number(idea.supportCount ?? 0).toLocaleString(getIntlLocale())} {t("supporters")}</small></article>) : savedIdeas.data && <EmptyState title={t("No saved ideas yet")}>{t("Use “Save idea” on a proposal to keep it on this private list.")}</EmptyState>}</section>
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
  if (!user) return <div className="content-width page-shell"><PageHeader overline={t("ACCOUNT SETTINGS")} title={t("Sign in to manage your account.")} description={t("Account and privacy settings require authentication.")} /><Link className="button button-red" to="/signin">{t("Sign in")}</Link></div>;
  return <div className="content-width page-shell"><PageHeader overline={t("ACCOUNT SETTINGS")} title={t("Your data and preferences.")} description={t("Manage optional notifications or request an export of your personal account data.")} />
    <div className="settings-card"><h2>{t("Notifications")}</h2>{prefsQuery.isError && <ApiNotice error={prefsQuery.error} />}<label className="toggle-row"><input type="checkbox" checked={preferences.inAppUpdates} onChange={(event) => setPreferences((value) => ({ ...value, inAppUpdates: event.target.checked }))} /><span><strong>{t("In-app updates")}</strong><small>{t("Verified milestones, moderation updates and account notices.")}</small></span></label><label className="toggle-row"><input type="checkbox" checked={preferences.emailUpdates} onChange={(event) => setPreferences((value) => ({ ...value, emailUpdates: event.target.checked }))} /><span><strong>{t("Email updates")}</strong><small>{t("Optional email notifications when email delivery is configured.")}</small></span></label><button className="button button-navy" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? t("Saving…") : t("Save preferences")}</button>{message && <p role="status">{message}</p>}</div>
    <div className="settings-card"><h2>{t("Download your data")}</h2><p>{t("Export your profile, submissions, comments and support records as JSON.")}</p><a className="button button-outline" href="/api/account/export">{t("Download account data")}</a></div>
    <div className="settings-card danger-zone"><h2>{t("Delete your account")}</h2><p>{t("Personal profile details will be anonymised and your support records removed. Public proposals and discussions may remain attributed to “Deleted user” to preserve the public record. This cannot be undone.")}</p>{deleteMessage && <div className="notice notice-error">{deleteMessage}</div>}<form onSubmit={(event) => { event.preventDefault(); if (window.confirm("Delete your account and anonymise your profile?")) remove.mutate(); }}><Field label={t("Confirm your password")}><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field><button className="button button-danger" disabled={remove.isPending}>{remove.isPending ? t("Deleting…") : t("Delete my account")}</button></form></div>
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
  if (!user) return <div className="content-width page-shell"><PageHeader overline={t("ADMINISTRATION")} title={t("Sign in to continue.")} description={t("Your staff session is not available. Sign in with an active staff account to access the administration dashboard.")} /><Link className="button button-red" to="/signin?next=%2Fadmin">{t("Sign in to admin dashboard")}</Link></div>;
  if (!staffRole) return <div className="content-width page-shell"><PageHeader overline={t("ADMINISTRATION")} title={t("Staff access required.")} description={t("This route is protected by server-side role checks. A hidden button is not a permission boundary.")} /><Link className="button button-outline" to="/">{t("Return home")}</Link></div>;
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
    <PageHeader overline={t("PLATFORM OVERVIEW")} title={t("Admin dashboard")} description={t("A clear view of citizen proposals, review activity and verified public records.")} />
    {overview.isError && <ApiNotice error={overview.error} />}
    {overview.isLoading && <Loading />}
    {overview.data && <div className="admin-metric-grid">{overviewMetrics.map((metric) => <article className="admin-metric-card" key={metric.key}>
      <div className="admin-metric-heading"><span>{metric.title}</span><AdminNavIcon name={metric.icon} /></div>
      <strong>{(overview.data[metric.key] ?? 0).toLocaleString(getIntlLocale())}</strong>
      <small>{metric.detail}</small>
    </article>)}</div>}
    <div className="admin-dashboard-grid">
      {canModerateIdeas && <section className="admin-queue admin-dashboard-panel"><div className="admin-panel-heading"><div><p className="overline">{t("CITIZEN PROPOSALS")}</p><h2>{t("Submissions awaiting review")}</h2><p>{t("Review incoming proposals and record a clear decision.")}</p></div><span className="admin-panel-mark"><AdminNavIcon name="review" /></span></div>
        {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}
        {queue.isLoading && <Loading />}
        {queue.isError && <ApiNotice error={queue.error} />}
        {queue.data?.submissions.length ? queue.data.submissions.map((idea) => <article className="queue-item" key={idea.id}><div><span className="idea-code">{idea.trackingCode} {t("· ")}{idea.county} {t("· ")}{categoryLabels[idea.category] ?? label(idea.category)}</span><h3>{idea.title}</h3><p>{idea.problem}</p><small>{t("Submitted by ")}{idea.authorName} {t("· ")}{idea.authorEmail} {t("· ")}{formatDate(idea.createdAt)}</small><p className="queue-proposal"><strong>{t("Proposed solution:")}</strong> {idea.solution}</p></div><div className="queue-actions"><button className="button button-red button-small" onClick={() => review.mutate({ id: idea.id, status: "open_for_support", reason: "Approved and published after moderation review." })} disabled={review.isPending}>{t("Approve & publish")}</button><button className="button button-outline button-small" onClick={() => { const reason = window.prompt("Explain what changes are needed:"); if (reason?.trim()) review.mutate({ id: idea.id, status: "under_review", reason: reason.trim() }); }} disabled={review.isPending}>{t("Request changes")}</button><button className="button button-danger button-small" onClick={() => { const reason = window.prompt("Provide a reason for rejection:"); if (reason?.trim()) review.mutate({ id: idea.id, status: "rejected", reason: reason.trim() }); }} disabled={review.isPending}>{t("Reject")}</button></div></article>) : queue.data && <EmptyState title={t("No submissions awaiting review")}>{t("New submissions will appear after email verification.")}</EmptyState>}
      </section>}
      <aside className="admin-dashboard-aside">
        <section className="admin-dashboard-panel admin-quick-actions"><div className="admin-panel-heading"><div><p className="overline">{t("WORKSPACE")}</p><h2>{t("Quick actions")}</h2></div></div>
          {shortcuts.length ? <div className="admin-shortcut-list">{shortcuts.map((shortcut) => <Link to={shortcut.to} key={shortcut.to}><AdminNavIcon name={shortcut.icon} /><span>{shortcut.title}</span><span className="admin-shortcut-arrow" aria-hidden="true">{t("→")}</span></Link>)}</div> : <p className="admin-panel-copy">{t("Your assigned review queues are available in the left navigation.")}</p>}
        </section>
        {overview.data && <section className="admin-dashboard-panel admin-activity-panel"><div className="admin-panel-heading"><div><p className="overline">{t("PUBLIC RECORD")}</p><h2>{t("Platform activity")}</h2></div></div>
          <div className="admin-activity-list">{activityMetrics.map((metric) => <div key={metric.key}><span className="admin-activity-icon"><AdminNavIcon name={metric.icon} /></span><span>{metric.title}</span><strong>{(overview.data[metric.key] ?? 0).toLocaleString(getIntlLocale())}</strong></div>)}</div>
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
    <PageHeader overline={t("ADMINISTRATION")} title={label(kind)} description={t("Staff actions are permission-checked and recorded for accountability.")} />
    {query.isLoading && <Loading />}
    {query.isError && <ApiNotice error={query.error} />}
    {verify.isError && <ApiNotice error={verify.error} />}
    {kind === "audit-log" && records("auditLog").map((entry, index) => <article className="settings-card" key={String(entry.id ?? index)}><strong>{String(entry.action)}</strong><p>{String(entry.entityType)} {t("· ")}{String(entry.entityId ?? "—")} {t("· ")}{formatDate(String(entry.createdAt))}</p><small>{JSON.stringify(entry.metadata)}</small></article>)}
    {kind === "reports" && <>{updateReport.isError && <ApiNotice error={updateReport.error} />}{records("reports").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.targetType)} {t("report")}</strong><p>{t("Target: ")}{String(entry.targetId)} {t("· ")}{String(entry.reason)}</p><p>{String(entry.description ?? "")}</p><div className="queue-actions"><button className="button button-outline button-small" disabled={updateReport.isPending} onClick={() => updateReport.mutate({ id: String(entry.id), body: { status: "dismissed", moderationAction: "none", reason: "Reviewed by a moderator; no action required." } })}>{t("Dismiss report")}</button><button className="button button-danger button-small" disabled={updateReport.isPending} onClick={() => { const reason = window.prompt("Explain why this content is being hidden:"); if (reason?.trim()) updateReport.mutate({ id: String(entry.id), body: { status: "resolved", moderationAction: "hide", reason: reason.trim() } }); }}>{t("Resolve & hide content")}</button></div></article>)}</>}
    {kind === "verification queue" && (["actions", "milestones", "evidence", "links", "legislators", "committees", "legalSources"] as const).map((group) => <section className="admin-queue" key={group}><h2>{label(group)}</h2>{records(group).map((entry) => {
      const type = group === "actions" ? "action" : group === "milestones" ? "milestone" : group === "evidence" ? "evidence" : group === "links" ? "link" : group === "legislators" ? "legislator" : group === "committees" ? "committee" : "legalSource";
      const title = String(entry.title ?? entry.actionTitle ?? "Untitled record");
      const source = String(entry.officialDocumentUrl ?? entry.officialProfileUrl ?? entry.officialUrl ?? entry.sourceUrl ?? entry.hansardUrl ?? entry.kenyaLawUrl ?? "");
      const description = entry.evidenceSummary
        ? `${String(entry.ideaTitle)} → ${String(entry.actionTitle)}: ${String(entry.evidenceSummary)}`
        : String(entry.ideaTitle ?? entry.citation ?? entry.referenceNumber ?? entry.position ?? entry.chamber ?? entry.description ?? "");
      return <article className="queue-item" key={String(entry.id)}><div><h3>{title}</h3><p>{description}</p>{source && <a href={source} target="_blank" rel="noreferrer">{t("Review supporting source ↗")}</a>}</div>{canVerifyRecords && <button className="button button-red button-small" disabled={verify.isPending} onClick={() => verify.mutate({ type, id: String(entry.id), ideaId: String(entry.ideaId ?? "") })}>{t("Verify record")}</button>}</article>;
    })}{records(group).length === 0 && <p>{t("No records awaiting verification.")}</p>}</section>)}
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
    }}><h2>{t("Add legislator record")}</h2><Field label={t("Full name")}><input name="fullName" required minLength={3} /></Field><Field label={t("Position")}><input name="position" required placeholder={t("Member of Parliament")} /></Field><Field label={t("Chamber")}><input name="chamber" required placeholder={t("National Assembly, Senate or County Assembly")} /></Field><Field label={t("Constituency")}><input name="constituency" /></Field><Field label={t("Ward (for MCA)")}><input name="ward" /></Field><Field label={t("County")}><input name="county" /></Field><Field label={t("Office location (if officially listed)")}><input name="officeLocation" /></Field><Field label={t("Party")}><input name="party" /></Field><Field label={t("Official profile URL")}><input name="officialProfileUrl" type="url" /></Field><label className="toggle-row"><input name="isPublished" type="checkbox" /><span>{t("Publish immediately")}</span></label><button className="button button-red" disabled={createRecord.isPending}>{t("Add record")}</button>{formMessage && <p role="status">{formMessage}</p>}</form>{records("legislators").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.fullName)}</strong><p>{String(entry.position)} {t("· ")}{String(entry.ward)} {t("· ")}{String(entry.constituency)} {t("· ")}{String(entry.county)} {t("· ")}{String(entry.party)} {t("· ")}{String(entry.verification)}</p></article>)}</>}
    {kind === "committees" && records("committees").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.name)}</strong><p>{String(entry.chamber)} {t("· ")}{String(entry.verification)}</p></article>)}
    {kind === "committees" && <form className="settings-card" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      createRecord.mutate({ name: String(data.get("name")), chamber: String(data.get("chamber")), officialUrl: String(data.get("officialUrl")) || undefined });
      event.currentTarget.reset();
    }}><h2>{t("Add a committee")}</h2><Field label={t("Committee name")}><input name="name" required minLength={3} /></Field><Field label={t("Chamber")}><input name="chamber" required minLength={2} /></Field><Field label={t("Official source URL")}><input name="officialUrl" type="url" /></Field><button className="button button-red" disabled={createRecord.isPending}>{t("Add committee")}</button>{formMessage && <p role="status">{formMessage}</p>}</form>}
    {kind === "legal-sources" && <>{records("sources").map((source) => <article className="settings-card" key={String(source.id)}><strong>{String(source.citation)}</strong><p>{String(source.title)} {t("· ")}{label(String(source.sourceType))} {t("· ")}{label(String(source.verification))}</p><a href={String(source.sourceUrl)} target="_blank" rel="noreferrer">{t("Open official source ↗")}</a></article>)}{["super_admin", "platform_admin", "researcher"].includes(user.role) && <><form className="settings-card legal-source-form" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      importRecord.mutate({
        title: String(data.get("title")),
        citation: String(data.get("citation")),
        sourceUrl: String(data.get("sourceUrl")),
        sourceType: String(data.get("sourceType")),
        publicationDate: String(data.get("publicationDate")) || undefined,
      });
    }}><h2>{t("Import an official HTML or text source")}</h2><p>{t("Only HTTPS pages on Kenya Law, the Parliament of Kenya, or the Kenya Law Reform Commission domains are accepted. PDFs must be added using the text form below. Imported material remains pending until independently checked.")}</p><Field label={t("Document title")}><input name="title" required minLength={4} maxLength={240} placeholder={t("Constitution of Kenya, 2010")} /></Field><Field label={t("Citation")}><input name="citation" required minLength={4} maxLength={240} placeholder={t("Constitution of Kenya, 2010")} /></Field><Field label={t("Official source URL")}><input name="sourceUrl" type="url" required placeholder={t("https://new.kenyalaw.org/...")} /></Field><div className="form-columns"><Field label={t("Source type")}><select name="sourceType" required><option value="constitution">{t("Constitution")}</option><option value="statute">{t("Statute")}</option><option value="parliamentary_record">{t("Parliamentary record")}</option><option value="official_guidance">{t("Official guidance")}</option></select></Field><Field label={t("Publication date (optional)")}><input name="publicationDate" type="date" /></Field></div><button className="button button-outline" disabled={importRecord.isPending}>{importRecord.isPending ? t("Fetching official page…") : t("Import page")}</button></form>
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
    }}><h2>{t("Add official text to the legal corpus")}</h2><p>{t("Use text copied from the linked official source. New documents remain unavailable to the assistant until a verification officer checks the source, version and excerpt text.")}</p><Field label={t("Document title")}><input name="title" required minLength={4} maxLength={240} placeholder={t("Constitution of Kenya, 2010")} /></Field><Field label={t("Citation")}><input name="citation" required minLength={4} maxLength={240} placeholder={t("Constitution of Kenya, 2010")} /></Field><Field label={t("Official source URL")}><input name="sourceUrl" type="url" required placeholder={t("https://new.kenyalaw.org/...")} /></Field><div className="form-columns"><Field label={t("Source type")}><select name="sourceType" required><option value="constitution">{t("Constitution")}</option><option value="statute">{t("Statute")}</option><option value="parliamentary_record">{t("Parliamentary record")}</option><option value="official_guidance">{t("Official guidance")}</option></select></Field><Field label={t("Publication date (optional)")}><input name="publicationDate" type="date" /></Field></div><Field label={t("Text from the official document")}><textarea name="fullText" minLength={100} maxLength={500000} rows={12} required /></Field><button className="button button-red" disabled={createRecord.isPending}>{createRecord.isPending ? t("Indexing source text…") : t("Add as pending verification")}</button>{formMessage && <p role="status">{formMessage}</p>}</form></>}{importRecord.isError && <ApiNotice error={importRecord.error} />}{createRecord.isError && <ApiNotice error={createRecord.error} />}</>}
    {kind === "contact" && <>{updateContact.isError && <ApiNotice error={updateContact.error} />}{records("messages").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.subject)}</strong><p>{String(entry.name)} {t("· ")}{String(entry.email)} {t("· ")}{String(entry.status)}</p><p>{String(entry.message)}</p><button className="button button-outline button-small" disabled={updateContact.isPending} onClick={() => updateContact.mutate({ id: String(entry.id), status: entry.status === "resolved" ? "in_review" : "resolved" })}>{entry.status === "resolved" ? t("Reopen") : t("Mark resolved")}</button></article>)}</>}
    {kind === "users" && <>
      {inviteUser.isError && <ApiNotice error={inviteUser.error} />}
      {inviteResult && <div className="notice notice-success"><strong>{inviteResult.message}</strong>{inviteResult.url && <p className="dev-verification">{t("Development-only invitation link: ")}<a href={inviteResult.url}>{t("Set up staff account")}</a></p>}</div>}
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
        <h2>{t("Invite a staff account")}</h2>
        <p>{t("They’ll receive a one-time link to create their password. Invitations expire after seven days.")}</p>
        <Field label={t("Full name")}><input name="fullName" minLength={2} maxLength={160} required /></Field>
        <Field label={t("Email address")}><input name="email" type="email" maxLength={320} required /></Field>
        <Field label={t("Staff role")}><select name="role" defaultValue="platform_admin">
          {["super_admin", "platform_admin", "moderator", "researcher", "verification_officer"].map((role) => <option value={role} key={role}>{label(role)}</option>)}
        </select></Field>
        <button className="button button-red" disabled={inviteUser.isPending}>{inviteUser.isPending ? t("Sending invitation…") : t("Send invitation")}</button>
      </form>
      {updateUser.isError && <ApiNotice error={updateUser.error} />}
      {records("users").map((entry) => <article className="settings-card" key={String(entry.id)}><strong>{String(entry.fullName)}</strong><p>{String(entry.email)} {t("· joined ")}{formatDate(String(entry.createdAt))}</p><div className="queue-actions"><label>{t("Role ")}<select value={String(entry.role)} disabled={updateUser.isPending || entry.id === user.id} onChange={(event) => updateUser.mutate({ id: String(entry.id), body: { role: event.target.value } })}>{["citizen", "moderator", "researcher", "verification_officer", "platform_admin", "super_admin"].map((role) => <option value={role} key={role}>{label(role)}</option>)}</select></label><span>{t("Account: ")}{String(entry.status)}</span><button className="button button-outline button-small" disabled={updateUser.isPending || entry.id === user.id} onClick={() => updateUser.mutate({ id: String(entry.id), body: { status: entry.status === "active" ? "suspended" : "active" } })}>{entry.status === "active" ? t("Suspend") : t("Reactivate")}</button></div></article>)}
    </>}
    {kind === "announcements" && <form className="settings-card" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      createRecord.mutate({ title: String(data.get("title")), body: String(data.get("body")), publish: data.get("publish") === "on" });
      event.currentTarget.reset();
    }}><h2>{t("Create a public announcement")}</h2><Field label={t("Title")}><input name="title" required minLength={4} /></Field><Field label={t("Message")}><textarea name="body" required minLength={10} /></Field><label className="toggle-row"><input name="publish" type="checkbox" /><span>{t("Publish immediately")}</span></label><button className="button button-red" disabled={createRecord.isPending}>{t("Save announcement")}</button>{formMessage && <p role="status">{formMessage}</p>}</form>}
  </div>;
}

function dateTimeLocalValue(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ConsultationsAdminPage({ user }: { user: User | null }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Consultation | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [message, setMessage] = useState("");
  const canEdit = Boolean(user && ["super_admin", "platform_admin", "researcher"].includes(user.role));
  const canVerify = Boolean(user && ["super_admin", "platform_admin", "verification_officer"].includes(user.role));
  const canPublish = Boolean(user && ["super_admin", "platform_admin"].includes(user.role));
  const allowed = canEdit || canVerify;
  const query = useQuery({
    queryKey: ["admin-consultations"],
    queryFn: () => api<{ consultations: Consultation[] }>("/admin/consultations"),
    enabled: allowed,
  });
  const save = useMutation({
    mutationFn: (change: { id: string | null; body: Record<string, unknown> }) => api<{ consultation: Consultation }>(
      change.id ? `/admin/consultations/${change.id}` : "/admin/consultations",
      { method: change.id ? "PATCH" : "POST", body: jsonBody(change.body) },
    ),
    onSuccess: (_result, variables) => {
      setMessage(variables.id ? "Consultation saved. It must be verified and published again." : "Consultation saved as a draft.");
      setEditing(null);
      setFormKey((key) => key + 1);
      queryClient.invalidateQueries({ queryKey: ["admin-consultations"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "The consultation could not be saved."),
  });
  const verify = useMutation({
    mutationFn: (id: string) => api(`/admin/consultations/${id}/verify`, {
      method: "POST",
      body: jsonBody({ notes: "Checked against the linked official consultation notice." }),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-consultations"] }),
  });
  const changeStatus = useMutation({
    mutationFn: (change: { id: string; status: string }) => api(`/admin/consultations/${change.id}/status`, {
      method: "PATCH",
      body: jsonBody({ status: change.status }),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-consultations"] }),
  });
  if (!allowed) return <div className="content-width page-shell"><ApiNotice error={new ApiError("Staff permission is required.", 403)} /></div>;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const startsAt = new Date(String(data.get("startsAt")));
    const deadlineValue = String(data.get("deadlineAt") ?? "");
    const deadlineAt = deadlineValue ? new Date(deadlineValue) : null;
    if (Number.isNaN(startsAt.valueOf()) || (deadlineAt && Number.isNaN(deadlineAt.valueOf()))) {
      setMessage("Enter valid consultation dates.");
      return;
    }
    setMessage("");
    save.mutate({
      id: editing?.id ?? null,
      body: {
        title: String(data.get("title")),
        summary: String(data.get("summary")),
        description: String(data.get("description")),
        organizer: String(data.get("organizer")),
        county: String(data.get("county")),
        location: String(data.get("location")),
        onlineUrl: String(data.get("onlineUrl")),
        sourceUrl: String(data.get("sourceUrl")),
        startsAt: startsAt.toISOString(),
        deadlineAt: deadlineAt?.toISOString() ?? "",
      },
    });
  };

  return <div className="content-width page-shell">
    <PageHeader overline={t("PUBLIC PARTICIPATION")} title={t("Consultation calendar")} description={t("Add official notices, verify their source independently, then publish. Editing a published record returns it to draft and clears its verification.")} />
    {query.isLoading && <Loading text={t("Loading consultation records…")} />}
    {query.isError && <ApiNotice error={query.error} />}
    {save.isError && <ApiNotice error={save.error} />}
    {verify.isError && <ApiNotice error={verify.error} />}
    {changeStatus.isError && <ApiNotice error={changeStatus.error} />}
    {canEdit && <form className="settings-card consultation-form" key={`${editing?.id ?? "new"}-${formKey}`} onSubmit={submit}>
      <h2>{editing ? t("Edit consultation") : t("Add a consultation draft")}</h2>
      <p>{t("Use an official HTTPS source. New or edited records stay unpublished until a verifier confirms the notice.")}</p>
      <Field label={t("Title")}><input name="title" defaultValue={editing?.title ?? ""} minLength={5} maxLength={180} required /></Field>
      <Field label={t("Short summary")}><textarea name="summary" defaultValue={editing?.summary ?? ""} minLength={10} maxLength={500} rows={2} required /></Field>
      <Field label={t("Full details")}><textarea name="description" defaultValue={editing?.description ?? ""} minLength={20} maxLength={10000} rows={5} required /></Field>
      <div className="form-columns">
        <Field label={t("Organizer")}><input name="organizer" defaultValue={editing?.organizer ?? ""} minLength={2} maxLength={180} required /></Field>
        <Field label={t("County (optional)")}><input name="county" defaultValue={editing?.county ?? ""} maxLength={80} /></Field>
      </div>
      <div className="form-columns">
        <Field label={t("Start date and time")}><input name="startsAt" type="datetime-local" defaultValue={dateTimeLocalValue(editing?.startsAt)} required /></Field>
        <Field label={t("Response deadline (optional)")}><input name="deadlineAt" type="datetime-local" defaultValue={dateTimeLocalValue(editing?.deadlineAt)} /></Field>
      </div>
      <Field label={t("Physical location (optional)")}><input name="location" defaultValue={editing?.location ?? ""} maxLength={240} /></Field>
      <Field label={t("Online participation URL (optional)")}><input name="onlineUrl" type="url" defaultValue={editing?.onlineUrl ?? ""} /></Field>
      <Field label={t("Official source URL (HTTPS)")}><input name="sourceUrl" type="url" defaultValue={editing?.sourceUrl ?? ""} required /></Field>
      <div className="queue-actions"><button className="button button-red" type="submit" disabled={save.isPending}>{save.isPending ? t("Saving…") : editing ? t("Save changes") : t("Save draft")}</button>{editing && <button className="button button-outline" type="button" onClick={() => setEditing(null)}>{t("Cancel edit")}</button>}</div>
      {message && <p role="status">{message}</p>}
    </form>}
    {query.data?.consultations.length ? <section className="consultation-admin-list" aria-label={t("Consultation records")}>
      {query.data.consultations.map((event) => <article className="settings-card consultation-admin-card" key={event.id}>
        <div className="consultation-meta"><span>{label(event.status ?? "draft")}</span><span>{label(event.verification ?? "pending")}</span><span>{event.subscriberCount ?? 0} {t("followers")}</span></div>
        <h2>{event.title}</h2>
        <p>{event.summary}</p>
        <p><strong>{formatDateTime(event.startsAt)}</strong>{event.county ? ` · ${event.county} County` : t(" · National")} {t("· ")}<a href={event.sourceUrl} target="_blank" rel="noreferrer">{t("Official source ↗")}</a></p>
        <div className="queue-actions">
          {canEdit && <button className="button button-outline button-small" type="button" onClick={() => { setMessage(""); setEditing(event); }}>{t("Edit")}</button>}
          {canVerify && event.verification !== "verified" && <button className="button button-outline button-small" type="button" disabled={verify.isPending} onClick={() => verify.mutate(event.id)}>{t("Verify source")}</button>}
          {canPublish && event.verification === "verified" && event.status !== "published" && <button className="button button-red button-small" type="button" disabled={changeStatus.isPending} onClick={() => changeStatus.mutate({ id: event.id, status: "published" })}>{t("Publish")}</button>}
          {canPublish && event.status === "published" && <button className="button button-danger button-small" type="button" disabled={changeStatus.isPending} onClick={() => changeStatus.mutate({ id: event.id, status: "cancelled" })}>{t("Cancel event")}</button>}
          {canPublish && event.status === "published" && <button className="button button-outline button-small" type="button" disabled={changeStatus.isPending} onClick={() => changeStatus.mutate({ id: event.id, status: "completed" })}>{t("Mark completed")}</button>}
        </div>
      </article>)}
    </section> : query.data && <EmptyState title={t("No consultations have been added")}>{t("Save a new official notice as a draft to start the review process.")}</EmptyState>}
  </div>;
}

function LegalPageLayout({ overline, title, description, children }: {
  overline: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return <div className="content-width page-shell">
    <PageHeader overline={overline} title={title} description={description} />
    <p className="legal-updated">{t("Effective and last updated: 3 December 2026")}</p>
    <section className="legal-copy">
      {children}
      <aside className="legal-review-note"><strong>{t("Draft for review.")}</strong> {t("This page describes the platform's intended current practices; it is not legal advice or a guarantee of a particular outcome. The operator should have qualified Kenyan counsel review it before relying on it and update it when the service or its providers change.")}</aside>
    </section>
  </div>;
}

function PrivacyPage() {
  return <LegalPageLayout
    overline={t("PRIVACY")}
    title={t("Your information and your choices.")}
    description={t("This notice explains what Ideas to Parliament handles, why it is used, what can be public, and how to ask about your data.")}
  >
    <section>
      <h2>{t("Who operates the platform")}</h2>
      <p>{t("Ideas to Parliament is an independent civic participation platform developed under Litoh Technologies. It is not an official Parliament of Kenya or government service. For privacy questions or requests, use the ")}<Link to="/contact">{t("contact form")}</Link> {t("and select a relevant enquiry type.")}</p>
    </section>
    <section>
      <h2>{t("Information we handle")}</h2>
      <ul>
        <li><strong>{t("Account details:")}</strong> {t("name, email address, optional public display name, county, optional constituency, account status and email-verification status. If you choose Google sign-in, we receive your Google account identifier, verified email and profile name; we do not receive your Google password.")}</li>
        <li><strong>{t("Sign-in and security records:")}</strong> {t("a password hash rather than a plain-text password, session identifiers, anti-forgery tokens, and hashed, expiring email-verification and password-reset tokens. Request metadata, including IP address, may be used for rate limits and abuse prevention.")}</li>
        <li><strong>{t("Participation:")}</strong> {t("proposal drafts and submissions, comments and replies, support records, saved ideas, consultation follows, content reports and notification preferences.")}</li>
        <li><strong>{t("Messages to us:")}</strong> {t("the name, email address, enquiry type and message you submit through the contact form. Platform staff can review these messages.")}</li>
        <li><strong>{t("Operational records:")}</strong> {t("staff actions and related audit information used to moderate content, verify sources, manage consultations and maintain platform security.")}</li>
      </ul>
    </section>
    <section>
      <h2>{t("What is public and what stays private")}</h2>
      <p>{t("When a proposal is approved and published, its title, proposal text, county and tracking information are visible to visitors. Comments on published proposals are also public and show your public display name, or your full name if you have not set one. Support totals may be shown, but the platform does not publish a public list of individual supporters.")}</p>
      <p>{t("Account email addresses, private drafts, saved-idea lists, notification preferences and account settings are not displayed on public pages. Do not put sensitive or confidential details in a proposal or comment you intend to publish. A draft can become public if you submit it and it is approved for publication.")}</p>
    </section>
    <section>
      <h2>{t("Why we use information")}</h2>
      <ul>
        <li>{t("To create and secure accounts, verify email addresses, authenticate users and provide password recovery.")}</li>
        <li>{t("To receive, review, publish and track proposals, discussions, reports and consultation updates.")}</li>
        <li>{t("To show private dashboards, saved items, notifications and account preferences.")}</li>
        <li>{t("To answer enquiries, investigate reports, prevent spam or misuse, and keep an auditable record of staff actions.")}</li>
        <li>{t("To operate, troubleshoot and improve the service, and to meet applicable legal obligations.")}</li>
      </ul>
      <p>{t("Email updates are optional and can be turned off in account settings. Essential account and security messages, such as verification and password-reset emails, are separate from optional updates.")}</p>
    </section>
    <section>
      <h2>{t("Service providers and sharing")}</h2>
      <p>{t("We do not sell personal information. Information may be available to authorised platform staff and to service providers that help host the application, store its database, deliver email or protect forms from automated abuse. Those providers process information as needed to provide their services.")}</p>
      <ul>
        <li><strong>{t("Google:")}</strong> {t("used only when you choose Google sign-in; Google handles its own sign-in flow under Google's privacy terms.")}</li>
        <li><strong>{t("Cloudflare Turnstile:")}</strong> {t("if enabled, it processes challenge and technical information to help distinguish people from automated requests.")}</li>
        <li><strong>{t("Email delivery:")}</strong> {t("the configured SMTP provider (Resend when configured) receives recipient addresses and account-message content to deliver verification, reset or invitation emails.")}</li>
        <li><strong>{t("AI features:")}</strong> {t("the law assistant sends your question and relevant verified source excerpts to the model provider configured for the feature (OpenAI by default, or a locally hosted Ollama model if configured). The assistant asks for explicit consent and advises you not to include sensitive details. Proposal matching is optional and sends proposal text and relevant source excerpts to the configured model provider after you consent; it does not attach your account profile details. The application does not intentionally save assistant prompts in its own account database, but the provider may process them under its own terms.")}</li>
      </ul>
      <p>{t("Some providers may process information outside Kenya. Their own privacy notices and terms apply to their services, and their handling is not controlled by this platform.")}</p>
    </section>
    <section>
      <h2>{t("Cookies and session security")}</h2>
      <p>{t("The application uses an essential session cookie to keep you signed in and protect account actions. It is configured as HTTP-only, same-site and secure in production, and its session lifetime is up to seven days. The application does not need this cookie for ordinary public browsing, but sign-in and account features depend on it. Google, Cloudflare or other providers may use their own technologies when you choose their features.")}</p>
    </section>
    <section>
      <h2>{t("Retention and account deletion")}</h2>
      <p>{t("We keep information for as long as it is needed to provide the service, maintain security and records, handle requests, or meet legal obligations. Verification links expire after 24 hours, password-reset links after 30 minutes, and sign-in sessions after up to seven days. The platform does not currently publish a fixed retention schedule for contact messages, audit records or backups.")}</p>
      <p>{t("Account deletion is available in account settings. The current deletion flow anonymises direct profile details, removes support and report records, notifications, notification preferences and verification tokens, and ends the session. Published proposals and comments may remain attributed to “Deleted user” to preserve the public discussion and record. Private drafts, saved-idea records and contact messages may require a separate request through the ")}<Link to="/contact">{t("contact form")}</Link>{t(". Records may also be retained where needed for legal, security or public-record purposes.")}</p>
    </section>
    <section>
      <h2>{t("Your choices and requests")}</h2>
      <p>{t("You can update your profile and notification preferences, download an account export from settings, and request account deletion. You may also contact us to ask for access to, correction of, or deletion of personal information, or to raise an objection or concern. We may need to verify your identity and may retain information where the law permits or requires it, including information needed to preserve the integrity of a public record.")}</p>
    </section>
    <section>
      <h2>{t("Security and changes to this notice")}</h2>
      <p>{t("The platform uses safeguards such as hashed passwords and expiring authentication tokens, but no internet service can promise absolute security. Please use a unique password, protect access to your email account, and report suspected account misuse through the ")}<Link to="/contact">{t("contact form")}</Link>{t(".")}</p>
      <p>{t("We may update this notice as the platform changes. The date at the top indicates when this version was last updated. Material changes should be reflected here before they are relied on.")}</p>
    </section>
  </LegalPageLayout>;
}

function TermsPage() {
  return <LegalPageLayout
    overline={t("TERMS")}
    title={t("A clear, respectful space for civic participation.")}
    description={t("These terms explain the limits of the service and the responsibilities that come with using it.")}
  >
    <section>
      <h2>{t("1. About this service")}</h2>
      <p>{t("Ideas to Parliament is an independent civic participation and public-information platform developed under Litoh Technologies. It is not Parliament, a government agency, a formal petition channel or an official route for making a parliamentary submission. Unless a partnership is expressly announced, use of the platform does not imply endorsement by Parliament, a legislator or a public body.")}</p>
      <p>{t("The service helps people submit and discuss proposals and follow records that may relate to legislative activity. A proposal, support count, staff review or legislator's expression of interest does not guarantee official consideration, adoption, a motion, a bill or a change in law.")}</p>
    </section>
    <section>
      <h2>{t("2. Accounts and security")}</h2>
      <p>{t("Provide information you are authorised to use and keep your sign-in details secure. You are responsible for activity carried out through your account. Tell us promptly if you believe someone has accessed it without permission. Do not impersonate another person or create misleading account details.")}</p>
      <p>{t("Some participation features require a signed-in, email-verified account. Staff accounts are created through invitations and have separate permissions. We may restrict or suspend an account when necessary to protect users, the service or the integrity of the public record.")}</p>
    </section>
    <section>
      <h2>{t("3. Your submissions and public content")}</h2>
      <p>{t("You remain responsible for the material you submit. Submit only material you have the right to share. Do not include private information about another person unless you have an appropriate lawful basis and permission. Drafts are private to your account, but submitted proposals may be reviewed and, if approved, published. Published proposals and comments can be read, copied and shared by other people.")}</p>
      <p>{t("By submitting material, you give the platform permission to store, reproduce, display, format and moderate it as reasonably needed to operate the service, maintain discussions and show the public record. This permission does not transfer your ownership of the material. Remove or anonymise information you do not want included before submitting.")}</p>
      <p>{t("Account deletion does not necessarily remove content already published. Public proposals and comments may remain attributed to “Deleted user” so the discussion and public record are not misleadingly erased. You can report an error or raise a removal request through the ")}<Link to="/contact">{t("contact form")}</Link>{t("; requests are considered under applicable law and the platform's public-record responsibilities.")}</p>
    </section>
    <section>
      <h2>{t("4. Respectful and lawful use")}</h2>
      <p>{t("You must not use the platform to:")}</p>
      <ul>
        <li>{t("Threaten, harass, intimidate, discriminate against or target another person or group.")}</li>
        <li>{t("Publish unlawful, defamatory, deceptive, knowingly false or unlawfully disclosed private information.")}</li>
        <li>{t("Upload spam, malicious code, unauthorised advertising or content that infringes another person's rights.")}</li>
        <li>{t("Manipulate support counts, impersonate a person or public body, or misrepresent a proposal's verification or official status.")}</li>
        <li>{t("Probe, disrupt, overload or attempt to gain unauthorised access to accounts, data or platform systems.")}</li>
      </ul>
      <p>{t("We may review reports, label or remove material, limit features or suspend accounts where appropriate. We aim to distinguish community-submitted information from information checked against official sources. A verification label describes the supporting evidence reviewed; it is not a guarantee that every statement is complete or error-free. Corrections can be requested through the contact form.")}</p>
    </section>
    <section>
      <h2>{t("5. Official information and legal assistant")}</h2>
      <p>{t("Legislative and consultation information is provided for general public information. Dates, procedures and source records can change; confirm details with the linked official institution. The platform's calendar may not include every public consultation. Formal submissions must be made through the channel and by the deadline set by the relevant institution.")}</p>
      <p>{t("The legal assistant provides general information from selected verified source excerpts. It is not legal advice, does not create a lawyer-client relationship, and may be incomplete or out of date. Check the cited official source or speak with a qualified Kenyan advocate before acting on a legal issue. Do not use the assistant as the sole basis for a decision.")}</p>
    </section>
    <section>
      <h2>{t("6. Third-party services and availability")}</h2>
      <p>{t("The platform may link to official records and use third-party providers for sign-in, email delivery, bot protection, hosting, databases or optional AI features. Those services have their own terms and privacy practices. We are not responsible for the content or availability of external websites.")}</p>
      <p>{t("We work to keep the service useful and secure, but it may be changed, interrupted or unavailable. To the extent allowed by applicable law, the service is provided without a guarantee that it will be uninterrupted, error-free or suitable for a particular purpose. Nothing here limits rights or remedies that cannot legally be excluded.")}</p>
    </section>
    <section>
      <h2>{t("7. Changes and contact")}</h2>
      <p>{t("We may update these terms as features or legal requirements change. The updated date appears at the top of this page. Where the law requires notice or renewed consent for a change, we will provide it.")}</p>
      <p>{t("Questions, corrections or concerns can be sent through the ")}<Link to="/contact">{t("contact form")}</Link>{t(". These terms are intended to be read consistently with applicable Kenyan law; mandatory consumer and other legal rights continue to apply.")}</p>
    </section>
  </LegalPageLayout>;
}

function NotFoundPage() {
  return <div className="content-width page-shell not-found"><p className="overline">{t("404 · NOT FOUND")}</p><h1>{t("This page is not in the public record.")}</h1><p>{t("It may have moved, or it may not be published yet.")}</p><Link className="button button-red" to="/">{t("Return home")}</Link></div>;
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
  return <div className="verify-overlay"><div>{error ? <><h2>{t("Email verification failed")}</h2><p>{error}</p><Link to="/signin">{t("Go to sign in")}</Link></> : <><span className="loading-dot" /><p>{t("Verifying your email address…")}</p></>}</div></div>;
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(() => {
    const storedLocale = readLocale();
    setActiveLocale(storedLocale);
    return storedLocale;
  });
  useEffect(() => {
    setActiveLocale(locale);
    document.documentElement.lang = locale;
    document.documentElement.dir = "ltr";
    persistLocale(locale);
  }, [locale]);
  const changeLocale = (nextLocale: Locale) => {
    setActiveLocale(nextLocale);
    setLocale(nextLocale);
  };
  const session = useSession();
  const user = session.data?.user ?? null;
  const [searchParams] = useSearchParams();
  const verificationToken = searchParams.get("verify");
  if (session.isLoading) return <div className="app-loading"><Loading text={t("Loading Ideas to Parliament…")} /></div>;
  return <>
    <Layout user={user} locale={locale} onLocaleChange={changeLocale}>
      {session.isError && <div className="session-warning content-width"><ApiNotice error={session.error} /></div>}
      <Routes>
        <Route path="/" element={user && user.role !== "citizen" ? <Navigate to="/admin" replace /> : <HomePage />} />
        <Route path="/ideas" element={<IdeasPage />} />
        <Route path="/consultations" element={<ConsultationsPage user={user} />} />
        <Route path="/consultations/:id" element={<ConsultationsPage user={user} />} />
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
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/staff-invitation" element={<StaffInvitationPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<DashboardPage user={user} />} />
        <Route path="/account/settings" element={<AccountSettingsPage user={user} />} />
        <Route path="/admin" element={<AdminPage user={user} />} />
        <Route path="/admin/consultations" element={<ConsultationsAdminPage user={user} />} />
        <Route path="/admin/audit-log" element={<AdminSubpage user={user} kind="audit-log" />} />
        <Route path="/admin/verification" element={<AdminSubpage user={user} kind="verification queue" />} />
        <Route path="/admin/reports" element={<AdminSubpage user={user} kind="reports" />} />
        <Route path="/admin/legislators" element={<AdminSubpage user={user} kind="legislators" />} />
        <Route path="/admin/committees" element={<AdminSubpage user={user} kind="committees" />} />
        <Route path="/admin/legal-sources" element={<AdminSubpage user={user} kind="legal-sources" />} />
        <Route path="/admin/contact" element={<AdminSubpage user={user} kind="contact" />} />
        <Route path="/admin/announcements" element={<AdminSubpage user={user} kind="announcements" />} />
        <Route path="/admin/users" element={<AdminSubpage user={user} kind="users" />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
    {verificationToken && <VerifyEmailHandler />}
  </>;
}
