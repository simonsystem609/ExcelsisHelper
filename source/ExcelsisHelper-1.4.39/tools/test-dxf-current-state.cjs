"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
for (const name of ["DXF_v16.swb", "DXF_v16_ROfriendy.swb"]) {
  const source = fs.readFileSync(path.join(root, "macros", name), "utf8").replace(/\r\n/g, "\n");
  const code = source.match(/^Function ExportSMFlatPattern\([\s\S]*?^End Function/m)?.[0];
  assert.ok(code, name);
  if (process.platform !== "win32") continue;
  const adapted = code.replace(/\s+_\n\s*/g, " ")
    .replace(/\bSet\s+(?=[A-Za-z])/g, "")
    .replace(/\bLong\b/g, "Integer").replace(/\bEmpty\b/g, "Nothing")
    .replace(/\bThen TraceRun (.+)$/gm, "Then TraceRun($1)")
    .replace(/^([ \t]*)(DeleteExistingFile|TraceRun|swPart\.ClearSelection2|swFeat\.Select) (.+)$/gm, "$1$2($3)")
    .replace(/^([ \t]*)swPart\.EditRebuild3$/gm, "$1swPart.EditRebuild3()");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dxf-flat-current-"));
  const input = path.join(folder, "check.vb"), output = path.join(folder, "check.exe");
  fs.writeFileSync(input, `Option Strict Off
Imports System
Imports Microsoft.VisualBasic
Module Checks
Public filePresent As Boolean
Const swExportToDWG_ExportSheetMetal As Integer=1, SHEET_METAL_EXPORT_OPTIONS As Integer=1
Const swExportFlatPatternOption_RemoveBends As Integer=1, swSaveAsCurrentVersion As Integer=0, swSaveAsOptions_Silent As Integer=1
Sub Check(value As Boolean, label As String)
  If Not value Then Throw New Exception(label)
End Sub
Sub TraceRun(value As String)
End Sub
Function DiagnosticLineValue(value As String) As String
  Return value
End Function
Sub DeleteExistingFile(value As String)
  filePresent=False
End Sub
Function PathFileExists(value As String) As Boolean
  Return filePresent
End Function
Function FindFlatPatternFeat(part As Object) As Object
  Return part.Flat
End Function
Function FeatureSuppressionState(feature As Object) As Integer
  Return If(feature.Suppressed,1,0)
End Function
Function SetFeatureSuppressionChecked(feature As Object, suppress As Boolean) As Boolean
  feature.Suppressed=suppress : feature.Changes+=1 : Return True
End Function
${adapted}
Sub Main()
  Dim direct As New TestPart With {.DirectSuccess=True}
  Check(ExportSMFlatPattern(direct,"temp.dxf") And direct.Calls=1 And direct.Rebuilds=0,"direct export uses current model")
  Dim flat As New TestPart With {.SelectedSuccess=True}
  Check(ExportSMFlatPattern(flat,"temp.dxf") And flat.Calls=2 And flat.Rebuilds=0 And flat.Flat.Changes=0,"already unflattened fallback makes no rebuild")
  Dim suppressed As New TestPart With {.SelectedSuccess=True}
  suppressed.Flat.Suppressed=True
  Check(ExportSMFlatPattern(suppressed,"temp.dxf") And suppressed.Flat.Suppressed And suppressed.Flat.Changes=2 And suppressed.Rebuilds=2,"temporary suppression changes still rebuild and restore")
  Dim missing As New TestPart With {.Flat=Nothing}
  Check(Not ExportSMFlatPattern(missing,"temp.dxf") And missing.Rebuilds=0,"missing flat pattern fails safely")
  Console.WriteLine("Sheet-metal current-state and suppression restore checks passed.")
End Sub
End Module
Public Class TestFeature
  Public Suppressed As Boolean, Changes As Integer
  Public Function [Select](value As Boolean) As Boolean
    Return True
  End Function
End Class
Public Class TestPart
  Public DirectSuccess As Boolean, SelectedSuccess As Boolean
  Public Calls As Integer, Rebuilds As Integer
  Public Flat As New TestFeature
  Public ReadOnly Property Extension As TestPart
    Get
      Return Me
    End Get
  End Property
  Public Function GetPathName() As String
    Return "fixture.sldprt"
  End Function
  Public Sub ClearSelection2(value As Boolean)
  End Sub
  Public Sub EditRebuild3()
    Rebuilds+=1
  End Sub
  Public Function ExportToDWG2(target As String, source As String, action As Integer, oneFile As Boolean, alignment As Object, x As Boolean, y As Boolean, options As Integer, views As Object) As Boolean
    Calls+=1
    Dim ok As Boolean=If(Calls=1,DirectSuccess,SelectedSuccess)
    Checks.filePresent=ok
    Return ok
  End Function
  Public Function ExportFlatPatternView(target As String, flags As Integer) As Boolean
    Return False
  End Function
  Public Function SaveAs(target As String, version As Integer, options As Integer, data As Object, ByRef errors As Integer, ByRef warnings As Integer) As Boolean
    Return False
  End Function
End Class
`, "utf8");
  const compiler = path.join(process.env.WINDIR, "Microsoft.NET", "Framework64", "v4.0.30319", "vbc.exe");
  const build = spawnSync(compiler, ["/nologo", "/target:exe", "/out:" + output, input], {encoding: "utf8", windowsHide: true, timeout: 15000});
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const run = spawnSync(output, [], {encoding: "utf8", windowsHide: true, timeout: 15000});
  assert.equal(run.status, 0, run.stdout + run.stderr);
  console.log(name + ": " + run.stdout.trim());
}
