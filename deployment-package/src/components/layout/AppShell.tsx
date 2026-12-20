import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { SidebarCollapseProvider, useSidebarCollapse } from "@/contexts/SidebarCollapseContext";
import { cn } from "@/lib/utils";

function AppShellInner() {
  const { isCollapsed } = useSidebarCollapse();
  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <div
        className={cn(
          "transition-all duration-300 ease-in-out",
          isCollapsed ? "pl-16" : "pl-64"
        )}
      >
        <Outlet />
      </div>
    </div>
  );
}

/**
 * AppShell — persistent layout shell.
 * Sidebar renders ONCE and never unmounts during navigation.
 * SidebarCollapseProvider syncs collapsed state between Sidebar and content area.
 */
export function AppShell() {
  return (
    <SidebarCollapseProvider>
      <AppShellInner />
    </SidebarCollapseProvider>
  );
}
