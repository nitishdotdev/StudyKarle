export const subjectCodeFinderPath = "/tools/aktu-subject-code-finder";

// Build-time links cannot resolve the private identity table. The runtime
// catalog provides the mapped academic links; the offline shell stays generic.
export const academicCollections = [{ path: "/explore", label: "Browse academic collections" }];
export const academicDiscoveryLinks = [
  ...academicCollections,
  { path: subjectCodeFinderPath, label: "Find your AKTU theory or lab code", reloadDocument: true },
];
