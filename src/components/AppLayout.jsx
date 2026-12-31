import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "@/api/db";
import { useAuth } from "@/lib/AuthContext";
import { visibleNav } from "@/lib/permissions";
import {
  Armchair, BadgeDollarSign, Banknote, Calculator, BarChart3, Bell, CalendarDays, Contact, ClipboardList, FileText, LayoutDashboard, LogOut,
  Luggage, Mail, Menu, MoreHorizontal, Receipt, RefreshCw, Package, Percent, ScrollText, Settings, Star, Trophy, UserCheck,
  UserCircle, Users, X, Zap,
} from "lucide-react";
import UserMenu from "@/components/UserMenu";
import AppBanners from "@/components/AppBanners";
import { readStandalone } from "@/lib/pwa";
import { roleLabel } from "@/lib/packages";
import { initials } from "@/lib/profile";
import { cn } from "@/lib/utils";

// Grouped so a long list (admin has a dozen areas) reads as a few sections. `tab: null` is the dashboard's first screen.
// `primary` items sit in the phone's bottom bar; everything else is under "More".
const NAV = {
  supervisor: [
    { heading: "Today", items: [
      { label: "Dashboard", to: "/supervisor", tab: null, icon: LayoutDashboard, primary: true },
      { label: "Notifications", to: "/supervisor", tab: "notifications", icon: Bell, primary: true },
      { label: "My performance", to: "/supervisor", tab: "performance", icon: BarChart3, primary: true },
    ] },
    { heading: "At the desk", items: [
      { label: "Sales", to: "/supervisor", tab: "quick", icon: Zap, primary: true },
      { label: "Shift report", to: "/supervisor", tab: "report", icon: FileText },
      { label: "Shift roster", to: "/supervisor", tab: "roster", icon: CalendarDays },
    ] },
    { heading: "You", items: [
      { label: "Public profile", to: "/supervisor", tab: "profile", icon: UserCircle },
    ] },
  ],
  management: [
    { heading: "Operations", items: [
      { label: "Summary", to: "/management", tab: null, icon: LayoutDashboard, primary: true },
      { label: "All bookings", to: "/management", tab: "bookings", icon: ClipboardList, primary: true },
      { perm: "analytics.view", label: "Sales", to: "/management", tab: "sales", icon: Receipt },
      { perm: "customers.manage", label: "Customers", to: "/management", tab: "customers", icon: Contact },
      { label: "Notifications", to: "/management", tab: "notifications", icon: Bell, primary: true },
    ] },
    { heading: "Team and quality", items: [
      { label: "Supervisors", to: "/management", tab: "supervisors", icon: UserCheck },
      { label: "Shift roster", to: "/management", tab: "roster", icon: CalendarDays },
      { perm: "leaderboard.view", label: "Leaderboard", to: "/management", tab: "leaderboard", icon: Trophy },
      { perm: "porter_pay.manage", label: "Porter pay", to: "/management", tab: "porter-pay", icon: Banknote },
      { perm: "commissions.view", label: "Commissions", to: "/management", tab: "commissions", icon: BadgeDollarSign },
      { perm: "ratings.view", label: "Ratings & reviews", to: "/management", tab: "ratings", icon: Star },
    ] },
    { heading: "Finance", items: [
      { perm: "accounts.view", label: "Accounts", to: "/management", tab: "accounts", icon: Calculator, primary: true },
      { perm: "shift_reports.view", label: "Shift reports", to: "/management", tab: "reports", icon: FileText, primary: true },
    ] },
  ],
  accounts: [
    { heading: "Finance", items: [
      { perm: "analytics.view", label: "Summary", to: "/accounts", tab: null, icon: LayoutDashboard, primary: true },
      { perm: "accounts.view", label: "Accounts", to: "/accounts", tab: "accounts", icon: Calculator, primary: true },
    ] },
  ],
  admin: [
    { heading: "Overview", items: [
      { label: "Summary", to: "/admin", tab: null, icon: LayoutDashboard, primary: true },
      { label: "Sales", to: "/admin", tab: "sales", icon: Receipt },
      { label: "Notifications", to: "/admin", tab: "notifications", icon: Bell, primary: true },
    ] },
    { heading: "People", items: [
      { label: "Customers", to: "/admin", tab: "customers", icon: Contact },
      { label: "Staff accounts", to: "/admin", tab: "staff", icon: Users, primary: true },
      { label: "Supervisors", to: "/admin", tab: "supervisors", icon: UserCheck },
      { label: "Shift roster", to: "/admin", tab: "roster", icon: CalendarDays },
      { label: "Leaderboard", to: "/admin", tab: "leaderboard", icon: Trophy },
      { label: "Porters", to: "/admin", tab: "porters", icon: Luggage },
      { label: "Porter pay", to: "/admin", tab: "porter-pay", icon: Banknote },
      { label: "Commissions", to: "/admin", tab: "commissions", icon: BadgeDollarSign },
    ] },
    { heading: "What we sell", items: [
      { label: "Service packages", to: "/admin", tab: "packages", icon: Package },
      { label: "Lounges", to: "/admin", tab: "lounges", icon: Armchair },
      { label: "Discounts", to: "/admin", tab: "discounts", icon: Percent },
    ] },
    { heading: "Finance", items: [
      { label: "Accounts", to: "/admin", tab: "accounts", icon: Calculator, primary: true },
      { label: "Shift reports", to: "/admin", tab: "reports", icon: BarChart3 },
      { label: "Ratings & reviews", to: "/admin", tab: "ratings", icon: Star },
    ] },
    { heading: "System", items: [
      { label: "Email", to: "/admin", tab: "email", icon: Mail },
      { label: "System logs", to: "/admin", tab: "logs", icon: ScrollText },
      { label: "Settings", to: "/admin", tab: "settings", icon: Settings, primary: true },
    ] },
  ],
};

const CONSOLE_NAME = { passenger: "My account", supervisor: "Supervisor desk", management: "Management", accounts: "Accounts", admin: "Admin console" };

// Pages outside the role navigation still get a proper title in the top bar.
const OTHER_TITLES = { "/profile": "My profile", "/security": "Account security" };

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const standalone = readStandalone();
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const role = user?.role === "user" ? "passenger" : user?.role || "passenger";
  const groups = visibleNav(NAV[role] || [], user);
  const flat = groups.flatMap((g) => g.items);
  const currentTab = new URLSearchParams(location.search).get("tab");
  const home = flat[0]?.to || "/";

  const isActive = (item) =>
    item.tab === null ? location.pathname === item.to && !currentTab : location.pathname === item.to && currentTab === item.tab;
  const active = flat.find(isActive);
  const pageTitle = active?.label || OTHER_TITLES[location.pathname] || (location.pathname.startsWith("/bookings/") ? "Booking" : (role !== "admin" && user?.staff_role_name) || CONSOLE_NAME[role]);
  const bellTarget = `${home}?tab=notifications`;

  // The bell's count: when the screen changes and once a minute.
  useEffect(() => {
    if (!user?.id) return undefined;
    let live = true;
    const load = () => api.entities.Notification.count({ user_id: user.id, read: false }).then((n) => live && setUnread(n)).catch(() => {});
    load();
    const timer = setInterval(load, 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [user?.id, location.pathname, location.search]);

  const signOut = async () => {
    // Wait for sign-out to finish so the session is really gone before leaving the page.
    await logout(false);
    window.location.href = "/login";
  };

  const close = () => setDrawerOpen(false);

  const NavLink = ({ item }) => {
    const on = isActive(item);
    const Icon = item.icon;
    const showCount = item.label === "Notifications" && unread > 0;
    return (
      <Link
        to={item.tab ? `${item.to}?tab=${item.tab}` : item.to}
        onClick={close}
        aria-current={on ? "page" : undefined}
        className={cn(
          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[0.92rem] font-medium transition-colors",
          on ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <Icon className={cn("w-[18px] h-[18px] shrink-0", on ? "text-sidebar-primary-foreground" : "text-sidebar-foreground/60 group-hover:text-sidebar-accent-foreground")} aria-hidden="true" />
        <span className="flex-1 truncate">{item.label}</span>
        {showCount && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-accent text-accent-foreground text-[11px] font-bold flex items-center justify-center tabular">{unread > 99 ? "99+" : unread}</span>
        )}
      </Link>
    );
  };

  const Sidebar = (
    <div className="flex flex-col h-full">
      <div className="px-5 pt-6 pb-5">
        <img src="/images/logo-clear.webp" alt="Airport Assist Ghana, Akwaaba Services" width="508" height="186" className="h-14 w-auto dark:rounded-lg dark:bg-[hsl(126_30%_93%)] dark:px-2.5 dark:py-1" />
      </div>
      <nav className="flex-1 px-3 overflow-y-auto pb-4" aria-label="Main">
        {groups.map((group, gi) => (
          <div key={group.heading || gi} className={gi ? "mt-5" : ""}>
            {group.heading && <p className="px-3 mb-1.5 text-[0.78rem] font-semibold text-sidebar-foreground/55">{group.heading}</p>}
            <div className="space-y-0.5">
              {group.items.map((item) => <NavLink key={item.label} item={item} />)}
            </div>
          </div>
        ))}
      </nav>
      <div className="p-3 border-t border-sidebar-border">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="w-9 h-9 shrink-0 rounded-full bg-sidebar-primary text-sidebar-primary-foreground flex items-center justify-center text-xs font-bold" aria-hidden="true">
            {initials(user?.full_name, user?.email)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-sidebar-accent-foreground truncate">{user?.full_name || user?.email}</p>
            <p className="text-xs text-sidebar-foreground/70">{(role !== "admin" && user?.staff_role_name) || roleLabel(role)}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            aria-label="Sign out"
            title="Sign out"
            className="p-2 rounded-lg text-sidebar-foreground/70 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <LogOut className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );

  const bottomItems = flat.filter((i) => i.primary).slice(0, 4);
  const hasMore = flat.length > bottomItems.length;

  return (
    <div className="app-shell min-h-screen">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-sidebar flex-col z-30">{Sidebar}</aside>

      {/* Phone drawer: every area, plus account links */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={close} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-sidebar shadow-xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
            <button onClick={close} className="absolute top-3 right-3 text-sidebar-foreground p-1" aria-label="Close menu">
              <X className="w-5 h-5" />
            </button>
            {Sidebar}
          </aside>
        </div>
      )}

      <div className="lg:ml-64 min-h-screen flex flex-col">
        {/* Top bar: menu on a phone, notifications, account. The page title is the large heading in the page itself. */}
        <header className="sticky top-0 z-20 bg-[hsl(var(--canvas))]/90 backdrop-blur pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 h-14 flex items-center gap-2">
            <button onClick={() => setDrawerOpen(true)} className="lg:hidden -ml-2 p-2 text-foreground" aria-label="Open menu">
              <Menu className="w-6 h-6" />
            </button>
            <div className="flex-1" />
            {/* An installed iPhone app has no reload button or pull-to-refresh, so give it one. */}
            {standalone && (
              <button type="button" onClick={() => window.location.reload()} aria-label="Refresh" className="lg:hidden p-2.5 rounded-full text-foreground hover:bg-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <RefreshCw className="w-5 h-5" />
              </button>
            )}
            <Link
              to={bellTarget}
              aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
              className="relative p-2.5 rounded-full text-foreground hover:bg-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Bell className="w-5 h-5" />
              {unread > 0 && <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-primary ring-2 ring-[hsl(var(--canvas))]" aria-hidden="true" />}
            </Link>
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 min-w-0">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8 pb-28 lg:pb-10">
            <AppBanners />
            <div className="mb-6 lg:mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <h1 className="font-display text-[2rem] sm:text-[2.6rem] font-bold tracking-tight leading-[1.02] text-foreground">{pageTitle}</h1>
              <p className="text-sm text-muted-foreground pb-1">{today}</p>
            </div>
            {children}
          </div>
        </main>
      </div>

      {/* Phone bottom bar: the four things used most, then everything else */}
      <nav aria-label="Quick links" className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-card border-t border-border pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <ul className="flex">
          {bottomItems.map((item) => {
            const on = isActive(item);
            const Icon = item.icon;
            return (
              <li key={item.label} className="flex-1">
                <Link
                  to={item.tab ? `${item.to}?tab=${item.tab}` : item.to}
                  aria-current={on ? "page" : undefined}
                  className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium", on ? "text-foreground" : "text-muted-foreground")}
                >
                  <span className={cn("relative px-4 py-1 rounded-full", on && "bg-accent text-accent-foreground")}>
                    <Icon className="w-5 h-5" aria-hidden="true" />
                    {item.label === "Notifications" && unread > 0 && <span className="absolute top-0 right-2 w-2 h-2 rounded-full bg-primary" aria-hidden="true" />}
                  </span>
                  <span className="truncate max-w-full px-1">{item.label.replace("Book a service", "Book").replace("Staff accounts", "Staff").replace("All bookings", "Bookings")}</span>
                </Link>
              </li>
            );
          })}
          {hasMore && (
            <li className="flex-1">
              <button type="button" onClick={() => setDrawerOpen(true)} className="w-full flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground">
                <span className="px-4 py-1"><MoreHorizontal className="w-5 h-5" aria-hidden="true" /></span>
                More
              </button>
            </li>
          )}
        </ul>
      </nav>
    </div>
  );
}
