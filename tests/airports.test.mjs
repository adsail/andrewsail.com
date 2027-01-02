
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = resolve(ROOT, process.env.SITE_DIR || "public");
const read = (p) => readFileSync(resolve(SITE, p), "utf8");

// Counts come from data/airports.json so adding an airport does not break the test.
const DATA = JSON.parse(readFileSync(resolve(ROOT, "data/airports.json"), "utf8")).airports;
const NEW_ENGLAND = new Set(["MA", "ME", "NH", "VT", "RI", "CT"]);
const NE_COUNT = DATA.filter((a) => NEW_ENGLAND.has(a.state)).length;

function open() {
  const html = read("flying/airports/index.html").replace(/<script src=[^>]*><\/script>/g, "");
  const dom = new JSDOM(html, { url: "https://www.andrewsail.com/flying/airports/", runScripts: "dangerously" });
  dom.window.eval(read("js/collection.js"));
  dom.window.eval(read("js/airports-map.js"));
  return dom;
}

test("airport list remains searchable when the map cannot load", () => {
  const dom = open();
  const { document } = dom.window;
  assert.equal(document.querySelectorAll(".map-card").length, NE_COUNT);
  assert.match(document.querySelector("#map-status").textContent, /map could not load/);
  const input = document.querySelector("#map-filter");
  input.value = "Reno";
  input.dispatchEvent(new dom.window.Event("input"));
  assert.equal(document.querySelectorAll(".map-card").length, 0);
  assert.match(document.querySelector(".col-empty").textContent, /No airports in New England/);
  document.querySelector(".col-empty button").click();
  assert.deepEqual([...document.querySelectorAll(".map-card")].map((c) => c.dataset.id), ["KRNO"]);
  input.value = "zzzz";
  input.dispatchEvent(new dom.window.Event("input"));
  document.querySelector(".col-empty button").click();
  assert.equal(document.querySelectorAll(".map-card").length, DATA.length);
  dom.window.close();
});
