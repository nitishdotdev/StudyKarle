// Check actual domain routing. A READY deployment from the list may have no public aliases.
const domains = ["studykarle.me", "www.studykarle.me"];
const fullSha = /^[a-f0-9]{40}$/;

function verifyServingRelease(frontends, deploys, expected) {
  if (!Array.isArray(frontends) || frontends.length !== domains.length) throw Error("Missing domain lookup");
  const shas = frontends.map((d, i) => {
    if (d?.readyState !== "READY" || !Array.isArray(d.alias) || !d.alias.includes(domains[i])) {
      throw Error("Domain is not assigned to the reported ready deployment");
    }
    return d.meta?.githubCommitSha;
  });
  const live = deploys.map(row => row.deploy || row).filter(d => d.status === "live");
  if (live.length !== 1) throw Error("Cannot identify a single live backend on the returned page");
  const sha = live[0].commit?.id;
  if (!fullSha.test(sha) || shas.some(s => s !== sha)) throw Error("Serving revisions disagree or are unavailable");
  if (expected !== undefined && expected !== sha) throw Error("Expected revision has not reached both domains and API");
  return sha;
}

async function read(url, token) {
  if (!token) throw Error("Missing provider read token");
  const res = await fetch(url, {
    headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    signal: AbortSignal.timeout(15000), redirect: "error", cache: "no-store"
  });
  if (!res.ok) throw Error("Provider lookup returned HTTP " + res.status);
  return res.json();
}

async function main(env) {
  if (!/^srv-[a-z0-9]+$/.test(env.RENDER_SERVICE_ID)) throw Error("Missing or invalid Render service ID");
  const team = env.VERCEL_TEAM_ID ? "?teamId=" + encodeURIComponent(env.VERCEL_TEAM_ID) : "";
  const frontends = await Promise.all(domains.map(host =>
    read("https://api.vercel.com/v13/deployments/" + host + team, env.VERCEL_TOKEN)));
  const deploys = await read("https://api.render.com/v1/services/" + env.RENDER_SERVICE_ID + "/deploys?limit=20", env.RENDER_API_KEY);
  console.log("Serving revision", verifyServingRelease(frontends, deploys, env.EXPECTED_SHA));
}

if (require.main === module) main(process.env).catch(error => {
  console.error("Release verification failed", error.message);
  process.exitCode = 1;
});
module.exports = { verifyServingRelease };
