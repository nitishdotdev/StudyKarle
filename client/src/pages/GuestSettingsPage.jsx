import React from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/layout/AppShell";
import { GUEST_SETTINGS_LINKS } from "../utils/constants";

export default function GuestSettingsPage() {
  return (
    <AppShell>
      <h1 className="mb-1 font-headline-xl text-headline-xl text-text-primary">Settings</h1>
      <p className="mb-6 text-body-md text-text-secondary">Support and account options.</p>

      <section aria-labelledby="guest-support-heading" className="mb-8 space-y-3">
        <h2 id="guest-support-heading" className="font-headline-md text-headline-md text-text-primary">Support</h2>
        <nav aria-label="Support links" className="grid gap-2">
          {GUEST_SETTINGS_LINKS.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className="flex items-center gap-3 rounded-xl border border-border-subtle bg-white p-4 text-text-primary"
            >
              <span className="material-symbols-outlined text-primary" aria-hidden="true">{link.icon}</span>
              {link.label}
            </Link>
          ))}
        </nav>
      </section>

      <section aria-labelledby="guest-account-heading" className="space-y-3">
        <h2 id="guest-account-heading" className="font-headline-md text-headline-md text-text-primary">Account</h2>
        <div className="flex flex-wrap gap-3">
          <Link to="/login" className="rounded-lg bg-primary px-5 py-2.5 text-white">Login</Link>
          <Link to="/signup" className="rounded-lg border border-border-subtle bg-white px-5 py-2.5 text-text-primary">Sign Up</Link>
        </div>
      </section>
    </AppShell>
  );
}
