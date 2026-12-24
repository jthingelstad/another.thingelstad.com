// The search box, in a file of its own so the page needs no inline script
// (the site's Content-Security-Policy allows none).
window.addEventListener("DOMContentLoaded", () => {
  if (typeof PagefindUI !== "undefined") {
    new PagefindUI({
      element: "#search",
      showSubResults: true,
      resetStyles: false,
      showImages: false,
      placeholder: "Search episodes and transcripts",
      autofocus: true,
    });
  }
});
