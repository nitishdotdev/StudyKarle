#!/usr/bin/env node
// Verifies that academic library items and the community review folder are not shared
// with "anyone" or with a whole domain. Run it against staging and before every release.
//
// Usage (reads the same environment as the server):
//   node scripts/verify-library-acl.js
//
// Exit codes: 0 = no public or domain-wide grants, 1 = findings, 2 = could not verify.
const env = require("../src/config/env");
const driveService = require("../src/services/driveService");

async function main() {
  if (!env.google.driveFolderId) {
    console.error("GOOGLE_DRIVE_FOLDER_ID is not set; nothing to verify.");
    return 2;
  }

  const library = await driveService.findPublicAccess(env.google.driveFolderId);
  let findings = library.findings;
  console.log(JSON.stringify({ scope: "library", checked: library.checked, publicOrDomainGrants: library.findings.length }));

  if (env.google.communityReviewFolderId) {
    // The review folder must be private and outside the library; the server also checks this on every upload.
    await driveService.assertPrivateReviewFolder(env.google.communityReviewFolderId, env.google.driveFolderId);
    const review = await driveService.findPublicAccess(env.google.communityReviewFolderId);
    findings = findings.concat(review.findings.map((item) => ({ ...item, scope: "review" })));
    console.log(JSON.stringify({ scope: "review", checked: review.checked, publicOrDomainGrants: review.findings.length }));
  }

  for (const finding of findings) {
    console.log(JSON.stringify({ driveId: finding.driveId, type: finding.type, role: finding.role, scope: finding.scope || "library" }));
  }
  return findings.length ? 1 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error("ACL verification could not complete: " + error.message);
    process.exit(2);
  });
