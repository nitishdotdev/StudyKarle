// The static asset host also uses index.html for unmatched SPA routes.
// Do not paint the prerendered homepage at a different URL.
if (window.location.pathname !== "/") {
  document.documentElement.setAttribute("data-homepage-route-mismatch", "");
}
