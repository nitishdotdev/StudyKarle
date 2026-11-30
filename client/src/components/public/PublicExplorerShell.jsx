import React from "react";
import { Link, NavLink } from "react-router-dom";
const years = [1, 2, 3, 4];
export default function PublicExplorerShell({ children }) {
  return <div className="min-h-screen bg-background">
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-border-subtle bg-white p-4 lg:flex">
      <Link to="/explore" className="mb-7 flex items-center gap-3 px-2 py-3"><span className="material-symbols-outlined rounded-lg bg-primary-container p-2 text-white">school</span><span className="font-headline-md font-bold text-primary">StudyKarle</span></Link>
      <nav className="flex-1 space-y-1" aria-label="Public resource navigation">
        <NavLink end to="/explore" className="explore-nav">Browse Resources</NavLink>
        {years.map((year) => <NavLink key={year} to={'/explore?year=' + year} className="explore-nav">Year {year}</NavLink>)}
        <NavLink to="/explore/search" className="explore-nav">Search</NavLink>
        <NavLink to="/access/guest" className="explore-nav">Get Access</NavLink>
        <Link to="/contact" className="explore-nav">Help &amp; Support</Link>
      </nav>
      <div className="border-t border-border-subtle pt-3"><Link to="/login" className="explore-nav">Login</Link><Link to="/signup" className="explore-nav">Signup</Link></div>
    </aside>
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border-subtle bg-white px-4 py-3 lg:ml-64"><Link to="/explore" className="font-headline-md font-bold text-primary lg:hidden">StudyKarle</Link><div className="ml-auto flex gap-3"><Link className="text-primary" to="/login">Login</Link><Link className="rounded-lg bg-primary px-3 py-1.5 text-white" to="/signup">Signup</Link></div></header>
    <main className="mx-auto w-full max-w-container px-4 py-6 pb-24 lg:ml-64 lg:px-8">{children}</main>
  </div>;
}
