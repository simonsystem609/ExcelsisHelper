"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { DIAGONAL_SUPPORT_DIRECTIONS } = require("../cad-model-runtime/cad-model-mirror.cjs");
const { captureSwExactComponentBounds, captureSwComponentTessellations, captureSwComponentOwners, decodePartCapture } = require(
  "../cad-model-runtime/cad-model-capture.cjs");

const sourcePath = "C:\\Models\\Assembly.SLDASM";
const capture = { components: [{ name: "Part-1", sourcePath: "C:\\Models\\Part.SLDPRT",
  configuration: "Default", transform: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] }] };
const box = [0, 0, 0, 1, 1, 1];

async function test() {
  const calls = [];
  const session = { async command(request, timeout, binary) {
    calls.push({ request, timeout, binary });
    if (request.op === "boxes") return { format: "excelsis-sw-approx-component-bounds",
      formatVersion: 1, sourcePath, items: [{ sourceIndex: 0, matchedCount: 1, box }] };
    if (request.op === "exact") return { format: "excelsis-sw-exact-component-bounds",
      formatVersion: 1, sourcePath, items: [{ sourceIndex: 0, matchedCount: 1,
        bodyCount: 1, box, shapeInvariant3: 2, shapeInvariant4: 3,
        supports: DIAGONAL_SUPPORT_DIRECTIONS.map(() => [0, 1]) }] };
    if (request.op === "owners") return { format: "excelsis-sw-component-owners", formatVersion: 1,
      sourcePath, items: [{ sourceIndex: 0, matchedCount: 1, visible: true, bodyCount: 1 }] };
    const record = Buffer.alloc(36);
    const result = Buffer.alloc(12 + 8 + record.length);
    result.write("SWBTCH1\0", 0, "ascii");
    result.writeUInt32LE(1, 8);
    result.writeInt32LE(0, 12);
    result.writeUInt32LE(record.length, 16);
    record.copy(result, 20);
    return result;
  } };
  const approx = await captureSwExactComponentBounds(session, sourcePath, capture,
    [0], [], [], true);
  assert.deepEqual(approx.boxes.get(0), box);
  assert.equal(calls[0].request.op, "boxes");
  assert.equal(calls[0].request.requests[0].name, "Part-1");
  const exact = await captureSwExactComponentBounds(session, sourcePath, capture,
    [0], [0], [0]);
  assert.deepEqual(exact.boxes.get(0), box);
  assert.equal(exact.shapes.get(0).shapeInvariant3, 2);
  assert.equal(exact.supports.get(0).length, DIAGONAL_SUPPORT_DIRECTIONS.length);
  assert.equal(calls[1].request.requests[0].includeShape, true);
  assert.equal(calls[1].request.requests[0].supportDirections.length,
    DIAGONAL_SUPPORT_DIRECTIONS.length);
  const tess = await captureSwComponentTessellations(session, sourcePath, capture, [0]);
  assert.equal(tess.get(0).length, 36);
  assert.equal(calls[2].request.op, "tess");
  assert.equal(calls[2].binary, true);
  const owners = await captureSwComponentOwners(session, sourcePath, capture, [0, 0]);
  assert.deepEqual(owners.get(0), { visible: true, bodyCount: 1 });
  assert.equal(calls[3].request.op, "owners");
  assert.equal(calls[3].request.requests.length, 1);
  const ownerReply = items => ({ command: async () => ({ format: "excelsis-sw-component-owners",
    formatVersion: 1, sourcePath, items }) });
  assert.equal((await captureSwComponentOwners(ownerReply([{ sourceIndex: 0, matchedCount: 1,
    visible: null, bodyCount: 0 }]), sourcePath, capture, [0])).size, 0);
  assert.deepEqual((await captureSwComponentOwners(ownerReply([{ sourceIndex: 0, matchedCount: 1,
    visible: false, bodyCount: 0 }]), sourcePath, capture, [0])).get(0), { visible: false, bodyCount: 0 });
  await assert.rejects(captureSwComponentOwners(ownerReply([{ sourceIndex: 1, matchedCount: 1,
    visible: true, bodyCount: 1 }]), sourcePath, capture, [0]), /ambiguous/);
  await assert.rejects(captureSwComponentOwners(ownerReply([]), sourcePath, capture, [0]), /does not match/);
  await assert.rejects(captureSwComponentOwners(session, sourcePath, capture, []), /request count/);

  await assert.rejects(captureSwExactComponentBounds({ command: async () => ({
    format: "excelsis-sw-approx-component-bounds", formatVersion: 1,
    sourcePath: "C:\\Wrong.SLDASM", items: [{ sourceIndex: 0, matchedCount: 1, box }],
  }) }, sourcePath, capture, [0], [], [], true), /does not match/);
  await assert.rejects(captureSwExactComponentBounds({ command: async () => ({
    format: "excelsis-sw-approx-component-bounds", formatVersion: 1,
    sourcePath, items: [{ sourceIndex: 1, matchedCount: 1, box }],
  }) }, sourcePath, capture, [0], [], [], true), /ambiguous component identity/);
  await assert.rejects(captureSwComponentTessellations({ command: async () => Buffer.alloc(12) },
    sourcePath, capture, [0]), /batch header/);
  const identity = { sourcePath: "C:\\Models\\Part.SLDPRT", configuration: "Default", updateStamp: 15 };
  const triangle = Buffer.alloc(84);
  triangle.write("SWTRI1\0\0", 0, "ascii");
  triangle.writeUInt32LE(3, 8);
  const report = { format: "excelsis-sw-part-geometry", formatVersion: 1,
    ...identity, bodyCount: 2, bodies: [0, 1].map(bodyIndex => ({ bodyIndex, tessellationBytes: 84 })) };
  const packet = value => {
    const header = Buffer.from(JSON.stringify(value));
    const result = Buffer.alloc(12 + header.length + 168);
    result.write("SWPART1\0", 0, "ascii");
    result.writeUInt32LE(header.length, 8);
    header.copy(result, 12);
    triangle.copy(result, 12 + header.length);
    triangle.copy(result, 12 + header.length + 84);
    return result;
  };
  const decoded = decodePartCapture(packet(report), identity, 2);
  assert.equal(decoded.bodies.length, 2);
  assert.equal(decoded.bodies[1].triangles.length, 84);
  assert.throws(() => decodePartCapture(packet(report), identity, 1), /bodies changed/);
  assert.throws(() => decodePartCapture(packet({ ...report, updateStamp: 16 }), identity, 2), /does not match/);
  assert.throws(() => decodePartCapture(packet({ ...report, configuration: "Other" }), identity, 2), /does not match/);
  assert.throws(() => decodePartCapture(packet(report).subarray(0, -1), identity, 2), /incomplete tessellation/);
  assert.throws(() => decodePartCapture(Buffer.concat([packet(report), Buffer.alloc(1)]), identity, 2), /Unexpected/);
  console.log("CAD capture session contract tests passed.");
}

function testNativeOwners() {
  if (process.platform !== "win32") return;
  const source = fs.readFileSync(path.join(__dirname, "..", "scripts", "capture-sw-assembly-session.cs"), "utf8");
  const method = source.match(/    private static Dictionary<string, object> ReadComponentOwner\([\s\S]*?(?=    private static void VerifyCaptureTarget)/)[0]
    .replace(/IComponent2/g, "FakeComponent");
  assert.doesNotMatch(method, /\.IsSuppressed\(|SetSuppression|Resolve|Activate|Save|OpenDoc/);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cad-owner-check-"));
  const input = path.join(folder, "owner.cs"), output = path.join(folder, "owner.exe");
  fs.writeFileSync(input, `using System; using System.IO; using System.Collections.Generic;
class OwnerCheck {
${method}
static void Check(bool value) { if(!value) throw new Exception("Native ownership visibility check failed"); }
static void Main() {
 var root = new FakeComponent { Root=true };
 var child = new FakeComponent { Parent=root, Suppression=1, Bodies=1 };
 var result = ReadComponentOwner(child,0);
 Check((bool)result["visible"] && (int)result["bodyCount"]==1);
 child.Parent = new FakeComponent { Parent=root, Hidden=true, Suppression=1 };
 Check(!(bool)ReadComponentOwner(child,0)["visible"]);
 child.Parent=root; child.Suppression=0;
 Check(!(bool)ReadComponentOwner(child,0)["visible"]);
 child.Suppression=5; Check(ReadComponentOwner(child,0)["visible"]==null);
 child.Suppression=1; child.Bodies=2; Check((int)ReadComponentOwner(child,0)["bodyCount"]==2);
 child.Bodies=0; Check((int)ReadComponentOwner(child,0)["bodyCount"]==0);
 child.Parent=child; Check(ReadComponentOwner(child,0)["visible"]==null);
 Console.WriteLine("Native lightweight/ancestor/suppression/body-count ownership checks passed.");
}}
class FakeComponent {
 public bool Root, Hidden; public int Suppression=2, Bodies=1; public FakeComponent Parent;
 public bool IsRoot(){return Root;}
 public int GetSuppression(){return Suppression;}
 public bool IsHidden(bool considerSuppressed){if(considerSuppressed)throw new Exception("Lightweight shortcut forbidden");return Hidden;}
 public int Visible {get{return Hidden?0:1;}}
 public object GetParent(){return Parent;}
 public object GetBodies3(int kind,out object info){info=null;return Bodies==0?null:new object[Bodies];}
}`);
  for (const [file,args] of [["C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe",["/nologo","/target:exe","/out:"+output,input]],[output,[]]]) {
    const result = spawnSync(file,args,{encoding:"utf8",windowsHide:true,timeout:30000});
    assert.ifError(result.error); assert.equal(result.status,0,result.stdout+result.stderr);
    if(file===output) console.log(result.stdout.trim());
  }
}
testNativeOwners();
test().catch((error) => { console.error(error); process.exitCode = 1; });
