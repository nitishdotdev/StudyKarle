import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AppShell from "../components/layout/AppShell";
import Input from "../components/common/Input";
import Button from "../components/common/Button";
import Skeleton from "../components/common/Skeleton";
import ErrorState from "../components/common/ErrorState";
import SlowLoadNotice from "../components/common/SlowLoadNotice";
import { formatDate } from "../utils/formatDate";
import useAuth from "../hooks/useAuth";
import useDraft from "../hooks/useDraft";
import useDelayedFlag from "../hooks/useDelayedFlag";
import { useToast } from "../context/ToastContext";
import { fetchProfile, updateProfile, changePassword } from "../api/userApi";
import { readDraft, shouldRestoreDraft } from "../utils/draftStore";
import { MOBILE_SETTINGS_LINKS } from "../utils/constants";
import {
  firstInvalidField,
  focusField,
  validatePasswordChange,
} from "../utils/formValidation";

export default function ProfilePage() {
  const { user, refreshUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [form, setForm] = useState({ name: "", course: "", currentYear: "" });
  const [profileErrors, setProfileErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const showSkeleton = useDelayedFlag(loading && !profileData, 200);
  const draft = useDraft("profile", form, setForm, { restore: false });

  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
  });
  const [pwErrors, setPwErrors] = useState({});
  const [savingPassword, setSavingPassword] = useState(false);

  const [loggingOut, setLoggingOut] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);

  function loadProfile() {
    setLoading(true);
    setError(null);
    fetchProfile()
      .then(function (data) {
        setProfileData(data);
        const serverForm = {
          name: data.user.name || "",
          course: data.user.course || "",
          currentYear: data.user.current_year || "",
        };
        const saved = readDraft("profile");
        const serverStamp = data.user.updated_at
          ? Date.parse(data.user.updated_at) || 0
          : Date.parse(data.user.created_at) || 0;
        const hasNewerDraft = shouldRestoreDraft(saved, {
          name: serverForm.name,
          course: serverForm.course,
          currentYear: serverForm.currentYear,
          savedAt: serverStamp,
        });
        if (hasNewerDraft) {
          setForm({
            name: saved.name || serverForm.name,
            course: saved.course || serverForm.course,
            currentYear: saved.currentYear || serverForm.currentYear,
          });
          setRestoredDraft(true);
        } else {
          setForm(serverForm);
          setRestoredDraft(false);
        }
      })
      .catch(function (err) {
        setError(err.message);
      })
      .finally(function () {
        setLoading(false);
      });
  }

  useEffect(function () {
    loadProfile();
  }, []);

  function handleProfileChange(e) {
    const { name, value } = e.target;
    setForm(function (prev) {
      return Object.assign({}, prev, { [name]: value });
    });
  }

  function handleProfileSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!form.name || form.name.trim().length < 2) {
      next.name = "Name must be at least 2 characters";
    }
    setProfileErrors(next);
    if (Object.keys(next).length) {
      focusField("name");
      return;
    }
    setSavingProfile(true);
    updateProfile(form)
      .then(function () {
        draft.discard();
        toast.success("Profile saved. Your name and course details are up to date.");
        return refreshUser();
      })
      .catch(function (err) {
        toast.error(err.message || "Couldn't save your profile. Try again.");
      })
      .finally(function () {
        setSavingProfile(false);
      });
  }

  function handlePwChange(e) {
    const { name, value } = e.target;
    setPwForm(function (prev) {
      return Object.assign({}, prev, { [name]: value });
    });
  }

  function handlePasswordSubmit(e) {
    e.preventDefault();
    const next = validatePasswordChange(pwForm);
    setPwErrors(next);
    if (Object.keys(next).length) {
      focusField(firstInvalidField(next));
      return;
    }
    setSavingPassword(true);
    changePassword(pwForm)
      .then(function () {
        toast.success("Password changed successfully");
        setPwForm({ currentPassword: "", newPassword: "" });
      })
      .catch(function (err) {
        toast.error(err.message);
      })
      .finally(function () {
        setSavingPassword(false);
      });
  }

  function handleLogout() {
    setLoggingOut(true);
    logout()
      .then(function () {
        toast.success("Logged out successfully");
        navigate("/login", { replace: true });
      })
      .catch(function () {
        toast.error("Failed to log out. Please try again.");
      })
      .finally(function () {
        setLoggingOut(false);
      });
  }

  return (
    <AppShell>
      <div className="mb-stack-lg">
        <h1 className="font-headline-xl text-headline-xl text-text-primary mb-1">
          My Profile
        </h1>
        <p className="text-body-md text-text-secondary">
          Manage your account settings and academic preferences.
        </p>
      </div>

      <SlowLoadNotice active={loading && !profileData} onRetry={loadProfile} />

      {loading && !profileData && showSkeleton ? (
        <Skeleton type="row" count={3} label="Loading your profile" />
      ) : loading && !profileData ? (
        <div className="min-h-[12rem]" aria-busy="true" />
      ) : error && !profileData ? (
        <ErrorState message={error} onRetry={loadProfile} />
      ) : !profileData ? (
        <ErrorState message={error || "Couldn't load your profile"} onRetry={loadProfile} />
      ) : (
        <React.Fragment>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter">
            <div className="md:col-span-4 space-y-gutter">
              <div className="bg-white p-8 rounded-xl shadow-sm border border-border-subtle flex flex-col items-center text-center">
                <div className="w-24 h-24 rounded-full bg-primary-container flex items-center justify-center text-white text-3xl font-bold mb-4">
                  {user ? user.name.charAt(0).toUpperCase() : "U"}
                </div>
                <h3 className="font-headline-lg text-headline-lg text-text-primary">
                  {profileData.user.name}
                </h3>
                <p className="text-body-sm text-text-muted mb-4">
                  {profileData.user.email}
                </p>
                <div className="inline-flex items-center px-3 py-1 bg-status-success/10 text-status-success rounded-full text-label-sm">
                  <span className="w-1.5 h-1.5 bg-status-success rounded-full mr-2" />
                  Active{" "}
                  {profileData.user.role === "admin" ? "Admin" : "Student"}
                </div>
                <div className="w-full mt-8 grid grid-cols-2 gap-4 text-left border-t border-border-subtle pt-6">
                  <div>
                    <p className="text-text-muted text-[11px] uppercase tracking-wider font-bold mb-1">
                      Joined
                    </p>
                    <p className="text-text-primary text-body-sm">
                      {formatDate(profileData.user.created_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted text-[11px] uppercase tracking-wider font-bold mb-1">
                      Saved Notes
                    </p>
                    <p className="text-text-primary text-body-sm">
                      {profileData.savedCount}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="md:col-span-8 space-y-gutter">
              <div className="bg-white rounded-xl shadow-sm border border-border-subtle p-8">
                <h3 className="font-headline-md text-headline-md text-text-primary mb-6">
                  Account Details
                </h3>
                {restoredDraft ? (
                  <div
                    className="mb-4 rounded-lg border border-border-subtle bg-surface-low px-4 py-3 text-body-sm text-text-secondary"
                    role="status"
                  >
                    We restored unsaved profile changes from this device.
                    <button
                      type="button"
                      className="ml-2 font-semibold text-primary hover:underline"
                      onClick={function () {
                        setForm({
                          name: profileData.user.name || "",
                          course: profileData.user.course || "",
                          currentYear: profileData.user.current_year || "",
                        });
                        draft.discard();
                        setRestoredDraft(false);
                      }}
                    >
                      Discard restored draft
                    </button>
                  </div>
                ) : null}
                <form
                  className="space-y-stack-md"
                  onSubmit={handleProfileSubmit}
                >
                  <Input
                    id="name"
                    name="name"
                    label="Full Name"
                    value={form.name}
                    onChange={handleProfileChange}
                    error={profileErrors.name}
                    required
                  />
                  <Input
                    id="course"
                    name="course"
                    label="Course / Stream"
                    placeholder="B.Tech - Computer Science"
                    value={form.course}
                    onChange={handleProfileChange}
                  />
                  <Input
                    id="currentYear"
                    name="currentYear"
                    label="Current Year"
                    placeholder="2nd Year"
                    value={form.currentYear}
                    onChange={handleProfileChange}
                  />
                  <Button type="submit" loading={savingProfile}>
                    Save Changes
                  </Button>
                </form>
              </div>
            </div>
          </div>

          {profileData.user.has_password !== false ? (
          <form
            className="mt-gutter bg-white rounded-xl shadow-sm border border-border-subtle p-6 sm:p-8"
            onSubmit={handlePasswordSubmit}
            noValidate
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h3 className="font-headline-md text-headline-md text-text-primary mb-1">
                  Change Password
                </h3>
                <p className="text-body-sm text-text-secondary">
                  Update the password you use to sign in.
                </p>
              </div>
              <Button
                type="submit"
                variant="secondary"
                size="md"
                loading={savingPassword}
                className="w-full sm:w-auto justify-center shrink-0"
              >
                Update Password
              </Button>
            </div>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="currentPassword"
                name="currentPassword"
                type="password"
                label="Current Password"
                value={pwForm.currentPassword}
                onChange={handlePwChange}
                error={pwErrors.currentPassword}
                autoComplete="current-password"
              />
              <Input
                id="newPassword"
                name="newPassword"
                type="password"
                label="New Password"
                value={pwForm.newPassword}
                onChange={handlePwChange}
                error={pwErrors.newPassword}
                autoComplete="new-password"
              />
            </div>
          </form>
          ) : (
          <div className="mt-gutter bg-white rounded-xl shadow-sm border border-border-subtle p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="font-headline-md text-headline-md text-text-primary mb-1">
                Password
              </h3>
              <p className="text-body-sm text-text-secondary">
                This account uses Google sign-in. Password recovery is not
                available for Google-only accounts.
              </p>
            </div>
          </div>
          )}

          <div className="mt-gutter bg-white rounded-xl shadow-sm border border-border-subtle p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="font-headline-md text-headline-md text-text-primary mb-1">
                Log Out
              </h3>
              <p className="text-body-sm text-text-secondary">
                End your current session on this device.
              </p>
            </div>
            <Button
              variant="danger"
              icon="logout"
              size="md"
              loading={loggingOut}
              onClick={handleLogout}
              className="w-full sm:w-auto justify-center shrink-0"
            >
              Logout
            </Button>
          </div>
        </React.Fragment>
      )}
      <section aria-labelledby="mobile-more-heading" className="mt-8 space-y-3 lg:hidden">
        <h2 id="mobile-more-heading" className="font-headline-md text-headline-md text-text-primary">More</h2>
        <nav aria-label="More tools" className="grid gap-2">
          {MOBILE_SETTINGS_LINKS.map((link) => (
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
    </AppShell>
  );
}
