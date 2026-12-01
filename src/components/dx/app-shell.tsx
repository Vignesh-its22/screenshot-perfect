import { Link, useLocation } from "@tanstack/react-router";
import {
  Activity, BarChart3, Boxes, Bot, Camera, FileDown, Gauge, LayoutDashboard, Map as MapIcon, Moon, Route as RouteIcon, Satellite, ScanSearch, Settings, ShieldAlert, Sun, Upload, Video,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { useDetectorStatus } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";
import { StatusDot, Tag } from "./ui";

const NAV = [
  {
    label: "Situation",
    items: [
      { to: "/", title: "Command Centre", icon: LayoutDashboard },
      { to: "/situation", title: "Live Situation", icon: Activity },
    ],
  },
  {
    label: "Evidence and analysis",
    items: [
      { to: "/evidence", title: "Evidence Intake", icon: Upload },
      { to: "/satellite", title: "Satellite Intelligence", icon: Satellite },
      { to: "/uav", title: "UAV Video Analytics", icon: Video },
      { to: "/detection", title: "AI Object Detection", icon: ScanSearch },
      { to: "/damage", title: "Damage Assessment", icon: Camera },
      { to: "/map", title: "Geospatial Map", icon: MapIcon },
    ],
  },
  {
    label: "Decision and response",
    items: [
      { to: "/agents", title: "Agentic AI Control", icon: Bot },
      { to: "/risk", title: "Risk Prioritisation", icon: ShieldAlert },
      { to: "/response", title: "Response Planner", icon: RouteIcon },
      { to: "/resources", title: "Resource Allocation", icon: Boxes },
      { to: "/reports", title: "Reports and Exports", icon: FileDown },
      { to: "/settings", title: "Settings and Health", icon: Settings },
    ],
  },
] as const;

function Logo() {
  return (
    <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden="true">
      <rect width="64" height="64" rx="12" className="fill-sidebar-accent" />
      <circle cx="32" cy="32" r="20" fill="none" className="stroke-sidebar-primary" strokeWidth="3" />
      <circle cx="32" cy="32" r="10" fill="none" className="stroke-sidebar-primary" strokeWidth="3" opacity=".6" />
      <path d="M32 6v14M32 44v14M6 32h14M44 32h14" className="stroke-sidebar-primary" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="32" r="4" className="fill-warning" />
    </svg>
  );
}

function NavMenu() {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  return (
    <>
      {NAV.map((group) => (
        <SidebarGroup key={group.label}>
          <SidebarGroupLabel className="label-caps text-[11px]">{group.label}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={pathname === item.to} tooltip={item.title}>
                    <Link to={item.to} onClick={() => setOpenMobile(false)} aria-current={pathname === item.to ? "page" : undefined}>
                      <item.icon aria-hidden="true" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState(true);
  useEffect(() => {
    const saved = window.localStorage.getItem("dx-theme");
    if (saved === "light") {
      setDark(false);
      document.documentElement.classList.remove("dark");
    }
  }, []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("dx-theme", next ? "dark" : "light");
  };
  return (
    <Button variant="outline" size="icon" onClick={toggle} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}>
      {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}

const MODEL_CHIP = {
  not_loaded: { tone: "default", text: "Model not loaded", pulse: false },
  loading: { tone: "warning", text: "Model loading", pulse: true },
  ready: { tone: "success", text: "Model ready", pulse: true },
  unavailable: { tone: "critical", text: "Model not configured", pulse: false },
} as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { state } = useStore();
  const chip = MODEL_CHIP[useDetectorStatus()];
  return (
    <SidebarProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Skip to content
      </a>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <Link to="/" className="flex items-center gap-2 rounded-md p-1">
            <Logo />
            <span className="min-w-0 group-data-[collapsible=icon]:hidden">
              <span className="block font-display text-xl font-bold uppercase leading-none tracking-wider text-sidebar-foreground">
                Disaster<span className="text-sidebar-primary">X</span> AI
              </span>
              <span className="block truncate text-[11px] text-sidebar-foreground/70">Disaster assessment and response</span>
            </span>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <nav aria-label="Main">
            <NavMenu />
          </nav>
        </SidebarContent>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-w-0 bg-transparent">
        <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/90 px-3 backdrop-blur-sm sm:px-5">
          <SidebarTrigger aria-label="Toggle navigation" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{state.incident.name}</p>
            <p className="truncate text-xs capitalize text-muted-foreground">{state.incident.disasterType} incident · session data only</p>
          </div>
          {state.sampleLoaded ? <Tag tone="warning">Sample scenario</Tag> : null}
          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
            <StatusDot tone={chip.tone} pulse={chip.pulse} />
            {chip.text}
          </span>
          <ThemeToggle />
        </div>
        <main id="main" className="mx-auto w-full max-w-[1500px] flex-1 px-3 py-6 sm:px-6">
          {children}
        </main>
        <footer className="border-t px-6 py-3 text-xs text-muted-foreground">
          See the Disaster. Understand the Impact. Coordinate the Response. Decision support only — recommendations are not dispatches.
        </footer>
      </SidebarInset>
    </SidebarProvider>
  );
}
