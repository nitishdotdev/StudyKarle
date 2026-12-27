// Offline microbenchmark. Run with node scripts/benchmark-ranking.js from server.
const { sortSearchHits, suggestCorrection } = require("../src/services/searchRanking");
const { performance } = require("node:perf_hooks");

for (const size of [40, 400]) {
  const hits = Array.from({ length: size }, (_, i) => ({
    title: ["Binary Tree", "Binary Tree exercise", "Binry tree", "Trees and graphs",
      "Data structures", "Balanced binary tree", "Binary trees", "Algorithms"][i % 8]
      + " " + (i * 37 % size),
    path: i % 3 ? "Second year/CS" : "CS/Binary tree",
    kind: "file",
  }));
  const samples = [];
  const cpu = [];
  for (let i = -10; i < 100; i++) {
    const usage = process.cpuUsage();
    const start = performance.now();
    const ranked = sortSearchHits(hits, "binary tree");
    const suggestion = suggestCorrection("binary tree", ranked.map(hit => hit.title));
    const elapsed = performance.now() - start;
    const { user, system } = process.cpuUsage(usage);
    if (i >= 0) {
      samples.push(elapsed);
      cpu.push((user + system) / 1000);
    }
    if (i === 0) console.log({ size, count: ranked.length, suggestion });
  }
  cpu.sort((a, b) => a - b);
  console.log("p50 CPU (ms)", cpu[49]);
  samples.sort((a, b) => a - b);
  console.log("p50, p95, p99 (ms)", [49, 94, 98].map(i => samples[i].toFixed(3)));
}
