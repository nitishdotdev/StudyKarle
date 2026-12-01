import React, { useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/layout/AppShell";
import FolderGrid from "../components/drive/FolderGrid";
import MaterialGrid from "../components/drive/MaterialGrid";
import ContinueStudyingSection from "../components/drive/ContinueStudyingSection";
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
import { publicRoot, publicFolder, publicThumbnailUrl } from "../api/publicLibraryApi";
import { classifyLoadState, LOAD_STATES } from "../utils/uiState";
import { readRecentResources, rememberResource, clearRecentResources } from "../utils/recentResources";

// One dashboard for students and guests. Signed-in students read the drive
// mirror; guests read the public catalog. Both use the same layout, cards and
// load states. Only the data source and link targets change by role.
//
// Routes: /dashboard (students, protected), /explore and /explore/f/:id/:slug
// (guests and public URLs). Backend access rules still apply to every file.

const GUEST_SEO_ROOT = {
  path: "/explore",
  title: "Browse Academic Resources | StudyKarle",
  description: "Browse engineering notes, previous-year papers, assignments and study materials across all four academic years.",
};

function folderHref(folder) {
  return "/explore/f/" + folder.nodeId + "/" + folder.slug;
}

function fileHref(file) {
  return "/access/guest?resource=" + encodeURIComponent(file.nodeId);
}

function detailsHref(file) {
  return "/resource/" + encodeURIComponent(file.nodeId) + "/" + file.slug;
}

function thumbnailFor(file) {
  return publicThumbnailUrl(file.nodeId);
}

function LibraryDashboard({ isGuest, nodeId, year }) {
  const loader = function () {
    if (!isGuest) return fetchDriveRoot();
    return nodeId ? publicFolder(nodeId) : publicRoot();
  };
  const { data, loading, error, errorStatus, errorDetails, reload, refreshing } = useFetch(loader, [isGuest, nodeId]);
  const showSkeleton = useDelayedFlag(loading && !data, 200);
  const [recent, setRecent] = useState([]);

  useEffect(
    function () {
      setRecent(isGuest ? readRecentResources() : []);
    },
    [isGuest, nodeId]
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

  const isRootView = isGuest && !nodeId && !year;
  // "Browse Resources" heads the resource section for guests and students alike;
  // folder context is shown through the breadcrumb trail.
  const heading = "Browse Resources";
  const searchPath = isGuest ? "/explore/search" : "/search";

  return (
    <AppShell>
      {isGuest && data && data.seo ? <Seo {...data.seo} /> : null}
      {isGuest && !nodeId ? <Seo path={GUEST_SEO_ROOT.path} title={GUEST_SEO_ROOT.title} description={GUEST_SEO_ROOT.description} /> : null}

      <section>
        {isGuest && data && data.ancestors && data.ancestors.length ? (
          <nav className="mb-4 text-sm text-text-secondary" aria-label="Breadcrumb">
            {data.ancestors.map(function (a) {
              return (
                <Link key={a.nodeId} to={folderHref(a)} className="mr-2 underline">
                  {a.name}
                </Link>
              );
            })}
          </nav>
        ) : null}

        <h1 className="mb-5 font-headline-lg text-headline-lg text-text-primary">{heading}</h1>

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
            {isRootView && recent.length > 0 ? (
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-headline-sm text-headline-sm text-text-primary">Recently Viewed</h3>
                  <button
                    type="button"
                    className="text-sm text-primary"
                    onClick={function () {
                      clearRecentResources();
                      setRecent([]);
                    }}
                  >
                    Clear history
                  </button>
                </div>
                <div className="mt-4">
                  <MaterialGrid
                    files={recent}
                    hrefFor={fileHref}
                    detailsHrefFor={detailsHref}
                    thumbnailFor={thumbnailFor}
                    onSelect={rememberResource}
                  />
                </div>
              </div>
            ) : null}
            {folders.length > 0 ? (
              <div>
                <h3 className="font-headline-sm text-headline-sm text-text-primary mb-4">Folders</h3>
                <FolderGrid folders={folders} hrefFor={isGuest ? folderHref : undefined} />
              </div>
            ) : null}
            {files.length > 0 ? (
              <div>
                <h3 className="font-headline-sm text-headline-sm text-text-primary mb-4">Files</h3>
                <MaterialGrid
                  files={files}
                  hrefFor={isGuest ? fileHref : undefined}
                  detailsHrefFor={isGuest ? detailsHref : undefined}
                  thumbnailFor={isGuest ? thumbnailFor : undefined}
                  onSelect={isGuest ? rememberResource : undefined}
                />
              </div>
            ) : null}
          </div>
        )}
      </section>

      {isGuest ? null : <ContinueStudyingSection />}
    </AppShell>
  );
}

export default function DashboardPage() {
  const { isAuthenticated, isAdmin } = useAuth();
  const { nodeId } = useParams();
  const [params] = useSearchParams();

  if (isAdmin) {
    return <Navigate to="/admin" replace />;
  }
  // Signed-in students who open a public folder URL continue in the drive view.
  if (isAuthenticated && nodeId) {
    return <Navigate to={"/drive/folder/" + encodeURIComponent(nodeId)} replace />;
  }
  return <LibraryDashboard isGuest={!isAuthenticated} nodeId={nodeId} year={params.get("year")} />;
}
