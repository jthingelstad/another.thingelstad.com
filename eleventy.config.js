import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
});

function toDateTime(value) {
  if (value instanceof Date) {
    return DateTime.fromJSDate(value, { zone: "utc" });
  }
  if (typeof value === "number") {
    return DateTime.fromMillis(value, { zone: "utc" });
  }
  return DateTime.fromJSDate(new Date(value), { zone: "utc" });
}

function xmlEscape(input) {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// The date a reader sees, in Jamie's time zone: an episode published at 8:30pm Central on December 20
// reads "December 20", though that instant is already December 21 in UTC. Only the shown date is
// Central. The permalink and guid stay on the UTC date (lib/loadEpisodes.js; WT Builder's guid agrees),
// and isoDate and rfc822Date stay UTC instants.
export const DISPLAY_ZONE = "America/Chicago";

export function readableDate(value, format = "LLLL d, yyyy") {
  return toDateTime(value).setZone(DISPLAY_ZONE).toFormat(format);
}

// "11 min" / "1 hr 15 min". The whole time is rounded to minutes first, so 59.5 minutes is "1 hr",
// never "60 min", and 1:59:30 is "2 hr", never "1 hr 60 min".
export function friendlyDuration(seconds) {
  const minutes = Math.round(Math.max(0, Number(seconds) || 0) / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0) return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
  return `${m} min`;
}

export default function (eleventyConfig) {
  // Static assets
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy({ uploads: "uploads" });
  // The IndexNow key file (scripts/indexnow.mjs), its body exactly the key, at /<key>.txt. It sits
  // outside src/ because .txt is a template format there; a passthrough copy is in no collection, so it
  // stays out of the sitemap, the feeds and llms.txt, and Pagefind indexes only HTML.
  eleventyConfig.addPassthroughCopy({ "static/79f379d18599eeec9bebf34c9a2a5deb.txt": "79f379d18599eeec9bebf34c9a2a5deb.txt" });

  // Let Eleventy treat .txt templates (robots.txt) as pass-through templates
  // so the frontmatter-driven permalink is honored without a template engine.
  eleventyConfig.addTemplateFormats("txt");
  eleventyConfig.addExtension("txt", {
    outputFileExtension: "txt",
    compile: async function (inputContent) {
      return async () => inputContent;
    },
  });

  // --- Date filters -------------------------------------------------------

  // ?v= for an episode's share card: a short hash of what the card shows.
  eleventyConfig.addFilter("cardVersion", (parts) =>
    createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 10),
  );

  eleventyConfig.addFilter("readableDate", readableDate);

  eleventyConfig.addFilter("isoDate", (value) => {
    return toDateTime(value).toISO();
  });

  // The newest of several dates as a UTC instant, for a sitemap <lastmod>.
  // Arrays are flattened and blanks skipped; "" when none is a date.
  eleventyConfig.addFilter("latestDate", (...values) => {
    const times = values
      .flat(Infinity)
      .filter(Boolean)
      .map((value) => new Date(value).getTime())
      .filter((time) => !Number.isNaN(time));
    return times.length ? new Date(Math.max(...times)).toISOString() : "";
  });

  // The newest change among the episodes a listing shows: each one's date or
  // the last commit to its notes or transcript (edited.episodes, by id). A
  // listing renders every episode's title and summary, so an edit to any of
  // them changes the page.
  eleventyConfig.addFilter("episodesLatestDate", (episodes, editedEpisodes = {}) =>
    eleventyConfig.getFilter("latestDate")((episodes || []).map((episode) => [episode.publishDate, editedEpisodes[episode.id]])),
  );

  eleventyConfig.addFilter("rfc822Date", (value) => {
    return toDateTime(value).toFormat("EEE, dd LLL yyyy HH:mm:ss 'GMT'");
  });

  // --- Duration filters ---------------------------------------------------

  eleventyConfig.addFilter("hms", (seconds) => {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  });

  eleventyConfig.addFilter("hmsLong", (seconds) => {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  });

  eleventyConfig.addFilter("friendlyDuration", friendlyDuration);

  // --- Text filters -------------------------------------------------------

  eleventyConfig.addFilter("xmlEscape", xmlEscape);

  eleventyConfig.addFilter("cdata", (str) => {
    const safe = String(str ?? "").replace(/]]>/g, "]]]]><![CDATA[>");
    return `<![CDATA[${safe}]]>`;
  });

  eleventyConfig.addFilter("renderMarkdown", (str) => {
    return markdown.render(String(str ?? ""));
  });

  eleventyConfig.addFilter("paragraphs", (str) => {
    const text = String(str ?? "").trim();
    if (!text) return "";
    return text
      .split(/\n\s*\n/)
      .map((block) => `<p>${xmlEscape(block.trim())}</p>`)
      .join("\n");
  });

  return {
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes",
      data: "_data",
    },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
    templateFormats: ["njk", "md", "html", "11ty.js"],
  };
}
