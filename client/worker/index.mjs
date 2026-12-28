const BACKEND_ORIGIN = "https://studykarle-backend-4ppc.onrender.com";

const HOP_BY_HOP = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade",
]);
const UNTRUSTED_FORWARDING = new Set([
  "forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto",
  "x-real-ip", "true-client-ip", "cf-connecting-ip", "cf-pseudo-ipv4",
]);
const STATIC_WORKER_ROUTES = new Set([
  "/robots.txt", "/explore/search", "/community-upload", "/feedback", "/change-password",
  "/login", "/signup", "/forgot-password", "/dashboard", "/drive", "/search", "/saved",
  "/profile", "/access", "/access/guest", "/admin",
]);

function isPrivatePage(pathname) {
  return STATIC_WORKER_ROUTES.has(pathname) || pathname.startsWith("/auth/") ||
    pathname.startsWith("/drive/") || pathname.startsWith("/notes/") || pathname.startsWith("/admin/");
}

async function serveAsset(request, env) {
  const url = new URL(request.url);
  if (url.hostname.endsWith(".workers.dev") && url.pathname === "/robots.txt") {
    return new Response("User-agent: *\nDisallow: /\n", {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "public, max-age=300",
        "x-robots-tag": "noindex, nofollow",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      },
    });
  }
  const response = await env.ASSETS.fetch(request);
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  if (url.hostname.endsWith(".workers.dev")) headers.set("x-robots-tag", "noindex, nofollow");
  if (isPrivatePage(url.pathname)) headers.set("x-robots-tag", "noindex, nofollow");
  if (url.pathname === "/auth/setup-password") {
    headers.set("cache-control", "private, no-store");
    headers.set("referrer-policy", "no-referrer");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function backendPath(pathname) {
  if (pathname === "/api" || pathname.startsWith("/api/")) return pathname;
  if (pathname === "/sitemap.xml" || pathname === "/seo/sitemap.xml") {
    return "/seo/sitemap.xml";
  }
  if (/^\/academic\/[^/]+\/?$/.test(pathname)) {
    return "/seo" + pathname;
  }
  const folder = pathname.match(/^\/explore\/f\/([^/]+)\/([^/]+)\/?$/);
  if (folder) return `/seo/folder/${folder[1]}/${folder[2]}`;
  const resource = pathname.match(/^\/resource\/([^/]+)\/([^/]+)\/?$/);
  if (resource) return `/seo/resource/${resource[1]}/${resource[2]}`;
  return null;
}

function proxyHeaders(source, requestUrl, clientIp) {
  const headers = new Headers();
  const connectionTokens = new Set((source.get("connection") || "").split(",").map((part) => part.trim().toLowerCase()).filter(Boolean));
  for (const [name, value] of source) {
    const lower = name.toLowerCase();
    if (!HOP_BY_HOP.has(lower) && !connectionTokens.has(lower) && !UNTRUSTED_FORWARDING.has(lower) && lower !== "host") {
      headers.append(name, value);
    }
  }
  headers.set("x-forwarded-proto", requestUrl.protocol.slice(0, -1));
  headers.set("x-forwarded-host", requestUrl.host);
  if (clientIp) headers.set("x-forwarded-for", clientIp);
  return headers;
}

function responseHeaders(source) {
  const headers = new Headers();
  for (const [name, value] of source) {
    const lower = name.toLowerCase();
    if (!HOP_BY_HOP.has(lower) && lower !== "set-cookie") headers.append(name, value);
  }
  for (const cookie of source.getSetCookie?.() ?? []) headers.append("set-cookie", cookie);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "SAMEORIGIN");
  return headers;
}

export default {
  async fetch(request, env) {
    const incoming = new URL(request.url);
    const path = backendPath(incoming.pathname);
    if (!path) return serveAsset(request, env);
    if (env.SERVICE_ENV === "staging") {
      return Response.json({ success: false, error: "STAGING_BACKEND_NOT_CONFIGURED" }, {
        status: 503,
        headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
      });
    }

    const upstream = new URL(path, BACKEND_ORIGIN);
    upstream.search = incoming.search;
    const headers = proxyHeaders(request.headers, incoming, request.headers.get("cf-connecting-ip"));
    const init = {
      method: request.method,
      headers,
      redirect: "manual",
      duplex: "half",
    };
    if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;

    let response;
    try {
      response = await fetch(new Request(upstream, init));
    } catch {
      return Response.json({ success: false, error: "UPSTREAM_UNAVAILABLE" }, {
        status: 502,
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
        },
      });
    }

    const headersOut = responseHeaders(response.headers);
    if (path === "/api" || path.startsWith("/api/")) {
      headersOut.set("cache-control", "private, no-store");
      headersOut.delete("expires");
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: headersOut,
    });
  },
};

export { backendPath, isPrivatePage };
