import React from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import AppShell from "../components/layout/AppShell";
import Breadcrumbs from "../components/common/Breadcrumbs";
import Skeleton from "../components/common/Skeleton";
import ErrorState from "../components/common/ErrorState";
import EmptyState from "../components/common/EmptyState";
import NotFoundState from "../components/common/NotFoundState";
import SlowLoadNotice from "../components/common/SlowLoadNotice";
import RefreshErrorBanner from "../components/common/RefreshErrorBanner";
import Button from "../components/common/Button";
import FolderGrid from "../components/drive/FolderGrid";
import MaterialGrid from "../components/drive/MaterialGrid";
import useFetch from "../hooks/useFetch";
import useAuth from "../hooks/useAuth";
import useDelayedFlag from "../hooks/useDelayedFlag";
import { fetchDriveRoot, fetchDriveFolder } from "../api/driveApi";
import { publicRoot, publicFolder, publicThumbnailUrl } from "../api/publicLibraryApi";
import Seo from "../components/seo/Seo";
import { useInitialCatalog } from "../components/seo/InitialCatalog";
import StudySections from "../components/seo/StudySections";
import { rememberResource } from "../utils/recentResources";
import { classifyLoadState, LOAD_STATES } from "../utils/uiState";

export default function DriveBrowsePage({ isGuest = false }) {
  const { nodeId } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const recordRecent = (file) => {
    if (isGuest) rememberResource(file);
    else if (user?.role === "student" && user.id != null) rememberResource(file, user.id);
  };
  const isRoot = !nodeId;

  const { data, loading, error, errorStatus, errorDetails, reload, refreshing } = useFetch(function () {
    if (isGuest) return isRoot ? publicRoot() : publicFolder(nodeId);
    return isRoot ? fetchDriveRoot() : fetchDriveFolder(nodeId);
  }, [isGuest, nodeId]);
  const showSkeleton = useDelayedFlag(loading && !data, 200);

  const initial = useInitialCatalog(isGuest && !isRoot && !data, errorStatus);
  if (initial) return initial;

  const node = data && data.node;
  const seo = isGuest ? data?.seo : null;
  const initialCatalog = document.getElementById("root")?.dataset;
  const loadingCopy = isGuest && loading && !data && initialCatalog?.catalogPath === pathname
    ? initialCatalog : null;
  const heading = seo?.heading || loadingCopy?.catalogHeading || (node ? node.name : isRoot ? "Library" : "Folder");
  const answer = seo?.answer || loadingCopy?.catalogAnswer;
  const parent = data && data.parent;
  const ancestors = (data && data.ancestors) || [];
  const folders = (data && data.folders) || [];
  const files = (data && data.files) || [];
  const state = classifyLoadState({
    loading: loading,
    error: error,
    hasData: !!data,
    isEmpty: folders.length === 0 && files.length === 0,
    refreshing: refreshing,
  });

  const libraryPath = isGuest ? "/explore" : "/drive";
  const folderHref = (folder) => isGuest
    ? "/explore/f/" + encodeURIComponent(folder.nodeId) + "/" + folder.slug
    : "/drive/folder/" + folder.nodeId;
  const fileHref = (file) => "/access/guest?resource=" + encodeURIComponent(file.nodeId);

  function handleBack() {
    navigate(parent ? folderHref(parent) : libraryPath);
  }

  const breadcrumbs = isRoot ? [{ label: "Library" }] : [{ label: "Library", to: libraryPath }]
    .concat(
      ancestors.map(function (a) {
        return { label: a.name, to: folderHref(a) };
      })
    )
    .concat([{ label: node ? node.name : "..." }]);

  return (
    <AppShell>
      {seo && <Seo {...seo} />}
      <div className="flex items-center gap-3 mb-4">
        {!isRoot ? (
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back to parent folder"
            className="shrink-0 w-11 h-11 rounded-lg border border-border-subtle bg-white flex items-center justify-center text-text-secondary hover:bg-surface-low transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              arrow_back
            </span>
          </button>
        ) : null}
        <div className="flex-1 min-w-0">
          <Breadcrumbs items={breadcrumbs} homePath={isGuest ? "/explore" : "/dashboard"} />
        </div>
      </div>

      <div className="mb-stack-lg">
        <h1 className="font-headline-lg text-headline-lg text-text-primary mb-1 break-words">
          {heading}
        </h1>
        {answer && (
          <p className="max-w-3xl text-body-md text-text-secondary">{answer}</p>
        )}
      </div>

      <SlowLoadNotice active={loading && !data} onRetry={reload} />
      {error && data ? (
        <RefreshErrorBanner message="Couldn't refresh this folder." onRetry={reload} />
      ) : null}

      {state === LOAD_STATES.LOADING && showSkeleton ? (
        <div className="space-y-4">
          <Skeleton type="row" count={1} label="Loading folder" />
          <Skeleton type="card" count={4} />
        </div>
      ) : state === LOAD_STATES.LOADING ? (
        <div className="min-h-[12rem]" aria-busy="true" />
      ) : state === LOAD_STATES.ERROR ? (
        errorStatus === 404 ? (
          <NotFoundState title="Folder not found" message={error} />
        ) : (
          <ErrorState
            error={{ status: errorStatus, message: error, details: errorDetails }}
            onRetry={reload}
            onBack={handleBack}
            preserveHint={data ? "This folder's previous contents are still visible." : undefined}
          />
        )
      ) : state === LOAD_STATES.EMPTY ? (
        <EmptyState
          icon="folder_open"
          title={isRoot ? "This library has no content yet" : "This folder is empty"}
          description={
            isRoot
              ? "When administrators add folders and files, they will appear here."
              : "Nothing has been published in this folder yet. Go back and try another folder."
          }
          action={
            isRoot ? (
              <Button icon="search" onClick={function () { navigate(isGuest ? "/explore/search" : "/search"); }}>
                Search notes
              </Button>
            ) : (
              <Button variant="secondary" icon="arrow_back" onClick={handleBack}>
                Go back
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-8">
          {seo?.studySections && (
            <a href="#folder-contents" className="inline-block text-primary underline underline-offset-2">
              Jump to all resources
            </a>
          )}
          <StudySections sections={seo?.studySections} />
          {folders.length > 0 ? (
            <div>
              <h2 id="folder-contents" className="scroll-mt-20 font-headline-sm text-headline-sm text-text-primary mb-4">Folders</h2>
              <FolderGrid folders={folders} hrefFor={isGuest ? folderHref : undefined} labels={seo?.folderLabels} />
            </div>
          ) : null}
          {files.length > 0 ? (
            <div>
              <h2 id={folders.length ? undefined : "folder-contents"} className="scroll-mt-20 font-headline-sm text-headline-sm text-text-primary mb-4">Files</h2>
              <MaterialGrid
                files={files}
                hrefFor={isGuest ? fileHref : undefined}
                thumbnailFor={isGuest ? (file) => publicThumbnailUrl(file.nodeId) : undefined}
                onSelect={recordRecent}
              />
            </div>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
