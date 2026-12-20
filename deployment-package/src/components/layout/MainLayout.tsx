import { ReactNode } from "react";
import { Header } from "./Header";

interface MainLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
}

/**
 * MainLayout — wraps page content with a Header and padding.
 * The Sidebar is rendered once by AppShell (the parent layout route),
 * so it is NOT included here. This prevents Sidebar from remounting
 * on every page navigation.
 */
export function MainLayout({ children, title, subtitle }: MainLayoutProps) {
  return (
    <>
      <Header title={title} subtitle={subtitle} />
      <main className="p-6">{children}</main>
    </>
  );
}
