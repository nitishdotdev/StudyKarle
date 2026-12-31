# Pre-enforcement only. See docs/turnstile-deployment.md for the paired backend.
.success == true and
(.result.deployments[0].versions |
  type == "array" and length == 1 and
  .[0].percentage == 100 and
  .[0].version_id == "14f75b32-6b78-41e1-8e0f-78ef183877c3")
