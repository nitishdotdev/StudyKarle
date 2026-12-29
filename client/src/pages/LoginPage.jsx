import React, { useEffect, useSyncExternalStore } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import LoginForm from "../components/auth/LoginForm";
import { authReturnQuery, isSafeReturnPath, readReturnTo } from "../utils/sessionReturn";
import useAuth from "../hooks/useAuth";
import { useToast } from "../context/ToastContext";
import LoginImage from "../assets/illustrations/login.png";

// Keep one image node and one source. Native picture candidate reselection or
// mounting/unmounting the illustration can restart a pending browser request.
// The mobile source is inline and never initiates an artwork transfer.
const loginArtworkQuery = "(min-width: 768px)";
const transparentArtwork = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function subscribeArtwork(change) {
  const media = window.matchMedia(loginArtworkQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
const desktopArtwork = () => window.matchMedia(loginArtworkQuery).matches;
const noArtwork = () => false;

function Icon({ name, className = "" }) {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-outlined leading-none ${className}`}
      style={{ fontVariationSettings: "'FILL' 1" }}
    >
      {name}
    </span>
  );
}

export default function LoginPage() {
  const { isAuthenticated, loading } = useAuth();
  const toast = useToast();
  const showArtwork = useSyncExternalStore(subscribeArtwork, desktopArtwork, noArtwork);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(function () {
    const error = searchParams.get("error");
    if (error) {
      toast.error(error);
      searchParams.delete("error");
      setSearchParams(searchParams, { replace: true });
    }
  }, []);

  const redirect = searchParams.get("returnTo");
  const redirectTo = isSafeReturnPath(redirect) ? redirect : readReturnTo();

  if (!loading && isAuthenticated) {
    return <Navigate to={redirectTo || "/dashboard"} replace />;
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-text-primary">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-secondary/10 blur-3xl" />
      </div>

      <div className="flex min-h-screen items-center justify-center p-4 py-10 sm:p-6">
        <main className="flex min-h-[600px] w-full max-w-[1000px] flex-col overflow-hidden rounded-[1.75rem] border border-border-subtle bg-white shadow-[0_20px_60px_-15px_rgba(15,23,42,0.15)] md:flex-row">
          <section className="relative hidden flex-col justify-between overflow-hidden bg-surface-container-low p-10 md:flex md:w-1/2">
            <div
              aria-hidden="true"
              className="absolute right-0 top-0 h-64 w-64 -translate-y-1/3 translate-x-1/3 rounded-full bg-primary/10 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="absolute bottom-0 left-0 h-56 w-56 -translate-x-1/3 translate-y-1/3 rounded-full bg-secondary/10 blur-3xl"
            />

            <div className="relative z-10">
              <Link to="/" className="mb-10 inline-flex items-center gap-2.5">
                <img src="/studykarle-logo.svg" alt="" width="40" height="40" className="h-10 w-10 shrink-0 object-contain" />
                <span className="text-headline-md font-semibold tracking-tight text-primary">
                  StudyKarle
                </span>
              </Link>

              <h2 className="font-headline-xl text-headline-xl leading-tight text-text-primary">
                Welcome back!
              </h2>

              <div className="mt-8 flex flex-col items-center">
                <img
                  src={showArtwork ? LoginImage : transparentArtwork}
                  alt="Book catalogue illustration"
                  className="max-h-[260px] w-full max-w-[360px] object-contain drop-shadow-[0_16px_30px_rgba(15,23,42,0.12)]"
                />
              </div>

              <p className="mx-auto mt-6 max-w-[320px] text-center text-body-sm italic leading-relaxed text-text-secondary">
                "The beautiful thing about learning is that no one can take it
                away from you."
              </p>
            </div>
          </section>

          <section className="flex w-full flex-col justify-center p-6 sm:p-10 md:w-1/2">
            <div className="mx-auto w-full max-w-md">
              <a href="/">
                <div className="mb-8 flex items-center justify-center gap-2.5 md:hidden">
                  <img src="/studykarle-logo.svg" alt="" width="40" height="40" className="h-10 w-10 shrink-0 object-contain" />
                  <span className="text-headline-md font-semibold tracking-tight text-primary">
                    StudyKarle
                  </span>
                </div>
              </a>

              <div className="mb-7">
                <h2 className="font-headline-lg text-headline-lg text-text-primary">
                  Log in to your account
                </h2>
              </div>

              <LoginForm redirectTo={redirectTo} />

              <p className="mt-8 text-center text-body-sm text-text-muted">
                Don't have an account?{" "}
                <Link
                  to={"/signup" + authReturnQuery(redirectTo)}
                  className="font-semibold text-primary hover:underline"
                >
                  Sign up
                </Link>
              </p>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
