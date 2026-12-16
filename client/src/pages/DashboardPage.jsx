import React, { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/layout/AppShell";
import DriveBrowsePage from "./DriveBrowsePage";
import FolderGrid from "../components/drive/FolderGrid";
import MaterialGrid from "../components/drive/MaterialGrid";
import Seo from "../components/seo/Seo";
import Skeleton from "../components/common/Skeleton";
import ErrorState from "../components/common/ErrorState";
import EmptyState from "../components/common/EmptyState";
import NotFoundState from "../components/common/NotFoundState";
import SlowLoadNotice from "../components/common/SlowLoadNotice";
import RefreshErrorBanner from "../components/common/RefreshErrorBanner";
import Button from "../components/common/Button";
import useAuth from "../hooks/useAuth";
import useFetch from "../hooks/useFetch";
import useDelayedFlag from "../hooks/useDelayedFlag";
import { fetchDriveRoot } from "../api/driveApi";
import { publicRoot, publicThumbnailUrl } from "../api/publicLibraryApi";
import { classifyLoadState, LOAD_STATES } from "../utils/uiState";
import { readRecentResources, rememberResource, clearRecentResources } from "../utils/recentResources";
import { academicDiscoveryLinks } from "../content/academic-collections.mjs";

// One dashboard for students and guests. Signed-in students read the drive
// mirror; guests read the public catalog. Both use the same layout, cards and
// load states. Only the data source and link targets change by role.
//
// Root routes: /dashboard (students) and /explore (guests).
// Nested folders for both roles use DriveBrowsePage; access rules still apply.

const GUEST_SEO_ROOT = {
  path: "/explore",
  title: "Browse Engineering Notes and PYQs by Year | StudyKarle",
  description: "Browse engineering notes, previous-year question papers, assignments and lab materials by year and subject on StudyKarle.",
};

function folderHref(folder) {
  return "/explore/f/" + encodeURIComponent(folder.nodeId) + "/" + folder.slug;
}

function fileHref(file) {
  return "/access/guest?resource=" + encodeURIComponent(file.nodeId);
}

function thumbnailFor(file) {
  return publicThumbnailUrl(file.nodeId);
}

function LibraryDashboard({ isGuest, year, userId }) {
  const { pathname } = useLocation();
  const loader = function () {
    if (!isGuest) return fetchDriveRoot();
    return publicRoot();
  };
  const { data, loading, error, errorStatus, errorDetails, reload, refreshing } = useFetch(loader, [isGuest]);
  const showSkeleton = useDelayedFlag(loading && !data, 200);
  const historyEnabled = isGuest || userId != null;
  const [recent, setRecent] = useState(() => historyEnabled ? readRecentResources(userId) : []);

  useEffect(
    function () {
      setRecent(historyEnabled ? readRecentResources(userId) : []);
    },
    [historyEnabled, userId]
  );

  const allFolders = data ? data.folders || [] : [];
  const allFiles = data ? data.files || [] : [];
  // The year filter applies to guest folder listings only, as before.
  const folders = isGuest && year ? allFolders.filter((f) => String(f.academicYear) === year) : allFolders;
  const files = isGuest && year ? [] : allFiles;
  const state = classifyLoadState({
    loading: loading,
    error: error,
    hasData: !!data,
    isEmpty: folders.length === 0 && files.length === 0,
    refreshing: refreshing,
  });

  const isRootView = historyEnabled && (!isGuest || !year);
  function recordRecent(file) {
    if (historyEnabled) setRecent(rememberResource(file, userId));
  }
  // "Browse Resources" heads the resource section for guests and students alike;
  // folder context is shown through the breadcrumb trail.
  const heading = "Browse Resources";
  const searchPath = isGuest ? "/explore/search" : "/search";

  return (
    <AppShell iconScope={isGuest && pathname === "/explore" ? "subset" : undefined}>
      {isGuest
        ? <Seo {...GUEST_SEO_ROOT} />
        : <Seo path="/dashboard" title="Dashboard | StudyKarle" noindex omitCanonical />}

      <section>
        <h1 className="mb-5 font-headline-lg text-headline-lg text-text-primary">{heading}</h1>

        {isGuest && !year ? (
          <nav aria-label="Academic collections" className="mb-6">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {academicDiscoveryLinks.map(({ path, label, reloadDocument }) => (
                <li key={path}><Link className="text-primary underline" to={path} reloadDocument={reloadDocument}>{label}</Link></li>
              ))}
            </ul>
          </nav>
        ) : null}

        <SlowLoadNotice active={loading && !data} onRetry={reload} />
        {error && data ? (
          <RefreshErrorBanner message="Couldn't refresh your library." onRetry={reload} />
        ) : null}

        {state === LOAD_STATES.LOADING && showSkeleton ? (
          <Skeleton type="card" count={4} label="Loading your library" />
        ) : state === LOAD_STATES.LOADING ? (
          <div className="min-h-[12rem]" aria-busy="true" />
        ) : state === LOAD_STATES.ERROR ? (
          errorStatus === 404 ? (
            <NotFoundState title="Library not found" message={error} />
          ) : (
            <ErrorState
              error={{ status: errorStatus, message: error, details: errorDetails }}
              onRetry={reload}
              preserveHint={data ? "Your previously loaded library is still on screen." : undefined}
            />
          )
        ) : state === LOAD_STATES.EMPTY ? (
          <EmptyState
            icon="folder_open"
            title="No resources yet"
            description="Folders and files added by your administrators will appear here. Search if you already know a topic name."
            action={
              <Link to={searchPath}>
                <Button icon="search">Explore notes</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-8">
            {refreshing ? (
              <p className="sr-only" aria-live="polite">
                Refreshing library
              </p>
            ) : null}
            {folders.length > 0 ? (
              <div>
                <h2 className="font-headline-sm text-headline-sm text-text-primary mb-4">Folders</h2>
                <FolderGrid folders={folders} hrefFor={isGuest ? folderHref : undefined} />
              </div>
            ) : null}
            {files.length > 0 ? (
              <div>
                <h2 className="font-headline-sm text-headline-sm text-text-primary mb-4">Files</h2>
                <MaterialGrid
                  files={files}
                  hrefFor={isGuest ? fileHref : undefined}
                  thumbnailFor={isGuest ? thumbnailFor : undefined}
                  onSelect={historyEnabled ? recordRecent : undefined}
                />
              </div>
            ) : null}
            {isRootView && recent.length > 0 ? (
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="font-headline-sm text-headline-sm text-text-primary">Recently Viewed</h2>
                  <button
                    type="button"
                    className="text-sm text-primary"
                    onClick={function () {
                      clearRecentResources(userId);
                      setRecent([]);
                    }}
                  >
                    Clear history
                  </button>
                </div>
                <div className="mt-4">
                  <MaterialGrid
                    files={recent}
                    hrefFor={isGuest ? fileHref : undefined}
                    thumbnailFor={isGuest ? thumbnailFor : undefined}
                    onSelect={recordRecent}
                  />
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>

    </AppShell>
  );
}

export default function DashboardPage() {
  const { isAuthenticated, isAdmin, user } = useAuth();
  const { nodeId } = useParams();
  const [params] = useSearchParams();

  if (isAdmin) {
    return <Navigate to="/admin" replace />;
  }
  // Signed-in students who open a public folder URL continue in the drive view.
  if (isAuthenticated && nodeId) {
    return <Navigate to={"/drive/folder/" + encodeURIComponent(nodeId)} replace />;
  }
  if (nodeId) return <DriveBrowsePage isGuest />;
  const userId = isAuthenticated ? user?.id : undefined;
  return <LibraryDashboard key={isAuthenticated ? "student:" + userId : "guest"} isGuest={!isAuthenticated} userId={userId} year={params.get("year")} />;
}
