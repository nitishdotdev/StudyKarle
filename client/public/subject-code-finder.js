(() => {
  const controls = document.getElementById("finder-filter");
  const input = document.getElementById("subject-query");
  const status = document.getElementById("finder-status");
  const groups = Array.from(document.querySelectorAll("#finder-results [data-subject]"));

  function update() {
    const terms = input.value.trim().toLowerCase()
      .replace(/\b([a-z]{3})[ \t-]+(?=\d{3}[a-z]*\b)/g, "$1")
      .split(/\s+/).filter(Boolean);
    let count = 0;
    for (const group of groups) {
      let matches = 0;
      for (const row of group.querySelectorAll("[data-code]")) {
        const { code, terms: keywords } = row.dataset;
        const words = keywords.split(" ");
        const show = terms.every((term) => {
          if (/^[a-z]{3}\d{3}[a-z]*$/.test(term)) return code === term;
          if (/^\d+$/.test(term)) return code.slice(3) === term || words.includes(term);
          return code.startsWith(term) || words.some((word) => word.startsWith(term));
        });
        row.hidden = !show;
        if (show) matches++;
      }
      group.hidden = matches === 0;
      count += matches;
    }
    status.textContent = count
      ? `${count} ${count === 1 ? "matching code" : "matching codes"}.`
      : "No matching codes in this guide. Check your spelling or use the official AKTU syllabus index below.";
  }

  input.addEventListener("input", update);
  controls.hidden = false;
  update();
})();
