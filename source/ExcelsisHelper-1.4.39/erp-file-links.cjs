"use strict";

const fs = require("node:fs/promises");
const path = require("node:path").win32;
const { randomUUID } = require("node:crypto");

const MAX_PATH = 2048;
const MAX_USER_INDEX_BYTES = 64 * 1024;
const INBOX_REQUIRED = "Set the ERP file links inbox in Settings.";
const USER_REQUIRED = "Select a current ERP user in Settings.";
const Y_PATH_REQUIRED = "Only files and inboxes on the mapped Y: share can be used.";
const key = (value) => value.toLowerCase();
const inside = (value, root) => key(value).startsWith(`${key(root)}\\`);

function normalizeYPath(value) {
  if (typeof value !== "string" || value.length > MAX_PATH || /[\x00-\x1f\x7f"*?<>|]/.test(value)) {
    throw new Error(Y_PATH_REQUIRED);
  }
  const windowsPath = value.replace(/\//g, "\\");
  const mapped = /^Y:\\/i.test(windowsPath);
  if (!mapped && !windowsPath.startsWith("\\\\")) throw new Error(Y_PATH_REQUIRED);
  const relative = windowsPath.slice(mapped ? 3 : 2).replace(/\\$/, "");
  const parts = relative ? relative.split("\\") : [];
  if ((!mapped && parts.length < 2) || parts.some(part => !part || /[ .]$|:/.test(part)
    || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(part))) {
    throw new Error(Y_PATH_REQUIRED);
  }
  return (mapped ? "Y:\\" : "\\\\") + parts.join("\\");
}

function normalizeErpFileLinkInbox(value) {
  if (!value) return "";
  const inbox = normalizeYPath(value);
  if (!/\\imports\\filelinks\\inbox$/i.test(inbox)) {
    throw new Error("Use the ERP imports\\filelinks\\inbox folder.");
  }
  return inbox;
}

function canonicalYPath(value, root) {
  const input = normalizeYPath(value);
  const canonical = input.startsWith("Y:\\") ? root + input.slice(2) : input;
  if (canonical.length > MAX_PATH || !inside(canonical, root)) throw new Error(Y_PATH_REQUIRED);
  return canonical;
}

function normalizeRealPath(value) {
  return normalizeYPath(value.replace(/^\\\\\?\\UNC\\/i, "\\\\"));
}

function createErpFileLinkService({ io = fs, uuid = randomUUID } = {}) {
  async function checkTarget(root, target, type, unavailable) {
    let current = root;
    let stat;
    try {
      for (const segment of target.slice(root.length + 1).split("\\")) {
        current += `\\${segment}`;
        stat = await io.lstat(current);
        if (stat.isSymbolicLink()) throw new Error("Redirected files and folders cannot be linked.");
      }
      if (!(type === "file" ? stat.isFile() : stat.isDirectory())) throw new Error(unavailable);
      if (key(normalizeRealPath(await io.realpath(target))) !== key(target)) {
        throw new Error("Redirected files and folders cannot be linked.");
      }
    } catch (error) {
      if (error.code) throw new Error(unavailable);
      throw error;
    }
    return stat;
  }

  async function location(value) {
    const inbox = normalizeErpFileLinkInbox(value);
    if (!inbox) throw new Error(INBOX_REQUIRED);
    let root;
    try { root = normalizeRealPath(await io.realpath("Y:\\")); } catch {}
    if (!root?.startsWith("\\\\")) throw new Error("The network drive Y: is not available.");
    const target = canonicalYPath(inbox, root);
    await checkTarget(root, target, "directory", "The ERP file links inbox is unavailable.");
    return { root, inbox: target };
  }

  async function readUsers({ root, inbox }) {
    const index = path.join(path.dirname(inbox), "users.json");
    const unavailable = "The ERP file link user list is unavailable or invalid.";
    try {
      const stat = await checkTarget(root, index, "file", unavailable);
      if (stat.size > MAX_USER_INDEX_BYTES) throw new Error(unavailable);
      const data = await io.readFile(index);
      if (data.length > MAX_USER_INDEX_BYTES) throw new Error(unavailable);
      const indexData = JSON.parse(data.toString("utf8").replace(/^\uFEFF/, ""));
      // The inbox advertises its protocol namespace; no deployment name is built in.
      const format = typeof indexData?.format === "string"
        && /^([a-z0-9][a-z0-9-]{0,62}-file-link)-users$/.exec(indexData.format)?.[1];
      if (!format || !Array.isArray(indexData.users)) throw new Error(unavailable);
      const users = indexData.users.filter(user => typeof user?.id === "string" && user.id.length > 0
        && user.id.length <= 256 && typeof user.name === "string" && user.name.trim() && user.name.length <= 200);
      if (new Set(users.map(user => user.id)).size !== users.length) throw new Error(unavailable);
      return { format, users: users.map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)) };
    } catch {
      throw new Error(unavailable);
    }
  }

  async function publish({ inbox, userId, documentPath, isKnownDocument }) {
    normalizeYPath(documentPath);
    if (!inbox) throw new Error(INBOX_REQUIRED);
    if (!userId) throw new Error(USER_REQUIRED);
    const resolved = await location(inbox);
    const source = canonicalYPath(documentPath, resolved.root);
    const erpDirectory = path.dirname(path.dirname(path.dirname(resolved.inbox)));
    if (inside(source, erpDirectory)) throw new Error("ERP system files cannot be linked.");
    if (!(await isKnownDocument(documentPath, source))) throw new Error("This document is no longer in the list.");
    await checkTarget(resolved.root, source, "file", "The source file is unavailable.");
    const { format, users } = await readUsers(resolved);
    if (!users.some(user => user.id === userId)) throw new Error(USER_REQUIRED);

    const operationId = uuid().replace(/-/g, "");
    const name = `link-${operationId}.json`;
    const ready = path.join(resolved.inbox, name);
    const temporary = path.join(resolved.inbox, `link-${operationId}.tmp`);
    const message = { format, version: 1, operationId, userId, paths: [source] };
    const file = await io.open(temporary, "wx");
    try {
      await file.writeFile(`${JSON.stringify(message, null, 2)}\n`, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    // The exclusive staging name keeps simultaneous producers from publishing the same operation.
    await io.lstat(ready).then(() => { throw new Error("This ERP link operation already exists."); }, error => {
      if (error.code !== "ENOENT") throw error;
    });
    await io.rename(temporary, ready);
    return { operationId, name };
  }

  return {
    listUsers: async (inbox) => (await readUsers(await location(inbox))).users,
    publish,
  };
}

module.exports = { createErpFileLinkService, normalizeErpFileLinkInbox };
