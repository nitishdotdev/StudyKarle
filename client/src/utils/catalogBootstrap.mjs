// This function is embedded verbatim in the resource bootstrap by prerender-seo.
// It has no dependencies, touches no credentials, and only reads public metadata.
export async function checkPublicCatalog(doc, page, transport) {
  const root = doc.getElementById("root");
  const path = page.pathname;
  const match = /^\/(explore\/f|resource)\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/[a-z0-9-]+$/.exec(path);
  if (!match || root?.dataset.catalogPath !== path || !root.querySelector(":scope > .catalog-fallback")) {
    return { state: "ordinary-page" };
  }

  const kind = match[1] === "resource" ? "file" : "folder";
  const endpoint = "/public/library/" + (kind === "file" ? "files/" : "nodes/") + match[2];
  try {
    const response = await transport("/api" + endpoint, {
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") || "")) {
      return { state: "keep-server" };
    }
    const body = await response.json();
    // Only an actual catalog response can replace the public document. An
    // intermediary HTTP denial, robots exclusion or malformed body cannot.
    if ([401, 403, 404, 410].includes(response.status) && body?.success === false &&
        typeof body.message === "string" && body.message.trim()) {
      return { state: "unavailable" };
    }
    if (response.ok && body?.success === true && body.data?.node?.nodeId === match[2] &&
        body.data.node.kind === kind && body.data.seo?.path === path &&
        Array.isArray(body.data.ancestors) &&
        (kind === "file" || (Array.isArray(body.data.files) && Array.isArray(body.data.folders)))) {
      return { state: "enhance", path, endpoint, data: body.data };
    }
  } catch {
    // The HTML is already complete. No extra fetch or error UI is needed here.
  }
  return { state: "keep-server" };
}
