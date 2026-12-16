(() => {
  const controls = document.getElementById("finder-filter");
  const input = document.getElementById("subject-query");
  const scheme = document.getElementById("finder-scheme");
  const status = document.getElementById("finder-status");
  const years = Array.from(document.querySelectorAll("#finder-results [data-year]"), (year) => ({
    year,
    groups: Array.from(year.querySelectorAll("[data-subject]"), (group) => {
      const subject = `${group.querySelector("h3").textContent} ${group.dataset.subject}`.toLowerCase();
      return {
        group,
        rows: Array.from(group.querySelectorAll("[data-code]"), (row) => {
          const code = row.querySelector("strong").textContent.toLowerCase();
          const { scheme, semester } = row.dataset;
          const words = `${subject} ${scheme} semester ${semester}`.split(" ");
          return { row, code, scheme, words };
        }),
      };
    }),
  }));

  function update() {
    const terms = input.value.trim().toLowerCase().replace(/[–—]/g, "-")
      .replace(/\b([a-z]{3})[ \t-]+(?=\d{3}[a-z]*\b)/g, "$1")
      .split(/\s+/).filter(Boolean);
    let count = 0;
    for (const { year, groups } of years) {
      let yearCount = 0;
      for (const { group, rows } of groups) {
        let matches = 0;
        for (const { row, code, scheme: rowScheme, words } of rows) {
          const show = (!scheme.value || scheme.value === rowScheme) && terms.every((term) => {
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
