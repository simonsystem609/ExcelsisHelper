"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "macros", "CreateCAMCopyV1.swb"), "utf8");
const procedure = name => {
  const match = source.match(new RegExp(`^(?:(?:Private|Public) )?(?:Sub|Function) ${name}\\([\\s\\S]*?^End (?:Sub|Function)`, "mi"));
  assert.ok(match, name); return match[0];
};
const main = procedure("main");
assert.ok(main.indexOf("source.Save3") < main.indexOf("CamCopyNew sourcePath"));
assert.ok(main.indexOf("Set copy = swApp.OpenDoc6(target") < main.indexOf("swApp.CloseDoc sourcePath"));
assert.match(main, /selection.GetSelectedObjectCount2\(-1\) <> 1/);
assert.match(main, /projectRoot = CamProjectRoot\(contextPath/);
assert.match(main, /If source.GetSaveFlag Then\s+notice =/);
assert.match(main, /CamHasModelWindow\(sourcePath\)/);
assert.match(procedure("CamTryPublish"), /MOVEFILE_WRITE_THROUGH/);
assert.match(procedure("CamCopyNew"), /CamCopyFileW\(StrPtr\(source\), StrPtr\(destination\), 1\)/);
assert.doesNotMatch(source, /ReplaceReferenced|SaveAs[23]?\(|REPLACE_EXISTING|CloseAllDocuments|BrowseForFolder/);
assert.doesNotMatch(main, /original.Save3|component.SetSuppression|CloseDoc contextPath/);
if (process.platform !== "win32") { console.log("CAM copy source guards passed; Windows execution skipped."); process.exit(0); }

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cam-copy-check-"));
const quote = value => '"' + value.replace(/"/g, '""') + '"';
let adapted = source.replace(procedure("ExcelsisOpenExportFolder"), 'Private Sub ExcelsisOpenExportFolder(ByVal folderPath As String)\nlastOpenedFolder = folderPath : openCount += 1\nEnd Sub')
  .replace(/^Option Explicit\s*/m, "")
  .replace(/#If VBA7 Then[\s\S]*?#End If/g, "")
  .replace(procedure("CamHelperRoot"), 'Private Function CamHelperRoot() As String\nReturn fixtureHelper\nEnd Function')
  .replace(procedure("CamMessage"), 'Private Sub CamMessage(ByVal message As String, ByVal failed As Boolean)\nlastMessage = message\nlastFailed = failed\nEnd Sub')
  .replace("Public Sub main()", "Public Sub RunMacro()")
  .replace(/Application\.SldWorks/g, "testApp")
  .replace(/\.GetType\b/g, ".GetDocumentType")
  .replace(/\s+_\r?\n\s*/g, " ")
  .replace(/\bSet\s+(?=[A-Za-z])/g, "")
  .replace(/\bLong\b/g, "Integer").replace(/\bVariant\b/g, "Object")
  .replace(/\b(Trim|Mid|Chr|Format)\$/g, "$1")
  .replace(/\bStrPtr\((\w+)\)/g, "$1")
  .replace(/(^[ \t]*|\bThen\s+)(ExcelsisOpenExportFolder|CamFail|CamTrace|CamFinish|CamCopyNew|CamMessage|swApp\.CloseDoc|swApp\.Frame\.SetStatusBarText|fso\.CreateFolder|fso\.DeleteFile|ancestors\.Add|stream\.LoadFromFile|stream\.WriteLine|stream\.Write|Err\.Raise) (.+)$/gm, "$1$2($3)");
const vb = `Option Strict Off
Imports System
Imports System.Runtime.InteropServices
Imports Microsoft.VisualBasic
Module CamChecks
Dim fixture As String = ${quote(folder)}, fixtureHelper As String
Dim testApp As FakeApp, lastMessage As String, lastFailed As Boolean, lastNativeError As Integer
Dim lastOpenedFolder As String, openCount As Integer
Dim publishFailure As Boolean, raceDestination As String = ""
<DllImport("kernel32.dll", EntryPoint:="CopyFileW", CharSet:=CharSet.Unicode, SetLastError:=True)>
Function NativeCopy(source As String, target As String, failIfExists As Integer) As Integer
End Function
<DllImport("kernel32.dll", EntryPoint:="MoveFileExW", CharSet:=CharSet.Unicode, SetLastError:=True)>
Function NativeMove(source As String, target As String, flags As Integer) As Integer
End Function
Function CamCopyFileW(source As String, target As String, failIfExists As Integer) As Integer
 Check(failIfExists = 1, "copy must not overwrite")
 Dim result = NativeCopy(source,target,failIfExists)
 lastNativeError = Marshal.GetLastWin32Error() : Return result
End Function
Function CamMoveFileExW(source As String, target As String, flags As Integer) As Integer
 Check(flags = 8, "publish must not replace")
 If publishFailure Then
  lastNativeError = 5 : Return 0
 End If
 If target = raceDestination Then
  IO.File.WriteAllText(target,"concurrent output") : raceDestination = ""
 End If
 Dim result = NativeMove(source,target,flags)
 lastNativeError = Marshal.GetLastWin32Error() : Return result
End Function
Function CamLastError() As Integer
 Return lastNativeError
End Function
Function CamProcessId() As Integer
 Return 999
End Function
${adapted}
Sub Check(value As Boolean, label As String)
 If Not value Then Throw New Exception(label & " | " & lastMessage)
End Sub
Function Setup(name As String, assembly As Boolean, Optional externalPart As Boolean = False) As String
 Dim project = IO.Path.Combine(fixture,name,"Projects","2026","PRJ-26-077_Example")
 IO.Directory.CreateDirectory(IO.Path.Combine(project,"Models"))
 fixtureHelper = IO.Path.Combine(fixture,name,"helper")
 IO.Directory.CreateDirectory(IO.Path.Combine(fixtureHelper,"Macros"))
 IO.File.WriteAllText(IO.Path.Combine(fixtureHelper,"Macros","macro-settings.json"),"{""projectCodePrefixesText"":""PRJ"",""projectRootNamesText"":""Projects""}")
 testApp = New FakeApp
 testApp.Source = New FakeDoc
 testApp.Source.Path = IO.Path.Combine(project,"Models","plate.SLDPRT")
 If externalPart Then
  IO.Directory.CreateDirectory(IO.Path.Combine(fixture,name,"External"))
  testApp.Source.Path = IO.Path.Combine(fixture,name,"External","plate.SLDPRT")
 End If
 IO.File.WriteAllBytes(testApp.Source.Path,New Byte(1023){})
 If assembly Then
  testApp.ActiveDoc = New FakeDoc
  testApp.ActiveDoc.DocType = 2
  testApp.ActiveDoc.Path = IO.Path.Combine(project,"Models","fixture.SLDASM")
  testApp.ActiveDoc.Dirty = True
  testApp.ActiveDoc.SelectionManager.Component.Model = testApp.Source
  testApp.ActiveDoc.SelectionManager.Component.Path = testApp.Source.Path
 Else
  testApp.ActiveDoc = testApp.Source
 End If
 testApp.Frame.ModelWindows = New Object(){New FakeWindow With {.ModelDoc=testApp.ActiveDoc}}
 lastMessage = "" : lastFailed = False : publishFailure = False : raceDestination = "" : lastOpenedFolder = "" : openCount = 0
 Return project
End Function
Sub Main()
 Check(CamProjectRoot("M:\\Projects\\2026\\PRJ-26-077_Tool\\V6\\part.SLDPRT","PRJ","Projects") = "M:\\Projects\\2026\\PRJ-26-077_Tool","nested coded project")
 Check(CamProjectRoot("\\\\server\\share\\ToolingProjects\\2026\\JOB-26-03_Tool\\CAM\\part.SLDPRT","JOB","ToolingProjects") = "\\\\server\\share\\ToolingProjects\\2026\\JOB-26-03_Tool","UNC root")
 Check(CamProjectRoot("M:\\Projects\\2027\\Plain project\\Models\\part.SLDPRT","PRJ","Projects") = "M:\\Projects\\2027\\Plain project","skip year fallback")
 Check(CamProjectRoot("M:\\Projects\\2027\\part.SLDPRT","PRJ","Projects") = "","year is not project")
 Check(CamProjectRoot("M:\\Elsewhere\\part.SLDPRT","PRJ","Projects") = "","unknown root refused")
 Check(CamProjectRoot("M:\\Projects\\PRJ-26-03_Top\\PRJ-26-04_Nested\\part.SLDPRT","PRJ","Projects") = "M:\\Projects\\PRJ-26-03_Top","outer project not nested lookalike")
 Check(CamProjectRoot("M:\\Root\\ABC-26-002_Name\\part.SLDPRT","","") = "M:\\Root\\ABC-26-002_Name","standalone generic code")
 Check(CamProjectRoot("M:\\Root\\A+B-26-002_Name\\part.SLDPRT","A+B","") = "M:\\Root\\A+B-26-002_Name","escaped configured prefix")
 Check(CamBaseName("plate_CAM1") = "plate" And CamBaseName("plate_cam29") = "plate","existing suffix removed")
 Check(CamBaseName("plate_CAM1_other") = "plate_CAM1_other","only terminal suffix removed")
 Check(CamJsonString("{""key"":""caf\\u00e9\\u0151""}","key","") = "caf" & ChrW(&HE9) & ChrW(&H151),"Unicode JSON")
 Check(CamJsonString("{""key"":false}","key","fallback") = "fallback","wrong-type setting fallback")
 Dim project = Setup("part",False), cam = IO.Path.Combine(project,"CAM")
 testApp.Source.Dirty = True
 RunMacro()
 Dim target = IO.Path.Combine(cam,"plate_CAM1.SLDPRT")
 Check(Not lastFailed And IO.File.Exists(target),"active part produces CAM1")
 Check(openCount = 1 And lastOpenedFolder = cam,"successful copy opens its destination once")
 Check(testApp.Source.SaveCount = 1 And testApp.Closed.Count = 1,"original saved then closed")
 Check(IO.File.ReadAllBytes(target)(0) = 42 And IO.File.ReadAllBytes(testApp.Source.Path)(0) = 42,"current saved native bytes copied")
 Check(testApp.ActiveDoc.Path = target,"copy active")
 Check(Not IO.File.Exists(IO.Path.Combine(fixtureHelper,"macro-running.json")),"owned marker released")
 testApp.ActiveDoc = testApp.CopyDoc : testApp.Source = testApp.CopyDoc
 RunMacro()
 Check(IO.File.Exists(IO.Path.Combine(cam,"plate_CAM2.SLDPRT")),"rerun CAM1 creates CAM2 without nested suffix")
 project = Setup("assembly",True,True) : cam = IO.Path.Combine(project,"CAM")
 Dim parent = testApp.ActiveDoc
 RunMacro()
 Check(Not lastFailed And IO.File.Exists(IO.Path.Combine(cam,"plate_CAM1.SLDPRT")),"assembly project owns external selected-part copy")
 Check(parent.SaveCount = 0 And parent.Dirty And testApp.Closed.Count = 0,"assembly and invisible referenced part stay open/unchanged")
 Check(testApp.ActiveDoc.ConfigurationManager.ActiveConfiguration.Name = "Machining","selected configuration opened")
 project = Setup("lightweight",True)
 testApp.ActiveDoc.SelectionManager.Component.Model = Nothing
 RunMacro()
 Check(Not lastFailed And testApp.SourceOpens = 1 And testApp.Closed.Count = 1,"loaded selected part window closed after copy")
 project = Setup("visible",True)
 testApp.Frame.ModelWindows = New Object(){New FakeWindow With {.ModelDoc=testApp.ActiveDoc},New FakeWindow With {.ModelDoc=testApp.Source}}
 RunMacro()
 Check(Not lastFailed And testApp.Closed.Count = 1,"only actual source part window closed")
 project = Setup("multiple",True)
 testApp.ActiveDoc.SelectionManager.Count = 2
 RunMacro()
 Check(lastFailed And Not IO.Directory.Exists(IO.Path.Combine(project,"CAM")) And testApp.Closed.Count = 0,"multiple selection refused before writes")
 project = Setup("virtual",True)
 testApp.ActiveDoc.SelectionManager.Component.IsVirtual = True
 RunMacro()
 Check(lastFailed And Not IO.Directory.Exists(IO.Path.Combine(project,"CAM")),"virtual part refused")
 project = Setup("save-failure",False)
 testApp.Source.Dirty = True : testApp.Source.SaveSucceeds = False
 RunMacro()
 Check(lastFailed And testApp.Closed.Count = 0 And Not IO.Directory.Exists(IO.Path.Combine(project,"CAM")),"save failure leaves original open")
 project = Setup("open-failure",False)
 testApp.FailCopyOpen = True
 RunMacro()
 Check(lastFailed And testApp.Closed.Count = 0 And IO.File.Exists(IO.Path.Combine(project,"CAM","plate_CAM1.SLDPRT")),"open failure retains saved copy and original window")
 Check(openCount = 1 And lastOpenedFolder = IO.Path.Combine(project,"CAM"),"saved copy remains discoverable after open failure")
 project = Setup("dirty-after",False)
 testApp.MarkDirtyOnCopyOpen = True
 RunMacro()
 Check(Not lastFailed And testApp.Closed.Count = 0 And testApp.Source.Dirty,"new unsaved changes are never discarded")
 project = Setup("race",False) : cam = IO.Path.Combine(project,"CAM")
 raceDestination = IO.Path.Combine(cam,"plate_CAM1.SLDPRT")
 RunMacro()
 Check(Not lastFailed And IO.File.ReadAllText(IO.Path.Combine(cam,"plate_CAM1.SLDPRT")) = "concurrent output" And IO.File.Exists(IO.Path.Combine(cam,"plate_CAM2.SLDPRT")),"late collision increments without overwrite")
 project = Setup("publish-failure",False)
 publishFailure = True
 RunMacro()
 Check(lastFailed And testApp.Closed.Count = 0 And testApp.CopyDoc Is Nothing,"failed publish opens/closes nothing")
 Check(openCount = 0,"failed publication does not open an output folder")
 Check(IO.Directory.GetFiles(IO.Path.Combine(project,"CAM"),".~cam-copy-*").Length = 1,"failed stage retained for recovery")
 project = Setup("read-only",False)
 IO.File.SetAttributes(testApp.Source.Path,IO.FileAttributes.ReadOnly)
 RunMacro()
 Check(Not lastFailed And (IO.File.GetAttributes(testApp.ActiveDoc.Path) And IO.FileAttributes.ReadOnly) = 0,"new copy writable")
 Check((IO.File.GetAttributes(testApp.Source.Path) And IO.FileAttributes.ReadOnly) <> 0,"original attributes untouched")
 Console.WriteLine("CAM copy passed: project/UNC/year/settings/names, part and assembly routes, configurations, native no-overwrite races, saved-source copying, window identity, virtual/multiselect/save/open/publish failures and read-only copies. Synthetic files and fake SOLIDWORKS only.")
End Sub
End Module
Public Class FakeConfig
 Public Name As String = "Default"
End Class
Public Class FakeConfigs
 Public ActiveConfiguration As New FakeConfig
End Class
Public Class FakeDoc
 Public Path As String, DocType As Integer = 1, Dirty As Boolean, SaveSucceeds As Boolean = True, SaveCount As Integer
 Public ConfigurationManager As New FakeConfigs, SelectionManager As New FakeSelection
 Public Function GetPathName() As String
  Return Path
 End Function
 Public Function GetDocumentType() As Integer
  Return DocType
 End Function
 Public Function GetSaveFlag() As Boolean
  Return Dirty
 End Function
 Public Function Save3(flags As Integer,ByRef errors As Integer,ByRef warnings As Integer) As Boolean
  SaveCount += 1 : warnings = 0
  If Not SaveSucceeds Then
   errors = 5 : Return False
  End If
  Dim bytes As Byte() = IO.File.ReadAllBytes(Path) : bytes(0) = 42 : IO.File.WriteAllBytes(Path,bytes)
  Dirty = False : errors = 0 : Return True
 End Function
 Public Function ShowConfiguration2(name As String) As Boolean
  ConfigurationManager.ActiveConfiguration.Name = name : Return True
 End Function
End Class
Public Class FakeComponent
 Public Model As FakeDoc, Path As String, IsVirtual As Boolean, ReferencedConfiguration As String = "Machining"
 Public Function GetPathName() As String
  Return Path
 End Function
 Public Function GetModelDoc2() As FakeDoc
  Return Model
 End Function
End Class
Public Class FakeSelection
 Public Count As Integer = 1, Component As New FakeComponent
 Public Function GetSelectedObjectCount2(mark As Integer) As Integer
  Return Count
 End Function
 Public Function GetSelectedObjectsComponent4(index As Integer,mark As Integer) As FakeComponent
  Return Component
 End Function
End Class
Public Class FakeWindow
 Public ModelDoc As Object
End Class
Public Class FakeFrame
 Public ModelWindows As Object(), Status As String
 Public Sub SetStatusBarText(text As String)
  Status = text
 End Sub
End Class
Public Class FakeApp
 Public ActiveDoc As FakeDoc, Source As FakeDoc, CopyDoc As FakeDoc, Frame As New FakeFrame
 Public SourceOpens As Integer, FailCopyOpen As Boolean, MarkDirtyOnCopyOpen As Boolean
 Public Closed As New Collections.Generic.List(Of String)
 Public Function OpenDoc6(file As String,kind As Integer,flags As Integer,configuration As String,ByRef errors As Integer,ByRef warnings As Integer) As FakeDoc
  errors = 0 : warnings = 0
  If file = Source.Path Then
   SourceOpens += 1 : ActiveDoc = Source : Return Source
  End If
  If FailCopyOpen Then
   errors = 2 : Return Nothing
  End If
  CopyDoc = New FakeDoc With {.Path=file}
  CopyDoc.ConfigurationManager.ActiveConfiguration.Name = configuration
  ActiveDoc = CopyDoc
  If MarkDirtyOnCopyOpen Then Source.Dirty = True
  Return CopyDoc
 End Function
 Public Function ActivateDoc3(file As String,usePreferences As Boolean,rebuild As Integer,ByRef errors As Integer) As FakeDoc
  If CopyDoc IsNot Nothing AndAlso CopyDoc.Path = file Then
   ActiveDoc = CopyDoc : Return CopyDoc
  End If
  Return Nothing
 End Function
 Public Sub CloseDoc(file As String)
  If file <> Source.Path Then Throw New Exception("Unexpected document close: " & file)
  Closed.Add(file)
 End Sub
End Class
`;
const input = path.join(folder, "cam-copy.vb"), output = path.join(folder, "cam-copy.exe");
fs.writeFileSync(input, vb);
function run(file, args) {
  const result = spawnSync(file, args, { windowsHide: true, encoding: "utf8", timeout: 60000, maxBuffer: 1024 * 1024 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + "\n" + result.stderr);
  return result.stdout.trim();
}
run(path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "vbc.exe"), ["/nologo", "/target:exe", "/out:" + output, input]);
console.log(run(output, []));
console.log("Fixtures retained at " + folder);
