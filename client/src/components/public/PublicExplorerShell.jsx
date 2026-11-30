import React from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

const years = [1, 2, 3, 4];
const links = [
  { label: "Browse Resources", path: "/explore" },
  ...years.map((year) => ({ label: "Year " + year, path: "/explore?year=" + year })),
  { label: "Search", path: "/explore/search" },
  { label: "Community Upload", path: "/community-upload" },
  { label: "Get Access", path: "/access/guest" },
  { label: "Help & Support", path: "/contact" },
];

function ResourceNavigation() {
  const { pathname, search } = useLocation();

  return (
    <nav className="flex-1 space-y-1" aria-label="Public resource navigation">
      {links.map(({ label, path }) => {
        if (path.startsWith("/explore?") || path === "/explore") {
          const active = pathname + search === path;
          return <Link key={path} to={path} aria-current={active ? "page" : undefined} className={active ? "explore-nav active" : "explore-nav"}>{label}</Link>;
        }
        return <NavLink key={path} to={path} className="explore-nav">{label}</NavLink>;
      })}
    </nav>
  );
}

function AccountLinks() {
  return (
    <div className="border-t border-border-subtle pt-3">
      <Link to="/login" className="explore-nav">Login</Link>
      <Link to="/signup" className="explore-nav">Sign Up</Link>
    </div>
  );
}

export default function PublicExplorerShell({ children }) {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-background">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3">Skip to main content</a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col overflow-y-auto border-r border-border-subtle bg-white p-4 lg:flex">
        <Link to="/explore" className="mb-7 flex items-center gap-3 px-2 py-3">
          <span aria-hidden="true" className="material-symbols-outlined rounded-lg bg-primary-container p-2 text-white">school</span>
          <span className="font-headline-md font-bold text-primary">StudyKarle</span>
        </Link>
        <ResourceNavigation />
        <AccountLinks />
      </aside>
      <div className="lg:ml-64">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border-subtle bg-white px-4 py-3 lg:justify-end">
          <Link to="/explore" className="font-headline-md font-bold text-primary lg:hidden">StudyKarle</Link>
          <details key={location.key} className="lg:hidden">
            <summary className="cursor-pointer rounded-lg px-3 py-2 text-primary">Menu</summary>
            <div className="absolute inset-x-0 top-full max-h-[75vh] overflow-y-auto border-b border-border-subtle bg-white p-4 shadow-lg">
              <ResourceNavigation />
              <AccountLinks />
            </div>
          </details>
          <div className="hidden gap-3 lg:flex">
            <Link className="text-primary" to="/login">Login</Link>
            <Link className="rounded-lg bg-primary px-3 py-1.5 text-white" to="/signup">Sign Up</Link>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-container px-4 py-6 pb-24 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
