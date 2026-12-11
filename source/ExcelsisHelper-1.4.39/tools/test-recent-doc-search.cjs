"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const main = fs.readFileSync(path.join(root, "main.cjs"), "utf8");
const renderer = fs.readFileSync(path.join(root, "automation.js"), "utf8");
function between(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

const entries = Object.freeze([
  { id: "path-only", title: "Main assembly.SLDASM", type: "assembly",
    path: "\\\\server\\share\\Projects\\Clamp Project\\Machine\\root.SLDASM" },
  { id: "filename", title: "Clamp-plate.SLDPRT", type: "part", path: "C:\\Other\\Clamp-plate.SLDPRT" },
  { id: "actual-filename", title: "Bracket alias", type: "part", path: "C:\\Other\\Clamp-bracket.SLDPRT" },
  { id: "mapped-path", title: "Frame.SLDASM", type: "assembly", path: "\\\\server\\share\\opaque\\frame.SLDASM",
    displayPath: "Y:\\Projects\\Clamp Project\\frame.SLDASM" },
  { id: "unrelated", title: "Other.SLDPRT", type: "part", path: "C:\\Other\\Other.SLDPRT" },
  { id: "drawing", title: "Drawing.SLDDRW", type: "drawing", path: "C:\\Projects\\Clamp Project\\root.SLDDRW" },
  { id: "title-only", title: "Clamp document.SLDPRT", type: "part", path: "C:\\Other\\document.SLDPRT" },
  { id: "missing-title", title: "", type: "part", path: "C:\\Other\\Clamp-washer.SLDPRT" },
  { id: "literal", title: "[Clamp] cut.SLDPRT", type: "part", path: "C:\\Other\\[Clamp] cut.SLDPRT" },
  { id: "unicode", title: "St\u00fctze.SLDPRT", type: "part", path: "C:\\Projects\\St\u00fctze.SLDPRT" },
  { id: "cam", title: "Setup.prz", type: "solidcam", path: "C:\\Projects\\Clamp Project\\Setup.prz" },
  { id: "cross-field", title: "Crown cover", type: "part", path: "C:\\Projects\\Clamp Project\\stock.SLDPRT" },
  { id: "distant-folder", title: "Other assembly.SLDASM", type: "assembly",
    path: "Y:\\Projects\\Robotforklift\\Frame\\Other.SLDASM" },
  { id: "strong-folder", title: "Assembly.SLDASM", type: "assembly",
    path: "Y:\\Projects\\Forkliftextension\\Assembly.SLDASM" },
  { id: "weak-name", title: "Forklifter.SLDPRT", type: "part", path: "Y:\\Other\\Forklifter.SLDPRT" },
  { id: "fuzzy-name", title: "Forklife.SLDPRT", type: "part", path: "Y:\\Other\\Forklife.SLDPRT" },
].map(Object.freeze));
const original = JSON.stringify(entries);
const displayPaths = new Map(entries.map(entry => [entry.path, entry.displayPath || entry.path]));
const handlers = new Map();
const host = {
  path: path.win32, pathToFileURL,
  trustedIpcHandle: (channel, handler) => handlers.set(channel, handler),
  mergeSolidWorksRecentFileListIntoCache: async () => 0,
  loadRecentDocs: async () => entries,
  shouldExcludeDocPath: () => false,
  classifyDocType: file => ({ ".sldasm": "assembly", ".sldprt": "part", ".slddrw": "drawing", ".prz": "solidcam" })[path.win32.extname(file).toLowerCase()],
  displayPathOf: file => displayPaths.get(file) || file,
  pathExists: async () => true,
  rootOfPath: file => path.win32.parse(file).root,
  thumbPathForDoc: () => "C:\\Mock\\existing-thumbnail.png",
  readThumbnailState: async file => ({ blank: false, missing: false, path: file, mtimeMs: 1 }),
  queueThumbnailExtraction: async () => {},
  saveRecentDocs: () => { throw new Error("Search must not save the fixture cache."); },
  fs: { unlink: () => { throw new Error("Search must not delete fixture thumbnails."); } },
  RECENT_DOC_DEFAULT_LIST_LIMIT: 2, RECENT_DOC_THUMB_BATCH_LIMIT: 2, THUMB_PRIORITY_RECENT_DOC: 1,
};
vm.createContext(host);
vm.runInContext(between(main, "function normalizeForSearch", "function shouldSkipDocSearchDirectory"), host);
vm.runInContext(between(main, "async function mapWithConcurrency", 'trustedIpcHandle("automation:list-worklogs"'), host);
const listRecentDocs = handlers.get("automation:list-recent-docs");
assert.equal(typeof listRecentDocs, "function");
const ids = values => Array.from(values, value => value.id);
const all = ids(entries);
const clamp = ["filename", "actual-filename", "title-only", "missing-title", "mapped-path", "drawing", "cam", "cross-field", "literal", "path-only"];
const cases = [
  { query: "clamp", expected: clamp },
  { query: "  cLaMp  ", expected: clamp },
  { query: "clamp", filter: "assembly", expected: ["mapped-path", "path-only"] },
  { query: "clamp", filter: "part", expected: ["filename", "actual-filename", "title-only", "missing-title", "cross-field", "literal"] },
  { query: "clamp", filter: "drawing", expected: ["drawing"] },
  { query: "clamp", filter: "solidcam", expected: ["cam"] },
  { query: "clamp crown", expected: ["cross-field"] },
  { query: "machine clamp", expected: ["path-only"] },
  { query: "CLAMP  bracket", expected: ["actual-filename"] },
  { query: "Y:\\Projects\\Clamp", expected: ["mapped-path"] },
  { query: "Y:/Projects/Clamp", expected: ["mapped-path"] },
  { query: "root", expected: ["path-only", "drawing"] },
  { query: "[clamp]", expected: ["literal"] },
  { query: "ST\u00dcTZE", expected: ["unicode"] },
  { query: "stutze", expected: ["unicode"] },
  { query: "forklift", expected: ["weak-name", "strong-folder", "distant-folder"] },
  { query: "forklift", filter: "assembly", expected: ["strong-folder", "distant-folder"] },
  { query: "forklift assembly", expected: ["strong-folder", "distant-folder"] },
  { query: "unknown-project", expected: [] },
  { query: "clamp missing-token", expected: [] },
  { query: "", expected: all },
  { query: "   ", expected: all },
  { query: "", showAll: true, expected: all },
  { query: "", filter: "assembly", expected: ["path-only", "mapped-path", "distant-folder", "strong-folder"] },
];

async function checkDocSearch() {
  const index = { entries: entries.map(entry => ({ ...entry, name: path.win32.basename(entry.path), mtimeMs: 1 })) };
  index.entries.push({ id: "same-folder-nc", path: "X:\\Jobs\\Forklift\\Toolpath.MPF", name: "Toolpath.MPF", mtimeMs: 2 });
  Object.assign(host, {
    ensureDocSearchIndexFresh: async () => index,
    docSearchSeedMeta: async () => null,
    docSearchPathKey: file => path.win32.normalize(file).toLowerCase(),
    emptyDocSearchTargetScan: () => ({}),
    getDocSearchTargetSnapshot: () => ({}),
    docSearchIndexPath: () => "mock-index.json",
    docSearchIndexRoot: () => "mock-index",
    docSearchScanState: {},
    docSearchFileTypeFilter: type => type === "assembly"
      ? { key: type, label: "Assemblies", exts: new Set([".sldasm"]) }
      : type === "mpf" ? { key: type, exts: new Set([".mpf"]) } : { key: "all", label: "All", exts: null },
    DOC_SEARCH_FILETYPE_FILTERS: { solidworks: { exts: [".sldprt", ".sldasm", ".slddrw"] } },
    canThumbnailSearchEntry: () => false,
    DOC_SEARCH_NO_THUMB_EXTENSIONS: new Set(), DOC_SEARCH_THUMB_BATCH_LIMIT: 2, THUMB_PRIORITY_DOC_SEARCH: 1,
    DOC_SEARCH_PAGE_SIZE: 40, DOC_SEARCH_RESULT_LIMIT: 180,
  });
  vm.runInContext(between(main, 'trustedIpcHandle("automation:doc-search"',
    'trustedIpcHandle("automation:delete-doc-search-cache"'), host);
  const search = request => handlers.get("automation:doc-search")({}, request);
  const mixed = await search({ query: "forklift" });
  assert.deepEqual(ids(mixed.entries.slice(0, 5)), ["weak-name", "strong-folder", "same-folder-nc", "distant-folder", "fuzzy-name"]);
  assert.equal(mixed.entries[1].matchSource, "path");
  assert.equal(mixed.entries[4].matchSource, "filename");
  const assemblies = await search({ query: "forklift", fileType: "assembly" });
  assert.deepEqual(ids(assemblies.entries.slice(0, 2)), ["strong-folder", "distant-folder"]);
  assert.ok(assemblies.entries.every(entry => path.win32.extname(entry.path) === ".SLDASM"));
  assert.equal((await search({ query: "Y:/Projects/Clamp" })).entries[0].id, "mapped-path");
  assert.equal((await search({ query: "forklift assembly" })).entries[0].id, "strong-folder");
  assert.equal((await search({ query: "stutze" })).entries[0].id, "unicode");
  assert.equal((await search({ query: "toolpath" })).entries[0].id, "same-folder-nc");
  assert.deepEqual(ids((await search({ query: "forklift", fileType: "mpf" })).entries), ["same-folder-nc"]);
  const secondPage = await search({ query: "forklift", pageSize: 1, page: 1 });
  assert.deepEqual(ids(secondPage.entries), ["strong-folder"]);
  assert.equal(new Set(ids(mixed.entries)).size, mixed.entries.length);
  assert.equal((await search({ seedPath: entries.find(entry => entry.id === "weak-name").path })).mode, "active-part");
  assert.equal((await search({})).mode, "latest");
  assert.equal((await search({ fileType: "assembly" })).mode, "type-recent");
}

async function checkRecentRefresh() {
  const pending = new Map(), rendered = [];
  const state = { filter: "all", search: "old", showAll: false };
  const view = vm.createContext({ recentDocsState: state, ui: { recentDocsList: {} },
    api: { listRecentDocs: ({ query }) => new Promise(resolve => pending.set(query, resolve)) },
    renderRecentDocs: result => rendered.push(result) });
  vm.runInContext(between(renderer, "async function refreshRecentDocsList", "function scheduleRecentDocsRefresh")
    + "\nthis.refresh = refreshRecentDocsList;", view);
  const old = view.refresh();
  state.search = "new";
  const fresh = view.refresh();
  pending.get("new")({ ok: true, entries: ["new"] });
  pending.get("old")({ ok: true, entries: ["old"] });
  await Promise.all([old, fresh]);
  assert.deepEqual(rendered, [["new"]]);

  const scroller = { scrollTop: 600 };
  state.search = "stutze";
  state.resetRender = true;
  Object.assign(view, {
    ui: { recentDocsList: { replaceChildren() {} } },
    recentDocsScrollContainer: () => scroller,
    RECENT_DOCS_RENDER_BATCH_SIZE: 40,
    appendRecentDocsBatch: () => {},
  });
  vm.runInContext(between(renderer, "function renderRecentDocs", "function formatWorklogDate")
    + "\nthis.render = renderRecentDocs;", view);
  const ranked = [entries.find(entry => entry.id === "unicode")];
  view.render(ranked);
  assert.equal(state.filteredEntries, ranked, "Renderer must not re-filter accepted backend results");
  assert.equal(scroller.scrollTop, 0, "A new search starts at the top-ranked result");
}

async function run() {
  const failures = [];
  for (const test of cases) {
    const filter = test.filter || "all";
    const description = `${filter}/${JSON.stringify(test.query)}/${Boolean(test.showAll)}`;
    const result = await listRecentDocs({}, { filter, query: test.query, showAll: Boolean(test.showAll) });
    const searching = Boolean(test.query.trim());
    const selected = searching || test.showAll ? test.expected : test.expected.slice(0, 2);
    try {
      assert.deepEqual(ids(result.entries), selected, "Path matches must not disappear when a filename also matches");
      assert.equal(result.filteredCount, test.expected.length);
      assert.equal(result.totalCount, entries.length);
      assert.equal(result.limited, !test.showAll && !searching && test.expected.length > selected.length);
      assert.equal(result.canToggleAll, !searching && test.expected.length > 2);
      assert.equal(new Set(ids(result.entries)).size, result.entries.length, "Name and path matches must not duplicate a row");
    } catch (error) { failures.push(`Backend ${description}: ${error.message}`); }
  }
  assert.equal(JSON.stringify(entries), original, "Searching must not mutate the cached document records or order");
  assert.deepEqual(failures, []);
  await checkDocSearch();
  await checkRecentRefresh();
  console.log(`Recents and Doc Search passed: ${cases.length} recent search cases, mixed filename/folder matches, relevance, indexed pagination and stale response handling.`);
}

run().catch(error => { console.error(error); process.exitCode = 1; });
