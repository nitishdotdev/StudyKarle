export const subjectCodeFinderPath = "/tools/aktu-subject-code-finder";

export const academicCollections = [
  { path: "/explore/f/1yMZ9kcDADmkvh5ERadbfzRU1-SlZjSIU/sem-1-physics-group", label: "Browse Semester 1 Physics Group" },
  { path: "/explore/f/1JQ6t2kwySe4a0qv8evcWhdvrvG5s_97T/sem-2-chemistry-group", label: "Browse Semester 2 Chemistry Group" },
  { path: "/explore/f/1v9GjQnJAO9pxnT7vIA53u4iqxpzhp_oc/year-2", label: "Browse AKTU B.Tech Year 2 by semester" },
];

// Discovery links are separate from the existing opt-in measurement allowlist.
export const academicDiscoveryLinks = [
  { path: "/explore/f/1UhQBvgWrPLqVmOQDW9w9KjzQ66wo8Ym7/year-1", label: "Browse AKTU B.Tech Year 1 by subject group" },
  ...academicCollections,
  { path: subjectCodeFinderPath, label: "Find your AKTU theory or lab code", reloadDocument: true },
];
