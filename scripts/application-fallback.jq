# Pre-enforcement only. See docs/turnstile-deployment.md for the paired backend.
.success == true and
(.result.deployments[0].versions |
  type == "array" and length == 1 and
  .[0].percentage == 100 and
  .[0].version_id == "daccf6a2-4e7a-4c01-94f1-4d15157deb71")
