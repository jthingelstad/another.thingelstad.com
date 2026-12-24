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
    // /search/?q=words opens with the words searched, as on Jamie's other
    // sites, so a search can be linked to.
    const query = new URLSearchParams(window.location.search).get("q");
    const input = document.querySelector("#search .pagefind-ui__search-input");
    if (query && input) {
      input.value = query;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
});
