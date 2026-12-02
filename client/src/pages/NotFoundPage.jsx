import React from 'react';
import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import Seo from '../components/seo/Seo';
import useAuth from '../hooks/useAuth';

export default function NotFoundPage() {
  const { isAuthenticated, loading } = useAuth();
  // Until the session check finishes, offer the public actions so the page
  // never shows a signed-in link to a visitor who is not signed in.
  const signedIn = !loading && isAuthenticated;

  return (
    <>
      <Seo
        path="/not-found"
        noindex
        omitCanonical
        title="Page not found | StudyKarle"
        description="The StudyKarle page you requested does not exist or has moved."
      />
      <main className="min-h-screen flex flex-col items-center justify-center bg-background px-4 py-16 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-low" aria-hidden="true">
          <span className="material-symbols-outlined text-[32px] text-text-muted">search_off</span>
        </div>
        <p className="mb-1 text-label-md text-text-muted">Error 404</p>
        <h1 className="mb-2 font-headline-xl text-headline-xl text-text-primary">Page not found</h1>
        <p className="mb-8 max-w-sm text-body-md text-text-secondary">
          The link may be mistyped or outdated, or the page may have moved. Use one of the options below to continue.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {signedIn ? (
            <>
              <Link to="/dashboard">
                <Button icon="dashboard">Go to dashboard</Button>
              </Link>
              <Link to="/search">
                <Button variant="secondary" icon="search">Search notes</Button>
              </Link>
            </>
          ) : (
            <>
              <Link to="/">
                <Button icon="home">Back to home</Button>
              </Link>
              <Link to="/explore">
                <Button variant="secondary" icon="search">Browse resources</Button>
              </Link>
            </>
          )}
        </div>
      </main>
    </>
  );
}
