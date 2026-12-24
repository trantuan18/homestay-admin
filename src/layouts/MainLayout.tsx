import { ReactNode, useEffect, useState, useRef } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Building2,
  DoorOpen,
  CalendarDays,
  ListChecks,
  Sparkles,
  CreditCard,
  Users,
  BarChart3,
  History,
  Bell,
  Sun,
  Moon,
  Menu,
  LogOut,
  Globe,
  Check,
  Tag,
  X,
} from "lucide-react";
import { useUIStore } from "../store/ui";
import { clearSession } from "../services/session";
import { logout } from "../features/auth/api";
import { notificationsApi } from "../features/dashboard/api";

const nav = [
  ["/admin", "nav.dashboard", LayoutDashboard],
  ["/admin/calendar", "nav.calendar", CalendarDays],
  ["/admin/bookings", "nav.bookings", ListChecks],
  ["/admin/cleaning", "nav.cleaning", Sparkles],
  ["/admin/properties", "nav.properties", Building2],
  ["/admin/rooms", "nav.rooms", DoorOpen],
  ["/admin/pricing-plans", "nav.pricingPlans", Tag],
  ["/admin/payments", "nav.payments", CreditCard],
  ["/admin/users", "nav.users", Users],
  ["/admin/analytics", "nav.analytics", BarChart3],
  ["/admin/audit-logs", "nav.auditLogs", History],
] as const;

export function MainLayout({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { sidebarCollapsed, dark, toggleSidebar, toggleDark } = useUIStore();
  const loc = useLocation();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileLocationKey, setMobileLocationKey] = useState<string>();
  const mobileOpen = mobileLocationKey === loc.key;
  if (mobileLocationKey !== undefined && !mobileOpen) {
    setMobileLocationKey(undefined);
  }
  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    mobileCloseRef.current?.focus();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMobileLocationKey(undefined);
      mobileMenuRef.current?.focus();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [mobileOpen]);

  const userName = localStorage.getItem("user_name") || "Admin";
  const userRole = localStorage.getItem("user_role") || "ADMIN";
  const userRoleLabel = t(`auditLogs.enums.${userRole}`, userRole);
  const userInitials = userName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "AD";

  const notifQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => notificationsApi.list({ limit: 20 }),
    refetchInterval: 30_000,
  });

  const markRead = useMutation({
    mutationFn: (id: string) => notificationsApi.markAsRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllRead = useMutation({
    mutationFn: () => notificationsApi.markAllAsRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const notifications = notifQuery.data?.data || [];
  const unreadCount =
    notifQuery.data?.unread_count ??
    notifications.filter((n) => !n.read_at).length;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const changeLang = () =>
    i18n.changeLanguage(i18n.language === "vi" ? "en" : "vi");

  const signOut = async () => {
    try {
      await logout();
    } catch {
      // The local session can still be closed if the API is unavailable.
    } finally {
      clearSession();
      qc.clear();
      navigate("/login", { replace: true });
    }
  };

  return (
    <div className="app">
      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="mobile-overlay"
          onClick={() => {
            setMobileLocationKey(undefined);
            mobileMenuRef.current?.focus();
          }}
          aria-hidden="true"
        />
      )}

      <aside
        id="main-sidebar"
        className={`sidebar ${sidebarCollapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}
      >
        <div className="brand">
          <div className="brandmark">H</div>
          <div className="brand-copy">
            <b>{t("brand")}</b>
            <span>{t("adminConsole")}</span>
          </div>
        </div>
        <button className="collapse" onClick={toggleSidebar} aria-label="Toggle sidebar">
          <Menu size={18} />
        </button>
        <button
          ref={mobileCloseRef}
          type="button"
          className="mobile-close-btn"
          onClick={() => {
            setMobileLocationKey(undefined);
            mobileMenuRef.current?.focus();
          }}
          aria-label={t("nav.closeMenu")}
        >
          <X size={20} />
        </button>
        <nav>
          {nav.map(([to, key, Icon]) => (
            <NavLink
              key={to}
              to={to}
              end
              onClick={() => setMobileLocationKey(undefined)}
              aria-label={t(key)}
              title={t(key)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{t(key)}</span>
            </NavLink>
          ))}
        </nav>
        {!sidebarCollapsed ? (
          <div className="sidebar-bottom">
            <div className="user-mini">
              <div className="avatar">{userInitials}</div>
              <div>
                <b>{userName}</b>
                <span>{userRoleLabel}</span>
              </div>
              <button className="icon-btn" onClick={signOut} title={t("auth.logout", "Đăng xuất")}>
                <LogOut size={16} />
              </button>
            </div>
          </div>
        ) : (
          /* Collapsed: show only logout icon at bottom */
          <div className="sidebar-bottom" style={{ marginTop: "auto", paddingTop: 8 }}>
            <button onClick={signOut} title={t("auth.logout", "Đăng xuất")}>
              <LogOut size={18} />
            </button>
          </div>
        )}
      </aside>
      <main className="main">
        <header>
          <div style={{ display: "flex", alignItems: "center" }}>
            {/* Mobile Hamburger Button */}
            <button
              ref={mobileMenuRef}
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileLocationKey(mobileOpen ? undefined : loc.key)}
              aria-label={t("nav.openMenu")}
              aria-controls="main-sidebar"
              aria-expanded={mobileOpen}
              title="Menu"
            >
              <Menu size={20} />
            </button>
            <div className="crumb">
              {t("brand")} <span>/</span>{" "}
              {nav.find((n) => n[0] === loc.pathname)
                ? t(nav.find((n) => n[0] === loc.pathname)![1])
                : t("nav.dashboard")}
            </div>
          </div>
          <div className="header-actions">
            <div className="notif-wrapper" ref={notifRef}>
              <button
                className="icon-btn"
                style={{ position: "relative" }}
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label={t("common.notifications")}
                aria-expanded={notifOpen}
                aria-controls={notifOpen ? "notification-panel" : undefined}
                title={t("common.notifications")}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      top: "2px",
                      right: "2px",
                      background: "var(--color-error)",
                      color: "var(--color-on-error)",
                      fontSize: "0.65rem",
                      fontWeight: "bold",
                      borderRadius: "10px",
                      padding: "1px 5px",
                      minWidth: "16px",
                      textAlign: "center",
                      lineHeight: "14px",
                    }}
                  >
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div id="notification-panel" className="notif-dropdown panel">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      borderBottom: "1px solid var(--border)",
                      paddingBottom: "0.5rem",
                    }}
                  >
                    <b>{t("common.notifications")}</b>
                    {unreadCount > 0 && (
                      <button
                        className="ghost"
                        style={{ fontSize: "0.75rem", padding: "2px 6px" }}
                        onClick={() => markAllRead.mutate()}
                        disabled={markAllRead.isPending}
                      >
                        <Check size={13} style={{ marginRight: "3px" }} />
                        {t("notifications.markAllRead")}
                      </button>
                    )}
                  </div>

                  {notifQuery.isError && (
                    <div className="notif-state">
                      <p role="alert">{t("notifications.loadError")}</p>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => void notifQuery.refetch()}
                        disabled={notifQuery.isFetching}
                      >
                        {notifQuery.isFetching ? t("common.loading") : t("common.retry")}
                      </button>
                    </div>
                  )}
                  {notifications.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            if (!n.read_at) markRead.mutate(n.id);
                          }}
                          style={{
                            padding: "0.5rem",
                            borderRadius: "6px",
                            background: n.read_at
                              ? "transparent"
                              : "var(--accent-subtle, rgba(99,102,241,0.08))",
                            cursor: "pointer",
                            borderLeft: n.read_at ? "none" : "3px solid var(--color-primary-text)",
                            transition: "background 0.2s",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
                            <b>{n.title}</b>
                            <small className="muted" style={{ fontSize: "0.7rem" }}>
                              {new Date(n.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </small>
                          </div>
                          <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                            {n.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  {notifications.length === 0 && !notifQuery.isError && (
                    <p className="notif-state muted" role="status">
                      {notifQuery.isPending ? t("common.loading") : t("notifications.empty")}
                    </p>
                  )}
                </div>
              )}
            </div>

            <button className="icon-btn" onClick={changeLang} title="Ngôn ngữ / Language">
              <Globe size={18} />
              <small>{i18n.language.toUpperCase()}</small>
            </button>
            <button
              className="icon-btn"
              onClick={toggleDark}
              title={dark ? t("theme.light", "Giao diện sáng") : t("theme.dark", "Giao diện tối")}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {/* Interactive User Avatar Dropdown */}
            <div ref={userMenuRef} style={{ position: "relative" }}>
              <button
                className="avatar"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                style={{ cursor: "pointer", border: "none" }}
                title={userName}
                aria-label="User menu"
              >
                {userInitials}
              </button>

              {userMenuOpen && (
                <div
                  className="panel"
                  style={{
                    position: "absolute",
                    top: "calc(100% + 8px)",
                    right: 0,
                    minWidth: "180px",
                    zIndex: 1000,
                    boxShadow: "0 10px 25px rgba(0,0,0,0.25)",
                    padding: "8px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <div style={{ padding: "6px 8px", borderBottom: "1px solid var(--color-border)" }}>
                    <b style={{ display: "block", fontSize: "13px" }}>{userName}</b>
                    <small className="muted" style={{ fontSize: "11px" }}>{userRoleLabel}</small>
                  </div>
                  <button
                    className="ghost danger"
                    style={{ width: "100%", justifyContent: "flex-start", padding: "8px", fontSize: "13px" }}
                    onClick={signOut}
                  >
                    <LogOut size={15} />
                    {t("auth.logout", "Đăng xuất")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <section className="content">{children}</section>
      </main>
    </div>
  );
}

