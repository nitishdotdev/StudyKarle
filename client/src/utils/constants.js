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

export const NAV_ITEMS = [
  { label: "Browse Resources", icon: "folder_open", path: "/dashboard" },
  { label: "Search", icon: "search", path: "/search" },
  { label: "Saved Notes", icon: "bookmark", path: "/saved" },
  { label: "Community Upload", icon: "upload_file", path: "/community-upload" },
  { label: "Feedback", icon: "feedback", path: "/feedback" },
  { label: "My Access", icon: "payments", path: "/access" },
  { label: "Settings", icon: "settings", path: "/profile" },
];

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
