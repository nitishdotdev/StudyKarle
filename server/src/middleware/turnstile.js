const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

async function verifyWithCloudflare(secret, token, remoteIp, fetchImpl) {
  const body = new URLSearchParams({ secret: secret, response: token });
  if (remoteIp && remoteIp !== "unknown") body.set("remoteip", remoteIp);
  const response = await fetchImpl(VERIFY_URL, {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!response.ok) throw new Error("Turnstile verification service unavailable");
  return response.json();
}

function createTurnstileMiddleware(options) {
  const required = options.required !== false;
  const secretKey = String(options.secretKey || "").trim();
  const expectedHostnames = new Set(
    (options.expectedHostnames || [])
      .map((hostname) => String(hostname).trim().toLowerCase())
      .filter(Boolean)
  );
  const expectedAction = String(options.action || "");
  const verify = options.verify || ((secret, token, ip) =>
    verifyWithCloudflare(secret, token, ip, options.fetch || fetch)
  );

  return function requireTurnstile(req, res, next) {
    if (!required && !secretKey) return next();
    if (!secretKey) {
      return res.status(503).json({
        success: false,
        message: "Verification is temporarily unavailable. Please try again later.",
      });
    }

    const token = String(
      (req.get && req.get("cf-turnstile-response")) ||
        (req.headers && req.headers["cf-turnstile-response"]) ||
        ""
    ).trim();
    if (!token || token.length > 2048) {
      return res.status(400).json({
        success: false,
        message: "Complete the security check, then try again.",
        code: "TURNSTILE_REQUIRED",
      });
    }

    Promise.resolve()
      .then(() => verify(secretKey, token, req.ip || "unknown"))
      .then((result) => {
        const hostname = String(result && result.hostname || "").toLowerCase();
        const action = String(result && result.action || "");
        if (
          !result ||
          result.success !== true ||
          !expectedHostnames.has(hostname) ||
          action !== expectedAction
        ) {
          res.status(403).json({
            success: false,
            message: "Security check failed or expired. Please retry the check.",
            code: "TURNSTILE_REJECTED",
          });
          return;
        }
        next();
      })
      .catch(() => {
        res.status(503).json({
          success: false,
          message: "Verification is temporarily unavailable. Please try again later.",
          code: "TURNSTILE_UNAVAILABLE",
        });
      });
  };
}

module.exports = { createTurnstileMiddleware, verifyWithCloudflare, VERIFY_URL };
