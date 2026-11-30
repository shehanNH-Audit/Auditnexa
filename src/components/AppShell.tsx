import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CalendarRange,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Activity,
  Moon,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session";
import { APP_TIME_ZONE } from "@/lib/tz";

const NAV = [
  { to: "/management", label: "Management", icon: ClipboardList, adminOnly: false },
  { to: "/dashboard", label: "Portfolio", icon: LayoutDashboard, adminOnly: false },
  { to: "/audits", label: "Audits", icon: ClipboardList, adminOnly: false },
  { to: "/routine-work", label: "Routine work", icon: ClipboardList, adminOnly: false },
  { to: "/risk-monitoring", label: "Risk monitoring", icon: Activity, adminOnly: true },
  { to: "/night-auditor", label: "Night auditor", icon: Moon, adminOnly: true },
  { to: "/plan", label: "Annual plan", icon: CalendarRange, adminOnly: false },
  { to: "/companies", label: "Companies", icon: Building2, adminOnly: true },
  { to: "/team", label: "Team", icon: Users, adminOnly: true },
] as const;

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { profile } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside className="bg-sidebar text-sidebar-foreground lg:min-h-screen lg:w-64 lg:shrink-0">
        <div className="flex items-center gap-2 border-b border-sidebar-border px-5 py-4">
          <img src="/branding/auditnexa-icon.png" alt="AuditNexa icon" className="size-9 rounded-md object-contain" />
          <div>
            <p className="text-sm font-semibold leading-tight">AuditNexa</p>
            <p className="text-[11px] text-sidebar-foreground/60">Enterprise Audit Platform</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 py-3 lg:flex-col lg:overflow-visible">
          {NAV.filter((item) => !item.adminOnly || profile.isAdmin).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium data-[status=active]:text-sidebar-accent-foreground"
              activeProps={{ "data-status": "active" }}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-sidebar-border px-5 py-4 lg:mt-auto">
          <p className="truncate text-sm font-medium">{profile.fullName}</p>
          <p className="truncate text-[11px] text-sidebar-foreground/60">{profile.email}</p>
          <p className="mt-1 text-[11px] text-sidebar-primary">
            {profile.isAdmin ? "Administrator" : "Team member"}
          </p>
          <button
            onClick={signOut}
            className="mt-3 flex items-center gap-2 text-xs text-sidebar-foreground/70 hover:text-sidebar-foreground"
          >
            <LogOut className="size-3.5" /> Sign out
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border bg-card px-6 py-5">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
        <div className="px-6 py-6">{children}</div>
        <footer className="px-6 pb-8 text-[11px] text-muted-foreground">
          <span>AuditNexa · Developed by Shehan Wijesinghe</span><span className="mx-2">·</span><span>All dates and times shown in {APP_TIME_ZONE} time.</span>
        </footer>
      </main>
    </div>
  );
}
