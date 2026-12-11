"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const { inspectGlb, makeCadExportNames, parseGlbBridgeResult, prepareCadExport, publishCadExport } = require("../cad-model-runtime/cad-model-export.cjs");

const mainSource = fsSync.readFileSync(path.join(__dirname, "..", "main.cjs"), "utf8");
const workflowSource = fsSync.readFileSync(path.join(__dirname, "..", "cad-model-runtime", "cad-model-workflow.cjs"), "utf8");
const projectStart = mainSource.indexOf("function splitPathSegmentsForProject(");
const projectEnd = mainSource.indexOf("function localDateKey(", projectStart);
assert.ok(projectStart >= 0 && projectEnd > projectStart);
assert.match(mainSource, /projectNameFromDocPath,/);
assert.match(workflowSource, /projectName:\s*projectNameFromDocPath\(source\.sourcePath\)/);
const projectContext = {
  path: path.win32,
  activeProjectNameRegex: /^ABC-\d{2}-\d{2,3}(?:[_\-\s].*)?$/i,
  activeProjectRootNames: ["CompanyProjects"],
};
vm.createContext(projectContext);
vm.runInContext(`${mainSource.slice(projectStart, projectEnd)}\nthis.projectNameFromDocPath = projectNameFromDocPath;`, projectContext);
assert.equal(projectContext.projectNameFromDocPath("C:\\CompanyProjects\\2026\\ABC-26-001 Example\\model.SLDASM"),
  "ABC-26-001 Example");
assert.equal(projectContext.projectNameFromDocPath("C:\\CompanyProjects\\Example Project\\model.SLDASM"),
  "Example Project");
assert.equal(projectContext.projectNameFromDocPath("C:\\Temp\\Loose folder\\model.SLDPRT"),
  "Loose folder");

function tinyGlb(draco = false, includeEmptyMesh = false, edit = () => {}, binOverride = null) {
  const json = {
    asset: { version: "2.0" }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [draco
      ? { attributes: { POSITION: 0 }, extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: 0 } } } }
      : { attributes: { POSITION: 0 } }] }, ...(includeEmptyMesh ? [{ primitives: [] }] : [])],
    accessors: [{ ...(draco ? {} : { bufferView: 0 }), componentType: 5126, type: "VEC3", count: 3 }],
    bufferViews: [{ buffer: 0, byteLength: draco ? 16 : 36 }],
    buffers: [{ byteLength: draco ? 16 : 36 }],
  };
  const data = Buffer.alloc(draco ? 16 : 36);
  if (draco) data.write("DRACO", 0, "ascii");
  else { data.writeFloatLE(1, 12); data.writeFloatLE(1, 28); }
  edit(json, data);
  const bin = binOverride || data;
  const scene = Buffer.from(JSON.stringify(json), "utf8");
  const length = Math.ceil(scene.length / 4) * 4;
  const result = Buffer.alloc(28 + length + bin.length, 0x20);
  result.write("glTF", 0, "ascii");
  result.writeUInt32LE(2, 4);
  result.writeUInt32LE(result.length, 8);
  result.writeUInt32LE(length, 12);
  result.write("JSON", 16, "ascii");
  scene.copy(result, 20);
  result.writeUInt32LE(bin.length, 20 + length);
  result.write("BIN\0", 24 + length, "ascii");
  bin.copy(result, 28 + length);
  return result;
}

(async () => {
  require("./test-cad-model-bridge.cjs")();
  const fixture = path.join(os.tmpdir(), `excelsis-cad-export-test-${crypto.randomUUID()}`);
  const folder = path.join(fixture, "User Documents", "Excelsis Helper", "ERP", "imports", "cadmodels");
  await assert.rejects(fs.stat(folder), { code: "ENOENT" });
  const prepared = await prepareCadExport(folder);
  assert.equal(prepared.root, folder);
  assert.ok((await fs.stat(folder)).isDirectory());
  assert.ok((await fs.stat(prepared.staging)).isDirectory());
  const sentinel = path.join(folder, "existing-export.json");
  await fs.writeFile(sentinel, "existing export stays unchanged", { flag: "wx" });
  assert.equal((await prepareCadExport(folder)).staging, prepared.staging);
  assert.equal(await fs.readFile(sentinel, "utf8"), "existing export stays unchanged");
  const freshInbox = path.join(fixture, "P\u00e9lda inbox", "imports", "cadmodels");
  const concurrent = await Promise.all(Array.from({ length: 3 }, () => prepareCadExport(freshInbox)));
  assert.equal(new Set(concurrent.map(item => item.stagedGlb)).size, 3);
  assert.ok(concurrent.every(item => item.root === freshInbox && item.staging === path.join(freshInbox, ".staging")));
  await assert.rejects(prepareCadExport("relative/cadmodels"), /absolute path/);
  const blocker = path.join(fixture, "not-a-folder");
  await fs.writeFile(blocker, "keep this file", { flag: "wx" });
  await assert.rejects(prepareCadExport(blocker), /Cannot prepare CAD model drop folder/);
  await assert.rejects(prepareCadExport(path.join(blocker, "imports", "cadmodels")), /Cannot prepare CAD model drop folder/);
  assert.equal(await fs.readFile(blocker, "utf8"), "keep this file");
  const blockedStaging = path.join(fixture, "blocked-staging");
  await fs.mkdir(blockedStaging);
  await fs.writeFile(path.join(blockedStaging, ".staging"), "keep staging file", { flag: "wx" });
  await assert.rejects(prepareCadExport(blockedStaging), /Cannot prepare CAD model drop folder/);
  assert.equal(await fs.readFile(path.join(blockedStaging, ".staging"), "utf8"), "keep staging file");
  const exportModuleSource = fsSync.readFileSync(path.join(__dirname, "..", "cad-model-runtime", "cad-model-export.cjs"), "utf8");
  for (const code of ["EACCES", "ENOENT"]) {
    const calls = [];
    const context = { module: { exports: {} }, require(name) {
      if (name === "node:fs/promises") return { async mkdir(target, options) {
        calls.push({ target, recursive: options.recursive });
        throw Object.assign(new Error(`${code}: fixture destination unavailable`), { code });
      } };
      if (name === "./cad-model-mirror.cjs") return {};
      return require(name);
    } };
    vm.runInNewContext(exportModuleSource, context);
    await assert.rejects(context.module.exports.prepareCadExport(folder), error => {
      assert.equal(error.cause.code, code);
      assert.ok(error.message.includes(folder) && error.message.includes(code));
      return true;
    });
    assert.deepEqual(calls, [{ target: folder, recursive: true }], "Unavailable destinations must not fall back elsewhere");
  }
  await fs.writeFile(prepared.stagedGlb, tinyGlb(), { flag: "wx" });
  const info = await inspectGlb(prepared.stagedGlb);
  assert.equal(info.meshes, 1);
  const dracoPath = path.join(folder, "draco.glb");
  await fs.writeFile(dracoPath, tinyGlb(true));
  assert.equal((await inspectGlb(dracoPath)).meshes, 1);
  const emptyPath = path.join(folder, "empty-mesh.glb");
  await fs.writeFile(emptyPath, tinyGlb(false, true));
  await assert.rejects(inspectGlb(emptyPath), /empty mesh/);
  const invalids = [
    ["missing-binary", tinyGlb(false, false, () => {}, Buffer.alloc(0)), /binary geometry/],
    ["declared-too-large", tinyGlb(false, false, j => { j.buffers[0].byteLength = 1472856; }), /binary geometry/],
    ["view-too-large", tinyGlb(false, false, j => { j.bufferViews[0].byteLength = 40; }), /buffer view/],
    ["positions-empty", tinyGlb(false, false, j => { j.accessors[0].count = 0; }), /triangle positions/],
    ["positions-too-large", tinyGlb(false, false, j => { j.accessors[0].count = 30; }), /buffer view/],
    ["unreachable-mesh", tinyGlb(false, false, j => { j.scenes[0].nodes = []; }), /active scene/],
    ["degenerate", tinyGlb(false, false, (_j, b) => b.fill(0)), /degenerate/],
    ["non-finite", tinyGlb(false, false, (_j, b) => b.writeFloatLE(NaN, 0)), /Non-finite/],
    ["cycle", tinyGlb(false, false, j => { j.nodes[0].children = [0]; }), /hierarchy/],
    ["invalid-draco", tinyGlb(true, false, (_j, b) => b.fill(0)), /Draco geometry/],
  ];
  for (const [name, data, pattern] of invalids) {
    const target = path.join(folder, `${name}.glb`);
    await fs.writeFile(target, data);
    await assert.rejects(inspectGlb(target), pattern, name);
  }
  const sourcePath = "C:\\Projects\\P\u00e9lda Assembly.SLDASM";
  const sourceHex = Array.from(sourcePath, (character) =>
    character.charCodeAt(0).toString(16).padStart(4, "0")).join("");
  const configHex = Array.from("Default", (character) =>
    character.charCodeAt(0).toString(16).padStart(4, "0")).join("");
  const bridgeLines = [
    `SOURCE_PATH_HEX=${sourceHex}`, "SOURCE_TYPE=assembly", "SOURCE_UNCHANGED=True",
    "ACTIVE_UNCHANGED=True", `SOURCE_CONFIG_HEX=${configHex}`,
    "SOURCE_STAMP=156800", "EXPORT_MS=4800", "RESULT_STATUS=OK",
  ];
  const source = parseGlbBridgeResult(bridgeLines.join("\n"), "", 0);
  assert.equal(source.sourcePath, sourcePath);
  assert.equal(source.elapsedMs, 4800);
  assert.equal(source.configuration, "Default");
  assert.equal(source.updateStamp, 156800);
  const attempts = [
    "SAVE_ATTEMPT_1=IModelDoc2.SaveAs3; status=256; warnings=0; COM=0; ms=1; returned=False",
    "SAVE_ATTEMPT_2=IModelDocExtension.SaveAs3; status=0; warnings=1; COM=0; ms=10; returned=True",
    "SAVE_ATTEMPT_COUNT=2", "SAVE_METHOD=IModelDocExtension.SaveAs3",
  ];
  const retried = parseGlbBridgeResult([...bridgeLines, ...attempts].join("\n"), "", 0);
  assert.equal(retried.saveMethod, "IModelDocExtension.SaveAs3");
  assert.equal(retried.saveAttempts.length, 2);
  assert.match(retried.saveAttempts[0], /status=256/);
  for (const [trueValue, falseValue] of [["1", "0"], ["-1", "0"]]) {
    const numeric = attempts.map(line => line.replace("returned=True", `returned=${trueValue}`)
      .replace("returned=False", `returned=${falseValue}`));
    assert.equal(parseGlbBridgeResult([...bridgeLines, ...numeric].join("\n"), "", 0).saveAttempts.length, 2);
  }
  for (const invalid of [
    attempts.map(line => line.replace("SAVE_ATTEMPT_COUNT=2", "SAVE_ATTEMPT_COUNT=7")),
    attempts.map(line => line.replace("SAVE_METHOD=IModelDocExtension.SaveAs3", "SAVE_METHOD=OtherMethod")),
    attempts.filter(line => !line.startsWith("SAVE_ATTEMPT_2=")),
    attempts.map(line => line.replace("COM=0", "COM=NaN")),
  ]) assert.throws(() => parseGlbBridgeResult([...bridgeLines, ...invalid].join("\n"), "", 0), /save-method diagnostics/);
  const commandMethods = ["IModelDoc2.SaveAs3", "IModelDocExtension.SaveAs3", "IModelDocExtension.SaveAs2",
    "IModelDocExtension.SaveAs", "IModelDoc2.SaveAs4", "ISldWorks.RunCommand(SaveAs)"];
  const commandAttempts = commandMethods.map((method, index) =>
    `SAVE_ATTEMPT_${index + 1}=${method}; status=${index === 0 ? 256 : 0}; warnings=0; COM=${index > 0 && index < 5 ? 13 : 0}; ms=1; returned=${index === 5 ? 1 : 0}`);
  commandAttempts.push("SAVE_ATTEMPT_COUNT=6", "SAVE_METHOD=ISldWorks.RunCommand(SaveAs)");
  const command = parseGlbBridgeResult([...bridgeLines, ...commandAttempts].join("\n"), "", 0);
  assert.equal(command.saveMethod, "ISldWorks.RunCommand(SaveAs)");
  assert.equal(command.saveAttempts.length, 6);
  for (const line of ["SOURCE_UNCHANGED", "ACTIVE_UNCHANGED"]) {
    for (const value of ["False", "Igaz", "Hamis"]) {
      const badIdentity = bridgeLines.map(item => item.replace(`${line}=True`, `${line}=${value}`));
      assert.throws(() => parseGlbBridgeResult([...badIdentity, ...commandAttempts].join("\n"), "", 0), /did not verify/);
    }
  }
  assert.throws(() => parseGlbBridgeResult([...attempts, "ERROR=All methods failed."].join("\n"), "", 1), error => {
    assert.equal(error.message, "All methods failed.");
    assert.equal(error.saveAttempts.length, 2);
    return true;
  });
  for (const invalid of [
    attempts.map(line => line.replace("returned=False", "returned=")),
    attempts.map(line => line.replace("COM=0", "COM=NaN")),
    attempts.map(line => line.replace("SAVE_ATTEMPT_COUNT=2", "SAVE_ATTEMPT_COUNT=999999999")),
  ]) assert.throws(() => parseGlbBridgeResult([...invalid, "ERROR=Native save failed with status 256."].join("\n"), "", 1), error => {
    assert.equal(error.message, "Native save failed with status 256.");
    assert.match(error.saveDiagnosticsError, /invalid save-method diagnostics/);
    assert.equal(error.saveAttempts.length, 2);
    return true;
  });
  assert.throws(() => parseGlbBridgeResult(bridgeLines.filter((line) =>
    !line.startsWith("SOURCE_STAMP=")).join("\n"), "", 0), /configuration or update stamp/);
  const names = makeCadExportNames(sourcePath, new Date("2026-09-24T12:00:00.000Z"), "abcd1234");
  assert.match(names.glb, /^P\u00e9lda Assembly_20260924T120000-000Z_abcd1234\.glb$/);
  const result = await publishCadExport(prepared, { ...source, projectName: "ABC-26-001 Example" }, info);
  const metadata = JSON.parse(await fs.readFile(result.metadataPath, "utf8"));
  assert.equal(metadata.glbFile, path.basename(result.glbPath));
  assert.deepEqual(metadata.source, {
    type: "assembly", name: "P\u00e9lda Assembly.SLDASM", root: "C:\\Projects",
  });
  assert.equal(metadata.projectName, "ABC-26-001 Example");
  assert.equal((await fs.readFile(result.glbPath)).equals(tinyGlb()), true);
  assert.equal(await fs.stat(prepared.stagedGlb).then(() => true, () => false), false);
  const fallback = await prepareCadExport(folder);
  await fs.writeFile(fallback.stagedGlb, tinyGlb(), { flag: "wx" });
  const fallbackResult = await publishCadExport(fallback, {
    sourcePath: "C:\\Temp\\Loose folder\\model.SLDPRT", documentType: "part",
  }, info);
  const fallbackMetadata = JSON.parse(await fs.readFile(fallbackResult.metadataPath, "utf8"));
  assert.equal(fallbackMetadata.projectName, "Loose folder");
  assert.throws(() => parseGlbBridgeResult("ERROR=Clear selections before exporting the full model.", "", 1), /Clear selections/);
  const badPath = path.join(folder, "bad.glb");
  const corrupt = tinyGlb();
  corrupt.writeUInt32LE(corrupt.length + 1, 8);
  await fs.writeFile(badPath, corrupt);
  await assert.rejects(inspectGlb(badPath), /header or declared length/);
  console.log("CAD inbox auto-creation, path failures, GLB integrity and JSON-last delivery passed.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
