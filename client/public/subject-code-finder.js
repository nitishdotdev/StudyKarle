(() => {
  const controls = document.getElementById("finder-filter");
  const input = document.getElementById("subject-query");
  const scheme = document.getElementById("finder-scheme");
  const status = document.getElementById("finder-status");
  const years = Array.from(document.querySelectorAll("#finder-results [data-year]"), (year) => ({
    year, groups: year.querySelectorAll("[data-subject]"),
  }));

  function update() {
    const terms = input.value.trim().toLowerCase().replace(/[–—]/g, "-")
      .replace(/\b([a-z]{3})[ \t-]+(?=\d{3}[a-z]*\b)/g, "$1")
      .split(/\s+/).filter(Boolean);
    let count = 0;
    for (const { year, groups } of years) {
      let yearCount = 0;
      for (const group of groups) {
        let matches = 0;
        for (const row of group.querySelectorAll("[data-code]")) {
          const { code, terms: keywords } = row.dataset;
          const words = keywords.split(" ");
          const show = (!scheme.value || scheme.value === row.dataset.scheme) && terms.every((term) => {
            if (/^[a-z]{3}\d{3}[a-z]*$/.test(term)) return code === term;
            if (/^\d+$/.test(term)) return code.slice(3) === term || words.includes(term);
            return code.startsWith(term) || words.some((word) => word.startsWith(term));
          });
          row.hidden = !show;
          if (show) matches++;
        }
        group.hidden = matches === 0;
        yearCount += matches;
      }
      year.hidden = yearCount === 0;
      count += yearCount;
    }
    status.textContent = count
      ? `${count} ${count === 1 ? "matching code" : "matching codes"}.`
      : "No matching codes in this guide. Try a different code or scheme, or check the official AKTU syllabus index below.";
  }

  input.addEventListener("input", update);
  scheme.addEventListener("change", update);
  controls.hidden = false;
  update();
})();
