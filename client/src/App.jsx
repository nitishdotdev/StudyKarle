import useAuth from "./hooks/useAuth";
import React, { lazy, Suspense, useEffect } from "react";
import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { CatalogStartup } from "./components/seo/InitialCatalog";
import OrganicAnalytics from "./components/seo/OrganicAnalytics";
import { UUID_CACHE_DEFAULT, invalidateLegacyRecentResources } from "./utils/recentResources";
import { invalidateLegacyOfflineNotes } from "./utils/offlineNoteCache";
import { invalidateLegacyPdfPositions } from "./utils/pdfPositionStore";
import { readReturnTo } from "./utils/sessionReturn";


import ProtectedRoute from "./components/auth/ProtectedRoute";
import AdminRoute from "./components/auth/AdminRoute";

import PublicLayout from "./components/layout/PublicLayout";
import AuthLayout from "./components/layout/AuthLayout";
import PageLoader from "./components/common/PageLoader";

// Route-level code splitting: each page is fetched lazily, so the initial
// bundle stays small and only the chunks actually needed are downloaded.
// The heavy PDF viewer (pdf.js) and admin tooling are pulled in only when
// the corresponding routes are visited.
const LandingPage = lazy(function () {
  return import("./pages/LandingPage");
});
const LoginPage = lazy(function () {
  return import("./pages/LoginPage");
});
const SignupPage = lazy(function () {
  return import("./pages/SignupPage");
});
const PaymentPasswordSetupPage = lazy(function () {
  return import("./pages/PaymentPasswordSetupPage");
});
const ForgotPasswordPage = lazy(function () {
  return import("./pages/ForgotPasswordPage");
});
const GoogleCompletePage = lazy(function () {
  return import("./pages/GoogleCompletePage");
});
const GoogleLinkPage = lazy(function () {
  return import("./pages/GoogleLinkPage");
});
const DashboardPage = lazy(function () {
  return import("./pages/DashboardPage");
});
const DriveBrowsePage = lazy(function () {
  return import("./pages/DriveBrowsePage");
});
const DriveFilePage = lazy(function () {
  return import("./pages/DriveFilePage");
});
const DriveSharePage = lazy(function () {
  return import("./pages/DriveSharePage");
});
const NotePreviewPage = lazy(function () {
  return import("./pages/NotePreviewPage");
});
const SearchPage = lazy(function () {
  return import("./pages/SearchPage");
});
const SavedNotesPage = lazy(function () {
  return import("./pages/SavedNotesPage");
});
const ProfilePage = lazy(function () {
  return import("./pages/ProfilePage");
});
const AccessPage = lazy(function () {
  return import("./pages/AccessPage");
});
const PublicSearchPage = lazy(function () { return import("./pages/PublicSearchPage"); });
const PublicResourcePage = lazy(function () { return import("./pages/PublicResourcePage"); });
const GuestSettingsPage = lazy(function () { return import("./pages/GuestSettingsPage"); });
const CommunityUploadPage = lazy(function () { return import("./pages/CommunityUploadPage"); });
const FeedbackPage = lazy(function () { return import("./pages/FeedbackPage"); });
const TemporaryPasswordPage = lazy(function () { return import("./pages/TemporaryPasswordPage"); });
const NotFoundPage = lazy(function () {
  return import("./pages/NotFoundPage");
});
const FeaturesPage = lazy(function () {
  return import("./pages/FeaturesPage");
});
const HowItWorksPage = lazy(function () {
  return import("./pages/HowItWorksPage");
});
const AboutPage = lazy(function () {
  return import("./pages/AboutPage");
});
const ContactPage = lazy(function () {
  return import("./pages/ContactPage");
});
const PrivacyPage = lazy(function () {
  return import("./pages/PrivacyPage");
});
const TermsPage = lazy(function () {
  return import("./pages/TermsPage");
});

const AdminOverviewPage = lazy(function () {
  return import("./pages/admin/AdminOverviewPage");
});
const AdminUploadPage = lazy(function () {
  return import("./pages/admin/AdminUploadPage");
});
const AdminNotesPage = lazy(function () {
  return import("./pages/admin/AdminNotesPage");
});
const AdminSubjectsPage = lazy(function () {
  return import("./pages/admin/AdminSubjectsPage");
});
const AdminUsersPage = lazy(function () {
  return import("./pages/admin/AdminUsersPage");
});
const AdminAnalyticsPage = lazy(function () {
  return import("./pages/admin/AdminAnalyticsPage");
});
const AdminViewHistoryPage = lazy(function () {
  return import("./pages/admin/AdminViewHistoryPage");
});
const AdminPaymentsPage = lazy(function () {
  return import("./pages/admin/AdminPaymentsPage");
});
const AdminCommunitySubmissionsPage = lazy(function () { return import("./pages/admin/AdminCommunitySubmissionsPage"); });
const AdminFeedbackPage = lazy(function () { return import("./pages/admin/AdminFeedbackPage"); });

function SuspenseRoute({ children }) {
  return (
    <Suspense fallback={<CatalogStartup><PageLoader /></CatalogStartup>}>{children}</Suspense>
  );
}

// Old provider-ID bookmarks lead to the general browse entry, never to a
// permanent raw-ID resolver. Private administrator Office slots remain
// separate, non-provider identifiers with their original server-side gate.
function ApplicationResourceRoute({ children, fallback = "/explore", allowOfficeSlot = false }) {
  const { nodeId } = useParams();
  const { isAdmin } = useAuth();
  const uuid = typeof nodeId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nodeId);
  const office = allowOfficeSlot && isAdmin && ["private-office-bfs-docx", "private-office-bfs-pptx"].includes(nodeId);
  return uuid || office ? children : <Navigate to={fallback} replace />;
}

export default function App({ initialLandingPage: InitialLandingPage, initialYear } = {}) {
  const { isAdmin, isAuthenticated } = useAuth();
  useEffect(() => {
    if (!UUID_CACHE_DEFAULT) return;
    invalidateLegacyRecentResources();
    invalidateLegacyOfflineNotes();
    invalidateLegacyPdfPositions();
    readReturnTo(); // Remove only obsolete session-navigation metadata.
  }, []);

  return (
    <>
      <Routes>
      <Route element={<PublicLayout initialYear={initialYear} />}>
        <Route path="/" element={InitialLandingPage ? <InitialLandingPage /> : <SuspenseRoute><LandingPage /></SuspenseRoute>} />
        <Route path="/courses" element={<Navigate to="/explore" replace />} />
        <Route path="/courses/:slug" element={<Navigate to="/explore" replace />} />
        <Route path="/features" element={<SuspenseRoute><FeaturesPage /></SuspenseRoute>} />
        <Route path="/how-it-works" element={<SuspenseRoute><HowItWorksPage /></SuspenseRoute>} />
        <Route path="/about" element={<SuspenseRoute><AboutPage /></SuspenseRoute>} />
        <Route path="/contact" element={<SuspenseRoute><ContactPage /></SuspenseRoute>} />
        <Route path="/privacy" element={<SuspenseRoute><PrivacyPage /></SuspenseRoute>} />
        <Route path="/terms" element={<SuspenseRoute><TermsPage /></SuspenseRoute>} />
        {/* Public, token-gated share links (separate from the authenticated file page) */}
        <Route path="/drive/share/:token" element={<SuspenseRoute><DriveSharePage /></SuspenseRoute>} />
      </Route>
      <Route path="/explore" element={<SuspenseRoute><DashboardPage /></SuspenseRoute>} />
      <Route path="/explore/f/:nodeId/:slug" element={<ApplicationResourceRoute><SuspenseRoute><DashboardPage /></SuspenseRoute></ApplicationResourceRoute>} />
      <Route path="/settings" element={isAuthenticated ? <Navigate to="/profile" replace /> : <SuspenseRoute><GuestSettingsPage /></SuspenseRoute>} />
      <Route path="/explore/search" element={<SuspenseRoute><PublicSearchPage /></SuspenseRoute>} />
      <Route path="/resource/:nodeId/:slug" element={<ApplicationResourceRoute><SuspenseRoute><PublicResourcePage /></SuspenseRoute></ApplicationResourceRoute>} />
      <Route path="/access/guest" element={<SuspenseRoute><AccessPage /></SuspenseRoute>} />
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<SuspenseRoute><LoginPage /></SuspenseRoute>} />
        <Route path="/signup" element={<SuspenseRoute><SignupPage /></SuspenseRoute>} />
        <Route path="/auth/setup-password" element={<SuspenseRoute><PaymentPasswordSetupPage /></SuspenseRoute>} />
        <Route path="/forgot-password" element={<SuspenseRoute><ForgotPasswordPage /></SuspenseRoute>} />
        <Route path="/auth/google/complete" element={<SuspenseRoute><GoogleCompletePage /></SuspenseRoute>} />
        <Route path="/auth/google/link" element={<SuspenseRoute><GoogleLinkPage /></SuspenseRoute>} />
      </Route>
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            {isAdmin ? <Navigate to="/admin" replace /> : <SuspenseRoute><DashboardPage /></SuspenseRoute>}
          </ProtectedRoute>
        }
      />
      <Route path="/change-password" element={<ProtectedRoute><SuspenseRoute><TemporaryPasswordPage /></SuspenseRoute></ProtectedRoute>} />
      <Route
        path="/drive"
        element={
          <ProtectedRoute>
            <SuspenseRoute><DriveBrowsePage /></SuspenseRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/drive/folder/:nodeId"
        element={
          <ProtectedRoute>
            <ApplicationResourceRoute fallback="/drive"><SuspenseRoute><DriveBrowsePage /></SuspenseRoute></ApplicationResourceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/drive/file/:nodeId"
        element={
          <ProtectedRoute>
            <ApplicationResourceRoute fallback="/drive" allowOfficeSlot><SuspenseRoute><DriveFilePage /></SuspenseRoute></ApplicationResourceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/notes/:noteId"
        element={
          <ProtectedRoute>
            <SuspenseRoute><NotePreviewPage /></SuspenseRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/search"
        element={
          <ProtectedRoute>
            <SuspenseRoute><SearchPage /></SuspenseRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/saved"
        element={
          <ProtectedRoute>
            <SuspenseRoute><SavedNotesPage /></SuspenseRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <SuspenseRoute><ProfilePage /></SuspenseRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/access"
        element={
          <ProtectedRoute>
            <SuspenseRoute><AccessPage /></SuspenseRoute>
          </ProtectedRoute>
        }
      />
      <Route path="/community-upload" element={<ProtectedRoute><SuspenseRoute><CommunityUploadPage /></SuspenseRoute></ProtectedRoute>} />
      <Route path="/feedback" element={<ProtectedRoute><SuspenseRoute><FeedbackPage /></SuspenseRoute></ProtectedRoute>} />
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminOverviewPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/payments"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminPaymentsPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route path="/admin/community-submissions" element={<AdminRoute><SuspenseRoute><AdminCommunitySubmissionsPage /></SuspenseRoute></AdminRoute>} />
      <Route path="/admin/feedback" element={<AdminRoute><SuspenseRoute><AdminFeedbackPage /></SuspenseRoute></AdminRoute>} />
      <Route
        path="/admin/upload"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminUploadPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/notes"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminNotesPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/subjects"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminSubjectsPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminUsersPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/analytics"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminAnalyticsPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/view-history"
        element={
          <AdminRoute>
            <SuspenseRoute><AdminViewHistoryPage /></SuspenseRoute>
          </AdminRoute>
        }
      />
      <Route path="*" element={<SuspenseRoute><NotFoundPage /></SuspenseRoute>} />
      </Routes>
      <OrganicAnalytics />
    </>
  );
}
