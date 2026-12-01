export const SUBJECT_COLORS = {
  primary: {
    bg: "bg-primary/10",
    text: "text-primary",
  },
  secondary: {
    bg: "bg-secondary/10",
    text: "text-secondary",
  },
  tertiary: {
    bg: "bg-tertiary/10",
    text: "text-tertiary",
  },
};

// Role-specific navigation. Each surface (desktop sidebar, mobile bottom bar)
// reads from here so labels and routes are defined in exactly one place.
// `end` marks routes that should only highlight on an exact match.
export const STUDENT_NAV = {
  desktop: [
    { label: "Dashboard", icon: "dashboard", path: "/dashboard", end: true },
    { label: "Search", icon: "search", path: "/search" },
    { label: "Saved Notes", icon: "bookmark", path: "/saved" },
    { label: "Community Upload", icon: "upload_file", path: "/community-upload" },
    { label: "Feedback", icon: "feedback", path: "/feedback" },
    { label: "Help & Support", icon: "help", path: "/contact" },
    { label: "Settings", icon: "settings", path: "/profile" },
  ],
  mobile: [
    { label: "Dashboard", icon: "dashboard", path: "/dashboard", end: true },
    { label: "Search", icon: "search", path: "/search" },
    { label: "Saved Notes", icon: "bookmark", path: "/saved" },
    { label: "Settings", icon: "settings", path: "/profile" },
  ],
};

export const GUEST_NAV = {
  desktop: [
    { label: "Dashboard", icon: "dashboard", path: "/explore", end: true },
    { label: "Search", icon: "search", path: "/explore/search" },
    { label: "Get Access", icon: "payments", path: "/access/guest" },
    { label: "Help & Support", icon: "help", path: "/contact" },
  ],
  mobile: [
    { label: "Dashboard", icon: "dashboard", path: "/explore", end: true },
    { label: "Search", icon: "search", path: "/explore/search" },
    { label: "Get Access", icon: "payments", path: "/access/guest" },
    { label: "Settings", icon: "settings", path: "/settings" },
  ],
};

// Entries that live inside the mobile Settings page rather than the bottom bar.
export const MOBILE_SETTINGS_LINKS = [
  { label: "Community Upload", icon: "upload_file", path: "/community-upload" },
  { label: "Feedback", icon: "feedback", path: "/feedback" },
  { label: "Help & Support", icon: "help", path: "/contact" },
];

export const GUEST_SETTINGS_LINKS = [
  { label: "Help & Support", icon: "help", path: "/contact" },
];

// Returns the nav set for a signed-in or anonymous viewer. Admins use
// ADMIN_NAV_ITEMS directly, so they are not handled here.
export function getNavForViewer(isAuthenticated) {
  return isAuthenticated ? STUDENT_NAV : GUEST_NAV;
}

export const ADMIN_NAV_ITEMS = [
  { label: "Overview", icon: "dashboard", path: "/admin" },
  { label: "Payments", icon: "payments", path: "/admin/payments" },
  { label: "Community Submissions", icon: "upload_file", path: "/admin/community-submissions" },
  { label: "Feedback", icon: "feedback", path: "/admin/feedback" },
  { label: "Upload Notes", icon: "cloud_upload", path: "/admin/upload" },
  { label: "All Notes", icon: "description", path: "/admin/notes" },
  { label: "Manage Subjects", icon: "category", path: "/admin/subjects" },
  { label: "Manage Users", icon: "group", path: "/admin/users" },
  { label: "Analytics", icon: "analytics", path: "/admin/analytics" },
  {label: "View History", icon: "history", path: "/admin/view-history"},
];
