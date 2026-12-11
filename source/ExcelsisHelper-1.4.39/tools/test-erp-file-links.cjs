"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createErpFileLinkService, normalizeErpFileLinkInbox } = require("../erp-file-links.cjs");

const share = "\\\\example-server\\Engineering";
const erpRoot = `${share}\\ERP`;
const importRoot = `${erpRoot}\\imports\\filelinks`;
const inbox = `${importRoot}\\inbox`;
const index = `${importRoot}\\users.json`;
const source = `${share}\\Projects\\Bracket.SLDPRT`;
const sourceMapped = "Y:\\Projects\\Bracket.SLDPRT";
const documentOptions = { inbox: "y:\\ERP\\imports\\filelinks\\inbox", userId: "u1", documentPath: sourceMapped,
  isKnownDocument: (raw, real) => [sourceMapped, source].includes(raw) && real === source };
const userIndex = JSON.stringify({ format: "example-file-link-users", users: [{ id: "u1", name: "Example User" }] });
const fsError = (code) => Object.assign(new Error(code), { code });

function fixture() {
  const contents = new Map([[index, userIndex], [source, "untouched"], [`${erpRoot}\\System.pdf`, "untouched"]]);
  const dirs = new Set([share, erpRoot, `${erpRoot}\\imports`, importRoot, inbox, `${share}\\Projects`]);
  const redirects = new Map([["Y:\\", share]]);
  const symbolicLinks = new Set();
  const phases = [];
  let blockedMove = false;
  const io = {
    async realpath(target) { return redirects.get(target) || target; },
    async lstat(target) {
      if (!dirs.has(target) && !contents.has(target)) throw fsError("ENOENT");
      return { isDirectory: () => dirs.has(target), isFile: () => contents.has(target),
        isSymbolicLink: () => symbolicLinks.has(target), size: Buffer.byteLength(contents.get(target) || "") };
    },
    async readFile(target) {
      assert.equal(target, index, "Only the user index may be read, never the source document");
      return Buffer.from(contents.get(target));
    },
    async open(target, mode) {
      assert.equal(mode, "wx");
      assert.match(target, /\\inbox\\link-[a-f0-9]{32}\.tmp$/);
      if (contents.has(target)) throw fsError("EEXIST");
      contents.set(target, "");
      phases.push("open");
      return {
        async writeFile(text, encoding) { assert.equal(encoding, "utf8"); contents.set(target, text); phases.push("write"); },
        async sync() { phases.push("sync"); },
        async close() { phases.push("close"); },
      };
    },
    async rename(from, to) {
      assert.equal(to, from.replace(/\.tmp$/, ".json"));
      assert.ok(!contents.has(to));
      phases.push("rename");
      if (blockedMove) throw fsError("EACCES");
      contents.set(to, contents.get(from));
      contents.delete(from);
    },
  };
  return { service: createErpFileLinkService({ io }), contents, dirs, redirects, symbolicLinks, phases,
    blockRename() { blockedMove = true; }, io };
}

(async () => {
  const { service, contents, redirects, symbolicLinks, phases, blockRename, io } = fixture();
  assert.equal(normalizeErpFileLinkInbox(""), "", "No inbox is required to save general settings");
  assert.equal(normalizeErpFileLinkInbox(`${inbox}\\`), inbox);
  assert.throws(() => normalizeErpFileLinkInbox("Y:\\ERP\\imports\\cadmodels"), /filelinks/);
  assert.deepEqual(await service.listUsers(documentOptions.inbox), [{ id: "u1", name: "Example User" }]);
  await assert.rejects(service.listUsers(`${share}Extra\\ERP\\imports\\filelinks\\inbox`), /mapped Y:/);
  await assert.rejects(service.publish({ ...documentOptions, inbox: "" }), /Set the ERP/);
  await assert.rejects(service.publish({ ...documentOptions, userId: "not-listed" }), /Select a current ERP user/);
  await assert.rejects(service.publish({ ...documentOptions, isKnownDocument: () => false }), /no longer in the list/);
  await assert.rejects(service.publish({ ...documentOptions, documentPath: `${erpRoot}\\System.pdf` }), /system files/);
  for (const invalid of ["C:\\Bracket.SLDPRT", "X:\\Bracket.SLDPRT", "Y:Bracket.SLDPRT",
    "Y:\\Projects\\..\\Bracket.SLDPRT", `${source}:stream`, "Y:\\Projects\\NUL.SLDPRT",
    "\\\\?\\Y:\\Bracket.SLDPRT", `${share}Extra\\Projects\\Bracket.SLDPRT`]) {
    await assert.rejects(service.publish({ ...documentOptions, documentPath: invalid }), /mapped Y:/);
  }
  redirects.set("Y:\\", "Y:\\");
  await assert.rejects(service.publish(documentOptions), /network drive Y:/);
  redirects.set("Y:\\", share);
  symbolicLinks.add(`${share}\\Projects`);
  await assert.rejects(service.publish(documentOptions), /Redirected/);
  symbolicLinks.clear();
  redirects.set(source, `${share}\\Other\\Bracket.SLDPRT`);
  await assert.rejects(service.publish(documentOptions), /Redirected/);
  redirects.delete(source);
  contents.delete(source);
  await assert.rejects(service.publish(documentOptions), /source file is unavailable/);
  contents.set(source, "untouched");
  contents.set(index, "corrupt index");
  await assert.rejects(service.publish(documentOptions), /user list is unavailable or invalid/);
  contents.set(index, userIndex);
  assert.deepEqual(phases, [], "No sidecar may be started when validation fails");

  const first = await service.publish(documentOptions);
  assert.deepEqual(phases, ["open", "write", "sync", "close", "rename"]);
  assert.match(first.name, /^link-[a-f0-9]{32}\.json$/);
  const linked = JSON.parse(contents.get(`${inbox}\\${first.name}`));
  assert.deepEqual(linked, { format: "example-file-link", version: 1, operationId: first.operationId, userId: "u1", paths: [source] });
  const unc = await service.publish({ ...documentOptions, inbox, documentPath: source });
  assert.notEqual(first.name, unc.name);
  const collision = createErpFileLinkService({ io, uuid: () => first.operationId });
  await assert.rejects(collision.publish(documentOptions), /already exists/);
  assert.deepEqual(JSON.parse(contents.get(`${inbox}\\${first.name}`)), linked);
  blockRename();
  await assert.rejects(service.publish(documentOptions), /EACCES/);
  assert.equal([...contents.keys()].filter(name => name.startsWith(`${inbox}\\`) && name.endsWith(".json")).length, 2);
  assert.equal(contents.get(source), "untouched");

  const code = fs.readFileSync(path.join(__dirname, "..", "automation.js"), "utf8");
  const start = code.indexOf("function erpFileLinkMenuItem(");
  const end = code.indexOf("async function linkFileToErpForEntry(", start);
  const render = vm.runInNewContext(`${code.slice(start, end)}\nerpFileLinkMenuItem`, {
    t: value => value, escapeHtml: value => value, escapeAttr: value => value,
  });
  assert.match(render({ path: sourceMapped }), /data-action="link-file-to-erp">Link file to ERP/);
  assert.doesNotMatch(render({ path: source }), /disabled/);
  assert.match(render({ path: "C:\\Test.SLDPRT" }), /disabled/);
  assert.match(render({ path: sourceMapped, missing: true }), /disabled/);
  assert.match(code, /linkFileToErpForEntry\(entry, "recent"\)/);
  assert.match(code, /linkFileToErpForEntry\(entry, "search"\)/);
  console.log("ERP file links: mapped/UNC paths, guarded queue, user selection contract, and both menus passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
