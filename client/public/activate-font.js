// Keep first paint independent of the font provider and avoid inline script.
const interSheet = document.getElementById("inter-stylesheet");
if (interSheet) interSheet.media = "all";
