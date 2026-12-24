import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import Eleventy from "@11ty/eleventy";

// The audio player (src/assets/js/player.js, partials/player.njk). The script
// is run here against a small stand-in for the few DOM calls it makes, so no
// browser or DOM library is needed.

const root = fileURLToPath(new URL("..", import.meta.url));
const source = await readFile(new URL("../src/assets/js/player.js", import.meta.url), "utf8");

function element(tagName, attributes = {}) {
  const listeners = {};
  return {
    tagName,
    hidden: false,
    textContent: "",
    clicks: 0,
    attributes: { ...attributes },
    getAttribute(name) { return this.attributes[name] ?? null; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    dispatch(type, event = {}) { for (const fn of listeners[type] ?? []) fn(event); },
    click() { this.clicks += 1; this.dispatch("click"); },
  };
}

function player() {
  const audio = Object.assign(element("AUDIO", { "data-duration": "600" }), {
    paused: true,
    currentTime: 100,
    duration: 600,
    playbackRate: 1,
    play() { this.paused = false; this.dispatch("play"); },
    pause() { this.paused = true; this.dispatch("pause"); },
  });
  const parts = {
    "[data-player-audio]": audio,
    "[data-player-toggle]": element("BUTTON"),
    ".player__icon--play": element("svg"),
    ".player__icon--pause": element("svg"),
    "[data-player-current]": element("SPAN"),
    "[data-player-total]": element("SPAN"),
    "[data-player-scrub]": element("INPUT"),
    "[data-player-rate]": element("BUTTON"),
    "[data-player-track]": element("BUTTON"),
  };
  const back = element("BUTTON", { "data-player-skip": "-15" });
  const forward = element("BUTTON", { "data-player-skip": "15" });
  const figure = Object.assign(element("FIGURE"), {
    querySelector: (selector) => parts[selector] ?? null,
    querySelectorAll: (selector) => (selector === "[data-player-skip]" ? [back, forward] : []),
  });
  const document = { querySelectorAll: (selector) => (selector === "[data-player]" ? [figure] : []) };
  new Function("document", source)(document);
  const key = (code, target) => {
    const event = { code, target, prevented: false, preventDefault() { this.prevented = true; } };
    figure.dispatch("keydown", event);
    return event;
  };
  return { figure, audio, toggle: parts["[data-player-toggle]"], rate: parts["[data-player-rate]"], scrub: parts["[data-player-scrub]"], back, forward, key };
}

test("Space on the player itself toggles play", () => {
  const { figure, audio, toggle, key } = player();
  assert.equal(figure.tabIndex, 0, "the figure takes focus");
  const event = key("Space", figure);
  assert.ok(event.prevented, "the page does not scroll");
  assert.equal(audio.paused, false);
  assert.equal(toggle.getAttribute("aria-label"), "Pause episode");
  key("Space", figure);
  assert.equal(audio.paused, true);
});

test("Space on a skip or speed button is left to that button", () => {
  const { audio, toggle, rate, back, forward, key } = player();
  for (const button of [back, forward, rate, toggle]) {
    const event = key("Space", button);
    assert.equal(event.prevented, false, "the browser presses the focused button");
    assert.equal(toggle.clicks, 0, "the play button is not clicked for it");
    assert.equal(audio.paused, true);
  }
});

test("the arrow keys skip 15 seconds from the figure or a button, and the scrub bar keeps its keys", () => {
  const { figure, audio, back, scrub, key } = player();
  assert.ok(key("ArrowRight", figure).prevented);
  assert.equal(audio.currentTime, 115);
  assert.ok(key("ArrowLeft", back).prevented);
  assert.equal(audio.currentTime, 100);
  for (const code of ["ArrowLeft", "ArrowRight", "Space"]) assert.equal(key(code, scrub).prevented, false);
  assert.equal(audio.currentTime, 100);
  assert.equal(audio.paused, true);
});

test("every player is a named group", async () => {
  const eleventy = new Eleventy(`${root}src`, `${root}_site`, { configPath: `${root}eleventy.config.js`, quietMode: true });
  const pages = (await eleventy.toJSON()).filter((page) => page.content?.includes("data-player"));
  assert.ok(pages.some((page) => page.url === "/"), "the home page has a player");
  assert.ok(pages.length >= 2, "and so does an episode page");
  for (const page of pages) {
    const figures = page.content.match(/<figure class="player"[^>]*>/g);
    assert.deepEqual(figures, ['<figure class="player" data-player role="group" aria-label="Episode player">'], page.url);
  }
});

test("a play the browser refuses leaves the button on Play and throws nothing", async () => {
  const { audio, toggle } = player();
  const refused = [];
  const onRefused = (error) => refused.push(error);
  process.on("unhandledRejection", onRefused);
  audio.play = () => Promise.reject(new Error("NotAllowedError"));
  toggle.click();
  await new Promise((resolve) => setImmediate(resolve));
  process.off("unhandledRejection", onRefused);
  assert.deepEqual(refused, []);
  assert.equal(toggle.getAttribute("aria-label"), "Play episode");
});
