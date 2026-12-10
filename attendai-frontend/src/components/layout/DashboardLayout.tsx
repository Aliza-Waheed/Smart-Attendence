"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, Bell } from "lucide-react";
import { Sidebar, type NavItem } from "./Sidebar";
import { AssistantWidget } from "@/components/assistant/AssistantWidget";
import { Logo } from "@/components/icons/Logo";
import { useAuthStore } from "@/store/authStore";
import { useUnreadNotifications } from "@/lib/hooks";
import { type Role } from "@/types/api";

interface Props {
  navItems: NavItem[];
  roleLabel: string;
  roleSubtitle: string;
  requireRole: Role;
  children: ReactNode;
}

export function DashboardLayout({ navItems, roleLabel, roleSubtitle, requireRole, children }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { data: unread = 0 } = useUnreadNotifications();

  // Live unread badge on the "Notifications" nav item (replaces static badges).
  const items = useMemo(() => navItems.map((n) =>
    n.href.endsWith("/notifications") ? { ...n, badge: unread || undefined } : n), [navItems, unread]);
  const notificationsHref = navItems.find((n) => n.href.endsWith("/notifications"))?.href;

  // Close the mobile drawer on navigation.
  useEffect(() => { setDrawerOpen(false); }, [pathname]);

  useEffect(() => {
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role !== requireRole) {
      router.replace(`/${user.role.toLowerCase()}`);
    }
  }, [user, requireRole, router]);

  if (!user) return null;

  const sidebarUser = { fullName: user.fullName, subtitle: roleSubtitle, id: `ID-${String(user.id).padStart(4, "0")}` };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row relative">
      <Sidebar navItems={items} user={sidebarUser} roleLabel={roleLabel} roleSubtitle={roleSubtitle} />

      {/* ---- Mobile top bar (below lg) ---- */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center gap-2 px-3 py-2.5 glass-strong border-b border-white/70">
        <button
          type="button" onClick={() => setDrawerOpen(true)} aria-label="Open menu"
          className="size-10 grid place-items-center rounded-xl text-ink-700 hover:bg-white/70 active:scale-95 transition"
        >
          <Menu className="size-5" />
        </button>
        <Logo variant="wordmark" className="flex-1 min-w-0" />
        {notificationsHref ? (
          <Link href={notificationsHref} aria-label="Notifications" className="relative size-10 grid place-items-center rounded-xl text-ink-700 hover:bg-white/70">
            <Bell className="size-5" />
            {unread > 0 ? (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-accent-rose text-white text-[0.6rem] font-semibold grid place-items-center">{unread}</span>
            ) : null}
          </Link>
        ) : null}
      </header>

      {/* ---- Mobile slide-over menu ---- */}
      {drawerOpen ? (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm animate-fade-up" onClick={() => setDrawerOpen(false)} />
          <div className="relative h-full">
            <Sidebar navItems={items} user={sidebarUser} roleLabel={roleLabel} roleSubtitle={roleSubtitle}
              variant="drawer" onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      ) : null}

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:py-6 lg:pr-6 lg:pl-4 relative z-10 animate-fade-up">
        {children}
      </main>
      <AssistantWidget role={requireRole} />
    </div>
  );
}
