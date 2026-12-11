"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { parseGlbBridgeResult } = require("../cad-model-runtime/cad-model-export.cjs");

module.exports = function testCadModelBridge() {
  const source = fs.readFileSync(path.join(__dirname, "..", "cad-model-runtime", "export-active-glb.vbs"), "utf8");
  const helper = source.slice(source.indexOf("' BEGIN GUARDED SAVE METHODS"), source.indexOf("' END GUARDED SAVE METHODS"));
  assert.ok(helper.includes("Function ExportGlbWithRetries("));
  assert.doesNotMatch(helper, /CreateObject\(|GetObject\(|ActivateDoc|OpenDoc|Save3\(|ForceRebuild|SetUserPreference|DeleteFile|\.Kill/);
  assert.match(source, /saveFailure = ExportGlbWithRetries\(doc, sw, fso,/);
  const mockedEventBridge = helper
    .replace('WScript.ConnectObject model, "GlbSaveAs_"', "Err.Clear")
    .replace("WScript.DisconnectObject model", "Err.Clear");
  const identityOutput = source.split(/\r?\n/)
    .filter(line => /^WScript\.Echo "(?:SOURCE_UNCHANGED|ACTIVE_UNCHANGED)="/.test(line));
  assert.equal(identityOutput.length, 2);
  for (const line of identityOutput) assert.match(line, /ProtocolBoolean\(/);
  if (process.platform !== "win32") {
    console.log("CAD save bridge source guards passed; Windows VBScript cases skipped.");
    return;
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cad-save-methods-"));
  const cases = [
    { name: "default", win: 1, count: 1 },
    ...[2, 3, 4, 5].map(win => ({ name: `method-${win}`, win, count: win })),
    { name: "all-fail", win: 0, count: 5, failure: /after 5 methods/ },
    { name: "com-fail", win: 2, count: 2, exception: 13 },
    { name: "missing-method", win: 4, count: 4, exception: 438 },
    { name: "partial", win: 2, count: 2, partial: true },
    { name: "partial-collision", win: 2, count: 2, partial: true, collide: true },
    { name: "empty-success", win: 2, count: 2, emptyFirst: true },
    { name: "warning", win: 2, count: 2, warnings: 1 },
    { name: "integer-true", win: 2, count: 2, returnType: "integer" },
    { name: "integer-one", win: 2, count: 2, returnType: "one" },
    { name: "integer-false", win: 0, count: 5, returnType: "integer", failure: /after 5 methods/ },
    { name: "null-return", win: 0, count: 5, returnType: "null", failure: /after 5 methods/ },
    ...[1033, 1038, 1031, 1036].map(locale => ({ name: `locale-${locale}`, win: 2, count: 2, locale })),
    { name: "missing-file", win: 2, count: 2, missingFirst: true },
    { name: "stamp", win: 2, count: 1, mutate: "stamp", failure: /source or active model changed/ },
    { name: "active", win: 2, count: 1, mutate: "active", failure: /source or active model changed/ },
    { name: "config", win: 2, count: 1, mutate: "config", failure: /source or active model changed/ },
    { name: "selection", win: 2, count: 1, mutate: "selection", failure: /source or active model changed/ },
    { name: "source-file", win: 2, count: 1, mutate: "disk", failure: /source or active model changed/ },
    { name: "successful-stamp", win: 1, count: 1, successStamp: true },
    ...[2, 16, 128, 2048, 8192].map(status => ({ name: `terminal-${status}`, win: 2, count: 1, status, failure: /terminal/ })),
    ...[18, 70, -2147467260, -2147024891, -2147418111].map(exception =>
      ({ name: `exception-${exception}`, win: 2, count: 1, exception, failure: /terminal/ })),
    { name: "cancel-description", win: 2, count: 1, exception: 5, cancel: true, failure: /terminal/ },
    { name: "occupied", win: 1, count: 0, occupied: true, failure: /already exists/ },
    { name: "preserve-failure", win: 2, count: 1, partial: true, blockPreserve: true, failure: /Cannot preserve/ },
    { name: "xr-command", win: 6, count: 6, xrSignature: true, revision: "33.2.0", locale: 1038 },
    { name: "xr-command-partial", win: 6, count: 6, xrSignature: true, revision: "33.2.0", partialAtFive: true },
    { name: "xr-command-needs-rebuild", win: 0, count: 6, calls: 5, xrSignature: true, revision: "33.2.0",
      needsRebuild: true, failure: /requires a saved assembly/ },
    { name: "xr-command-changed-in-callback", win: 0, count: 6, xrSignature: true, revision: "33.2.0",
      callbackChange: true, failure: /source or active model changed/ },
    { name: "part-keeps-existing-routes", win: 0, count: 5, xrSignature: true, revision: "33.2.0",
      modelType: 1, failure: /after 5 methods/ },
    { name: "revision-keeps-existing-routes", win: 0, count: 5, xrSignature: true, revision: "33.5.0",
      failure: /after 5 methods/ },
    { name: "different-error-keeps-existing-routes", win: 0, count: 5, revision: "33.2.0",
      failure: /after 5 methods/ },
    { name: "xr-command-dirty", win: 0, count: 6, calls: 5, xrSignature: true, revision: "33.2.0",
      dirty: true, failure: /requires a saved assembly/ },
    { name: "xr-command-sketch", win: 0, count: 6, calls: 5, xrSignature: true, revision: "33.2.0",
      sketch: true, failure: /requires a saved assembly/ },
    { name: "xr-command-target-race", win: 0, count: 6, xrSignature: true, revision: "33.2.0",
      targetRace: true, failure: /source or GLB target changed/ },
    { name: "xr-command-no-event", win: 0, count: 6, xrSignature: true, revision: "33.2.0",
      noEvent: true, failure: /did not request the local GLB filename/ },
    { name: "xr-command-access-failure", win: 0, count: 6, xrSignature: true, revision: "33.2.0",
      commandException: 70, failure: /terminal/ },
    { name: "xr-command-missing-output", win: 0, count: 6, xrSignature: true, revision: "33.2.0",
      noOutput: true, failure: /after 6 methods/ },
  ];
  for (const fixture of cases) {
    const folder = path.join(root, fixture.name);
    fs.mkdirSync(folder);
    const script = path.join(folder, "check.vbs");
    const src = path.join(folder, "source.SLDASM");
    const dest = path.join(folder, "pending.glb");
    fs.writeFileSync(src, "synthetic source");
    if (fixture.occupied) fs.writeFileSync(dest, "keep existing");
    if (fixture.collide) fs.writeFileSync(path.join(folder, "pending.failed-1-1.glb"), "keep earlier partial");
    const bool = value => value ? "True" : "False";
    const literal = value => `"${String(value).replaceAll('"', '""')}"`;
    const testCode = `Option Explicit
Dim files, guardedFiles, app, model, sourcePath, destination, attempts, winner, mutation, stamp, config, selected, activeChanged, result
Dim sourceFile, sourceBytes, sourceModified, sw, fileNameOverride
Call SetLocale(${fixture.locale || 1033})
Set files = CreateObject("Scripting.FileSystemObject")
sourcePath = ${literal(src)}
destination = ${literal(dest)}
winner = ${fixture.win}: attempts = 0: mutation = ${literal(fixture.mutate || "")}
stamp = 42: config = "Default": selected = 0: activeChanged = False
fileNameOverride = ""
Set model = New FakeModel
Set app = New FakeApplication
Set sw = app
Set sourceFile = files.GetFile(sourcePath)
sourceBytes = sourceFile.Size
sourceModified = sourceFile.DateLastModified
Set guardedFiles = files
If ${bool(fixture.blockPreserve)} Then Set guardedFiles = New BlockedMoveFiles
Function HexUtf16(value)
  Dim i, result
  result = ""
  For i = 1 To Len(value)
    result = result & Right("0000" & Hex(AscW(Mid(value,i,1))),4)
  Next
  HexUtf16 = result
End Function
Class FakeApplication
  Public Property Get ActiveDoc
    Set ActiveDoc = model
  End Property
  Public Function RevisionNumber()
    RevisionNumber = ${literal(fixture.revision || "33.5.0")}
  End Function
  Public Function RunCommand(command, title)
    Dim eventResult, stream
    If command <> 620 Or title <> "" Or attempts <> 5 Then Err.Raise 512,,"Invalid Save As command"
    attempts = attempts + 1
    If ${fixture.commandException || 0} <> 0 Then Err.Raise ${fixture.commandException || 0},,"Synthetic Save As command exception"
    If ${bool(fixture.noEvent)} Then RunCommand = False: Exit Function
    If ${bool(fixture.targetRace)} Then
      Set stream = files.CreateTextFile(destination, False): stream.Write "keep concurrent target": stream.Close
    End If
    If ${bool(fixture.callbackChange)} Then stamp = stamp + 1
    eventResult = GlbSaveAs_FileSaveAsNotify2(sourcePath)
    If eventResult <> 1 Then Err.Raise 512,,"The Save As dialog was not bypassed"
    RunCommand = (fileNameOverride = destination)
    If fileNameOverride = "" Or ${bool(fixture.noOutput)} Then Exit Function
    Set stream = files.CreateTextFile(fileNameOverride, False)
    stream.Write "synthetic GLB"
    stream.Close
  End Function
End Class
Class BlockedMoveFiles
  Public Function FolderExists(value)
    FolderExists = files.FolderExists(value)
  End Function
  Public Function FileExists(value)
    FileExists = files.FileExists(value)
  End Function
  Public Function GetFile(value)
    Set GetFile = files.GetFile(value)
  End Function
  Public Function BuildPath(parent,child)
    BuildPath = files.BuildPath(parent,child)
  End Function
  Public Function GetParentFolderName(value)
    GetParentFolderName = files.GetParentFolderName(value)
  End Function
  Public Function GetBaseName(value)
    GetBaseName = files.GetBaseName(value)
  End Function
  Public Sub MoveFile(fromPath,toPath)
    Err.Raise 70,,"Synthetic locked partial file"
  End Sub
End Class
Class FakeModel
  Public Function GetType()
    GetType = ${fixture.modelType || 2}
  End Function
  Public Function GetSaveFlag()
    GetSaveFlag = ${bool(fixture.dirty)}
  End Function
  Public Function GetActiveSketch2()
    If ${bool(fixture.sketch)} Then Set GetActiveSketch2 = Me Else Set GetActiveSketch2 = Nothing
  End Function
  Public Sub SetSaveAsFileName(target)
    If target <> destination Or files.FileExists(target) Then Err.Raise 512,,"Invalid local file override"
    fileNameOverride = target
  End Sub
  Public Function GetPathName()
    If activeChanged Then GetPathName = "C:\\Other.SLDASM" Else GetPathName = sourcePath
  End Function
  Public Function GetUpdateStamp()
    GetUpdateStamp = stamp
  End Function
  Public Property Get ConfigurationManager
    Set ConfigurationManager = Me
  End Property
  Public Property Get ActiveConfiguration
    Set ActiveConfiguration = Me
  End Property
  Public Property Get SelectionManager
    Set SelectionManager = Me
  End Property
  Public Property Get Name
    Name = config
  End Property
  Public Function GetSelectedObjectCount2(mark)
    GetSelectedObjectCount2 = selected
  End Function
  Public Property Get Extension
    Set Extension = New FakeExtension
  End Property
  Public Function SaveAs3(target, version, options)
    Dim errors, warnings
    Call SaveAttempt(1,target,version,options,errors,warnings)
    SaveAs3 = errors
  End Function
  Public Function SaveAs4(target, version, options, ByRef errors, ByRef warnings)
    SaveAs4 = FixtureReturn(SaveAttempt(5,target,version,options,errors,warnings))
  End Function
End Class
Class FakeExtension
  Public Property Get NeedsRebuild2
    If ${bool(fixture.needsRebuild)} Then NeedsRebuild2 = 1 Else NeedsRebuild2 = 0
  End Property
  Public Function SaveAs3(target,version,options,data,advanced,ByRef errors,ByRef warnings)
    If Not data Is Nothing Or Not advanced Is Nothing Then Err.Raise 512,,"Unexpected advanced data"
    SaveAs3 = FixtureReturn(SaveAttempt(2,target,version,options,errors,warnings))
  End Function
  Public Function SaveAs2(target,version,options,data,prefix,suffix,ByRef errors,ByRef warnings)
    If Not data Is Nothing Or prefix <> "" Or suffix Then Err.Raise 512,,"Unexpected reference rename"
    SaveAs2 = FixtureReturn(SaveAttempt(3,target,version,options,errors,warnings))
  End Function
  Public Function SaveAs(target,version,options,data,ByRef errors,ByRef warnings)
    If Not data Is Nothing Then Err.Raise 512,,"Unexpected export data"
    SaveAs = FixtureReturn(SaveAttempt(4,target,version,options,errors,warnings))
  End Function
End Class
Function FixtureReturn(value)
  Select Case ${literal(fixture.returnType || "boolean")}
    Case "integer": FixtureReturn = CLng(value)
    Case "one": FixtureReturn = Abs(CLng(value))
    Case "null": FixtureReturn = Null
    Case Else: FixtureReturn = value
  End Select
End Function
Function SaveAttempt(index,target,version,options,ByRef errors,ByRef warnings)
  Dim stream, failedName
  attempts = attempts + 1
  WScript.Echo "TEST_CALL=" & CStr(index)
  If index > 1 Then
    If VarType(errors) <> vbLong Or VarType(warnings) <> vbLong Then Err.Raise 13,,"Strict LONG ByRef fixture"
  End If
  If attempts <> index Or version <> 0 Or options <> 1 Or target <> destination Or files.FileExists(target) Then
    Err.Raise 512,,"Invalid retry order, options or overwrite"
  End If
  If ${bool(fixture.xrSignature)} And index > 1 Then
    If index = 5 And ${bool(fixture.partialAtFive)} Then
      Set stream = files.CreateTextFile(target,False)
      stream.Write "partial from fifth API"
      stream.Close
    End If
    Err.Raise 13,,"Synthetic legacy marshalling error"
  End If
  errors = 256: warnings = 0: SaveAttempt = False
  If index = winner Then
    Set stream = files.CreateTextFile(target,False)
    stream.Write "synthetic GLB": stream.Close
    errors = 0: warnings = ${fixture.warnings || 0}: SaveAttempt = True
    If ${bool(fixture.successStamp)} Then stamp = stamp + 1
    Exit Function
  End If
  If index = 1 Then
    Select Case mutation
      Case "stamp": stamp = stamp + 1
      Case "active": activeChanged = True
      Case "config": config = "Other"
      Case "selection": selected = 1
      Case "disk"
        Set stream = files.OpenTextFile(sourcePath,8): stream.Write "changed": stream.Close
    End Select
    If ${bool(fixture.partial || fixture.emptyFirst)} Then
      Set stream = files.CreateTextFile(target,False)
      If Not ${bool(fixture.emptyFirst)} Then stream.Write "partial"
      stream.Close
    End If
    If ${bool(fixture.emptyFirst || fixture.missingFirst)} Then errors = 0: SaveAttempt = True
  End If
  If ${fixture.exception || 0} <> 0 Then Err.Raise ${fixture.exception || 0},,${literal(fixture.cancel ? "Operation cancelled" : "Synthetic API exception")}
  If ${fixture.status || 0} <> 0 Then errors = ${fixture.status || 0}
End Function
${mockedEventBridge}
result = ExportGlbWithRetries(model,app,guardedFiles,destination,sourcePath,"Default",files.GetFile(sourcePath).Size,files.GetFile(sourcePath).DateLastModified)
WScript.Echo "TEST_ATTEMPTS=" & CStr(attempts)
If Len(result) > 0 Then
  WScript.Echo "ERROR=" & result
  WScript.Quit 1
End If
WScript.Echo "SOURCE_PATH_HEX=" & HexUtf16(sourcePath)
WScript.Echo "SOURCE_TYPE=assembly"
WScript.Echo "SOURCE_CONFIG_HEX=" & HexUtf16(config)
WScript.Echo "SOURCE_STAMP=" & CStr(stamp)
${identityOutput.join("\n")}
WScript.Echo "RESULT_STATUS=OK"
WScript.Echo "TEST_FALSE_FLAG=" & ProtocolBoolean(False)
`;
    fs.writeFileSync(script, '\ufeff' + testCode, "utf16le");
    const result = spawnSync(path.join(process.env.WINDIR || "C:\\Windows", "System32", "cscript.exe"),
      ["//NoLogo", script], { encoding: "utf8", timeout: 15000, windowsHide: true });
    assert.equal(result.error, undefined, fixture.name);
    assert.equal(result.stderr, "", `${fixture.name}: ${result.stderr}`);
    assert.match(result.stdout, new RegExp(`TEST_ATTEMPTS=${fixture.calls ?? fixture.count}(?:\\r?\\n|$)`), `${fixture.name}: ${result.stdout}`);
    assert.equal(result.status, fixture.failure ? 1 : 0, `${fixture.name}: ${result.stdout}`);
    if (fixture.failure) assert.match(result.stdout, fixture.failure, fixture.name);
    else assert.match(result.stdout, /RESULT_STATUS=OK/);
    if (fixture.occupied) assert.equal(fs.readFileSync(dest, "utf8"), "keep existing");
    if (fixture.partial && !fixture.blockPreserve) {
      const preserved = path.join(folder, `pending.failed-1-${fixture.collide ? 2 : 1}.glb`);
      assert.equal(fs.readFileSync(preserved, "utf8"), "partial");
    }
    if (fixture.collide) assert.equal(fs.readFileSync(path.join(folder, "pending.failed-1-1.glb"), "utf8"), "keep earlier partial");
    if (fixture.blockPreserve) assert.equal(fs.readFileSync(dest, "utf8"), "partial");
    if (fixture.partialAtFive) assert.equal(fs.readFileSync(path.join(folder, "pending.failed-5-1.glb"), "utf8"), "partial from fifth API");
    if (fixture.callbackChange) assert.equal(fs.existsSync(dest), false);
    if (fixture.targetRace) assert.equal(fs.readFileSync(dest, "utf8"), "keep concurrent target");
    if (fixture.noEvent || fixture.noOutput || fixture.commandException) assert.equal(fs.existsSync(dest), false);
    const attempts = result.stdout.split(/\r?\n/).filter(line => /^SAVE_ATTEMPT_\d+=/.test(line));
    assert.equal(attempts.length, fixture.count);
    if (fixture.exception) assert.ok(attempts[0].includes(`COM=${fixture.exception === -2147024891 ? 70 : fixture.exception}`), `${fixture.name}: ${result.stdout}`);
    if (fixture.win === 2 && !fixture.failure) assert.match(attempts[1], /IModelDocExtension.SaveAs3; status=0;/);
    if (fixture.failure && fixture.count) {
      assert.throws(() => parseGlbBridgeResult(result.stdout, "", 1), error => {
        assert.equal(error.saveAttempts.length, fixture.count);
        return true;
      });
    }
    if (!fixture.failure) {
      assert.match(result.stdout, /^TEST_FALSE_FLAG=False\r?$/m);
      const parsed = parseGlbBridgeResult(result.stdout, "", 0);
      assert.equal(parsed.sourcePath, src);
      assert.equal(parsed.saveAttempts.length, fixture.count);
      if (fixture.win === 6) assert.equal(parsed.saveMethod, "ISldWorks.RunCommand(SaveAs)");
    }
  }
  console.log(`CAD save-method retry bridge: ${cases.length} executed VBScript fake-COM cases passed; no SOLIDWORKS calls.`);
};
if (require.main === module) module.exports();
