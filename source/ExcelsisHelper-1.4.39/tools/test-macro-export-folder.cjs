"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
let sharedHelper;
let dxfHelper;
let dxfStrip;
const proc = (source, name) => {
  const result = source.match(new RegExp(`^(?:(?:Private|Public) )?Sub ${name}\\([\\s\\S]*?^End Sub`, "m"));
  assert.ok(result, name);
  return result[0];
};
for (const name of ["DXF_v16", "DXF_v16_ROfriendy", "BOM_v19", "BOM_v19_ROfriendy", "BackupAssembly_v1", "CNCDXF_v1", "PDF_v1", "CreateCAMCopyV1"]) {
  const source = fs.readFileSync(path.join(root, "macros", `${name}.swb`), "utf8").replace(/\r\n/g, "\n");
  const helper = proc(source, "ExcelsisOpenExportFolder");
  assert.doesNotMatch(helper, /\b(?:Kill|DeleteFile|CreateFolder)\b|cmd\.exe|explorer\.exe/i);
  if (name.startsWith("DXF")) {
    const main = proc(source, "ExcelsisMacroMain");
    if (dxfHelper) assert.equal(helper, dxfHelper);
    dxfHelper = helper;
    dxfStrip = source.match(/^Private Function StripTrailingPathSeparator\([\s\S]*?^End Function/m)?.[0];
    assert.ok(dxfStrip);
    assert.match(source, /Declare PtrSafe Function DxfShellExecute Lib "shell32.dll" Alias "ShellExecuteW" .* As LongPtr$/m);
    assert.match(source, /Declare Function DxfShellExecute Lib "shell32.dll" Alias "ShellExecuteW" .* As Long$/m);
    assert.match(helper, /If shellResult > 32 Then Exit Sub/);
    assert.match(helper, /DxfShellExecute\(0, StrPtr\(operation\), StrPtr\(folderPath\), 0, 0, 1\)/);
    assert.doesNotMatch(helper, /CreateObject|Shell\.Application|\.FolderExists/);
    assert.match(main, /If dictDone.Count > 0 Then ExcelsisOpenExportFolder dxfFolder/);
    assert.ok(main.lastIndexOf("ActivateModelDocument swModel") < main.indexOf("ExcelsisOpenExportFolder "));
    assert.ok(main.indexOf("MsgBox completionText") < main.indexOf("ExcelsisOpenExportFolder "));
  } else {
    if (sharedHelper) assert.equal(helper, sharedHelper, `${name}: all output macros use the same checked opener`);
    sharedHelper = helper;
    assert.match(source, /Declare PtrSafe Function ExcelsisShellExecute Lib "shell32.dll" Alias "ShellExecuteW" .* As LongPtr$/m);
    assert.match(source, /Declare Function ExcelsisShellExecute Lib "shell32.dll" Alias "ShellExecuteW" .* As Long$/m);
    assert.match(helper, /ExcelsisShellExecute\(0, StrPtr\(operation\), StrPtr\(folderPath\), 0, 0, 1\)/);
    assert.match(helper, /If shellResult > 32 Then Exit Sub/);
    assert.doesNotMatch(helper, /CreateObject|Shell\.Application|\.FolderExists/);
    if (name.startsWith("BOM")) {
      const main = proc(source, "ExcelsisMacroMain");
      const weldment = proc(source, "ExportWeldmentPart");
      assert.match(main, /ElseIf exportOk Then\s+MsgBox completionMessage, vbInformation, "BOM \/ Cutlist"\s+ExcelsisOpenExportFolder folder\s+Else/);
      assert.match(main, /folder = Left\$\(assemblyPath, InStrRev\(assemblyPath, "\\"\)\)/);
      assert.match(weldment, /If Len\(savedPath\) = 0 Then Exit Sub[\s\S]*ExcelsisOpenExportFolder folder/);
    } else if (name === "BackupAssembly_v1") {
      const main = proc(source, "BackupAssemblyMain");
      assert.ok(main.indexOf("Not HasZipSignature(zipPath)") < main.indexOf("ExcelsisOpenExportFolder backupFolder"));
    } else if (name === "CNCDXF_v1") {
      const main = proc(source, "ExcelsisMacroMain");
      assert.match(main, /If okCount > 0 Or reusedCount > 0 Then ExcelsisOpenExportFolder outFolder/);
      assert.ok(main.lastIndexOf("ActivateModelDocument originalDoc") < main.indexOf("ExcelsisOpenExportFolder outFolder"));
    } else if (name === "PDF_v1") {
      const main = proc(source, "ExcelsisMacroMain");
      assert.equal((main.match(/If exportedCount > 0 Then ExcelsisOpenExportFolder outputFolder/g) || []).length, 2);
      assert.ok(main.indexOf("RestoreOriginalSelections originalDoc") < main.indexOf("ExcelsisOpenExportFolder outputFolder"));
    } else {
      const main = proc(source, "main");
      assert.match(main, /CamFinish "CAM copy opened: " & target, notice\s+gRunning = False\s+ExcelsisOpenExportFolder camFolder/);
      assert.match(main, /If Len\(target\) > 0 Then ExcelsisOpenExportFolder camFolder/);
    }
  }
}

if (process.platform === "win32") {
  const compiler = path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "vbc.exe");
  assert.ok(fs.existsSync(compiler), "Windows VB compiler required for macro behavior tests.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "excelsis-export-folder-tests-"));
  const input = path.join(dir, "folder.vb");
  const output = path.join(dir, "folder.exe");
  // Execute the production helper with an inert stand-in for the Windows API.
  const adapted = sharedHelper
    .replace(/#If VBA7 Then\n([\s\S]*?)#Else\n[\s\S]*?#End If/g, "$1")
    .replace(/\s+_\n\s*/g, " ")
    .replace(/\bLong\b/g, "Integer").replace(/\bLongPtr\b/g, "Long")
    .replace(/\b(Trim|Left|Right)\$/g, "$1")
    .replace(/StrPtr\((\w+)\)/g, "$1")
    .replace(/^([ \t]*)Debug.Print (.+)$/gm, "$1TraceRun($2)")
    .replace(/^([ \t]*)MsgBox (.+)$/gm, "$1TestWarning($2)");
  fs.writeFileSync(input, `Option Strict Off
Imports System
Imports Microsoft.VisualBasic
Module FolderTests
Dim nativeResult As Long = 33, calls As Integer, warnings As Integer
Dim nativeThrows As Boolean, warningThrows As Boolean, lastPath As String = "", lastWarning As String = ""
Sub Check(value As Boolean, label As String)
  If Not value Then Throw New Exception(label)
End Sub
Function ExcelsisShellExecute(hwnd As Integer, operation As String, file As String, parameters As Integer, directory As Integer, show As Integer) As Long
  calls += 1 : lastPath = file
  Check(hwnd = 0 And operation = "open" And parameters = 0 And directory = 0 And show = 1, "Unicode folder open uses no command line")
  If nativeThrows Then Throw New Exception("Native open unavailable")
  Return nativeResult
End Function
Sub TraceRun(message As String)
End Sub
Sub TestWarning(message As String, style As Integer, title As String)
  warnings += 1 : lastWarning = message
  Check(style = vbExclamation And title = "Open output folder", "Folder warning is nonfatal")
  If warningThrows Then Throw New Exception("Warning unavailable")
End Sub
${adapted}
Sub Main()
  ExcelsisOpenExportFolder(" ")
  Check(calls = 0 And warnings = 0, "Empty path does nothing")
  Dim paths As String() = {"C:\\Parts\\dxf\\", "\\\\server\\share\\Assembly root & (1)\\", "C:\\Parts\\" & ChrW(233) & ChrW(337) & ChrW(369) & "\\", "C:\\", "\\\\server\\share\\" & New String("a"c, 280) & "\\"}
  For Each folder As String In paths
    Dim expected As String = folder
    Do While expected.Length > 3 And (expected.EndsWith("\\") Or expected.EndsWith("/"))
      expected = expected.Substring(0, expected.Length - 1)
    Loop
    Dim before As Integer = calls
    ExcelsisOpenExportFolder(folder)
    Check(calls = before + 1 And lastPath = expected And warnings = 0, "One exact Unicode path reaches Windows")
  Next
  For Each value As Long In New Long() {0, 2, 3, 5, 8, 26, 27, 28, 29, 30, 31, 32}
    nativeResult = value
    Dim before As Integer = warnings
    ExcelsisOpenExportFolder("\\\\server\\share\\dxf\\")
    Check(warnings = before + 1 And lastWarning.Contains("Windows shell error " & value.ToString()) And Err.Number = 0, "Failed launch shows the folder and keeps output successful")
  Next
  nativeResult = 4294967297L
  Dim previous As Integer = warnings
  ExcelsisOpenExportFolder("C:\\Parts\\")
  Check(warnings = previous, "Pointer-sized successful result is accepted")
  nativeThrows = True
  ExcelsisOpenExportFolder("C:\\Parts\\")
  Check(warnings = previous + 1 And lastWarning.Contains("Native open unavailable") And Err.Number = 0, "Native exception remains nonfatal")
  warningThrows = True
  ExcelsisOpenExportFolder("C:\\Parts\\")
  Check(Err.Number = 0, "Warning failure remains nonfatal")
  Console.WriteLine("Output folder helper tests passed; no real Explorer or SOLIDWORKS calls.")
End Sub
End Module
`, "utf8");
  const compile = spawnSync(compiler, ["/nologo", "/target:exe", `/out:${output}`, input], { encoding: "utf8", windowsHide: true });
  assert.equal(compile.status, 0, compile.stdout + compile.stderr);
  const run = spawnSync(output, [], { encoding: "utf8", windowsHide: true, timeout: 15000 });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  process.stdout.write(run.stdout);

  const dxfInput = path.join(dir, "dxf-folder.vb");
  const dxfOutput = path.join(dir, "dxf-folder.exe");
  const dxfAdapted = `${dxfHelper}\n${dxfStrip}`
    .replace(/#If VBA7 Then\n([\s\S]*?)#Else\n[\s\S]*?#End If/g, "$1")
    .replace(/\s+_\n\s*/g, " ")
    .replace(/\bLong\b/g, "Integer").replace(/\bLongPtr\b/g, "Long")
    .replace(/\b(Trim|Left|Right)\$/g, "$1")
    .replace(/StrPtr\((\w+)\)/g, "$1")
    .replace(/^([ \t]*)TraceRun (.+)$/gm, "$1TraceRun($2)")
    .replace(/^([ \t]*)MsgBox (.+)$/gm, "$1TestWarning($2)");
  fs.writeFileSync(dxfInput, `Option Strict Off
Imports System
Imports Microsoft.VisualBasic
Module DxfFolderTests
Dim g_tracePath As String = "test-trace.log"
Dim present As Boolean = True, lookupThrows As Boolean, nativeThrows As Boolean, warningThrows As Boolean
Dim nativeResult As Long = 33, calls As Integer, warnings As Integer, lookups As Integer
Dim lastPath As String = "", lastWarning As String = ""
Dim traces As New Collections.Generic.List(Of String)
Sub Check(value As Boolean, label As String)
  If Not value Then Throw New Exception(label & Environment.NewLine & String.Join(Environment.NewLine, traces))
End Sub
Function DxfFolderExists(folder As String) As Boolean
  lookups += 1
  If lookupThrows Then Throw New Exception("Share lookup failed")
  Return present
End Function
Function DxfShellExecute(hwnd As Integer, operation As String, file As String, parameters As Integer, directory As Integer, show As Integer) As Long
  calls += 1 : lastPath = file
  Check(hwnd = 0 And operation = "open" And parameters = 0 And directory = 0 And show = 1, "Native folder open uses no command line")
  If nativeThrows Then Throw New Exception("Native open unavailable")
  Return nativeResult
End Function
Function DiagnosticLineValue(value As String) As String
  Return value
End Function
Sub TraceRun(value As String)
  traces.Add(value)
End Sub
Sub TestWarning(value As String, style As Integer, title As String)
  warnings += 1 : lastWarning = value
  Check(title = "DXF Export" And style = vbExclamation, "Nonfatal DXF warning")
  If warningThrows Then Throw New Exception("Warning unavailable")
End Sub
${dxfAdapted}
Sub Main()
  ExcelsisOpenExportFolder(" ")
  Check(calls = 0 And warnings = 0 And lookups = 0, "Empty input has no effects")
  For Each folder As String In New String() {"C:\\Parts\\dxf\\", "C:\\Parts\\dxf_precut\\", "\\\\server\\share\\Assembly root & (1)\\", "C:\\Parts\\" & ChrW(233) & ChrW(337) & ChrW(369) & "\\", "C:\\", "\\\\server\\share\\" & New String("a"c, 280) & "\\"}
    Dim before = calls
    ExcelsisOpenExportFolder(folder)
    Check(calls = before + 1 And lastPath = StripTrailingPathSeparator(folder), "Exactly one Unicode folder open with the unchanged path")
    Check(warnings = 0 And Err.Number = 0, "Accepted launch is not an export failure")
  Next
  Dim lastCalls = calls
  present = False
  ExcelsisOpenExportFolder("C:\\missing\\")
  Check(calls = lastCalls And warnings = 1 And lastWarning.Contains("C:\\missing"), "Missing folder is visible, never silently skipped")
  present = True
  For Each result As Long In New Long() {0, 2, 3, 5, 8, 26, 27, 28, 29, 30, 31, 32}
    nativeResult = result
    Dim before = warnings
    lastCalls = calls
    ExcelsisOpenExportFolder("\\\\server\\share\\dxf\\")
    Check(calls = lastCalls + 1 And warnings = before + 1, "Failed launch is attempted once, not retried")
    Check(lastWarning.Contains("Windows shell error " & result.ToString()) And lastWarning.Contains(g_tracePath), "Warning contains shell result and trace")
    Check(Err.Number = 0, "Windows error does not invalidate completed exports")
  Next
  nativeResult = 4294967297L
  Dim count = warnings
  ExcelsisOpenExportFolder("C:\\Parts\\dxf\\")
  Check(warnings = count, "Pointer-sized successful result does not overflow")
  nativeThrows = True
  ExcelsisOpenExportFolder("C:\\Parts\\dxf\\")
  Check(warnings = count + 1 And lastWarning.Contains("Native open unavailable") And Err.Number = 0, "Native exception is logged and warned")
  nativeThrows = False : lookupThrows = True
  lastCalls = calls
  ExcelsisOpenExportFolder("C:\\Parts\\dxf\\")
  Check(calls = lastCalls And lastWarning.Contains("Share lookup failed") And Err.Number = 0, "Lookup failure is nonfatal")
  warningThrows = True
  ExcelsisOpenExportFolder("C:\\Parts\\dxf\\")
  Check(Err.Number = 0, "Even warning failure must not turn success into export failure")
  Check(traces.Exists(Function(value) value.StartsWith("open-folder-request path=")), "Requested path is traced")
  Check(traces.Exists(Function(value) value = "open-folder-shell-result=32"), "Native result is traced")
  Check(traces.Exists(Function(value) value.StartsWith("WARNING open-folder-failed")), "Failure remains in the saved trace")
  Console.WriteLine("DXF checked folder opener tests passed; no real Explorer or SOLIDWORKS calls.")
End Sub
End Module
`, "utf8");
  const dxfCompile = spawnSync(compiler, ["/nologo", "/target:exe", `/out:${dxfOutput}`, dxfInput], { encoding: "utf8", windowsHide: true });
  assert.equal(dxfCompile.status, 0, dxfCompile.stdout + dxfCompile.stderr);
  const dxfRun = spawnSync(dxfOutput, [], { encoding: "utf8", windowsHide: true, timeout: 15000 });
  assert.equal(dxfRun.status, 0, dxfRun.stdout + dxfRun.stderr);
  process.stdout.write(dxfRun.stdout);
} else {
  console.log("Macro folder static checks passed; Windows behavior tests skipped on this platform.");
}
