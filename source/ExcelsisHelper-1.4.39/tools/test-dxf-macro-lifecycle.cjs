"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
function procedure(source, name) {
  const found = source.match(new RegExp(`^(?:(?:Public|Private) )?(?:Function|Sub) ${name}\\([\\s\\S]*?^End (?:Function|Sub)`, "mi"));
  assert.ok(found, name);
  return found[0];
}
const names = [
  "AskDxfSelectionScope", "AskMaterial", "AskDxfRunOptions", "AskExportMode", "AskImportedFilter", "AskAssemblyExportMethod", "AskPrecutSettings", "DxfStopRequested",
  "ProcessSinglePart", "ProcessSelectedComponents", "SnapshotSelectedComponents", "ExpandSelectedComponentInstances", "SnapshotAssemblyPartInstances",
  "ProcessFullAssembly", "ProcessFullAssemblyInContext", "ProcessAssemblyCandidateSnapshot", "ExportAssemblyCandidate",
  "ExportSelectedSubassemblyParts", "ExportSelectedSubassembliesInContext", "ProcessSelectedSubassemblyContext",
  "CollectSelectedSubassemblyParts", "AddSelectedSubassemblyContext", "IsPartPath", "IsAssemblyPath",
  "DxfOccurrenceKey", "AddDxfOccurrence", "MergeDxfOccurrences", "BuildSelectedQtyDict",
  "BuildVisibleSubassemblyPartCandidates", "CollectEligibleSubassemblyChildren",
  "OpenPartForExport", "CloseCandidateDocument", "CloseExplicitlyOpenedPartDocs", "TrackCandidateDocument", "PreserveCandidateDocument",
  "CandidateIsPreserved", "GetModelWindowDocuments", "BuildVisibleDocumentWindowKeyDict", "CloseVisibleDocumentsOpenedByMacro",
  "FindCandidateAssemblyReference",
  "RememberOriginalConfiguration", "RestoreOriginalConfigurations", "ActivateConfigurationChecked", "DxfPrepareGeometry", "DxfCandidateFailureSummary", "ShouldRejectImportedCandidate",
  "AskDxfOutputOptions", "DxfOwnerIdentity", "DxfCandidateScopeKey", "NormalizeVisiblePartScopes",
  "DxfIdentityTag", "CleanFileName", "DxfSafeOutputStem", "DxfBoundedOutputStem", "ChooseDxfOutputStem", "DxfNameMapField",
  "DxfReadablePartName", "DxfShortWord", "DxfCompactWords", "DxfSemanticName", "DxfNameSourceKey", "DxfSemanticNameOwners",
  "DxfFitNameMetadata", "DxfNumberedOutputStem", "DxfNumberToken", "DxfNumberKey", "DxfAssignedMetadata",
  "CandidatePreflightAllows", "BodiesMayBeSheetLike", "GetPartBodies", "DxfVisibleBodies",
  "ReferencedComponentBodiesMayBeSheetLike", "GetComponentSuppressionStateSafe",
  "IsComponentLightweightSafe", "ResolveSelectedPartIfLightweight",
  "DxfAssemblyFolderStem", "RegisterDxfNameOwner", "BuildDxfNameInventory", "CandidateExportFolder", "KeepExistingDxf", "ClaimDxfOutput",
];
function adapt(source) {
  return source.replace(/\s+_\r?\n\s*/g, " ")
    .replace(/\bSet\s+(?=[A-Za-z])/g, "")
    .replace(/\bVariant\b/g, "Object").replace(/\bEmpty\b/g, "Nothing")
    .replace(/\bVbMsgBoxResult\b/g, "MsgBoxResult")
    .replace(/\b(LCase|Trim|Replace|Mid|Left|Right|Chr)\$/g, "$1")
    .replace(/\bArray\(((?:[^()\r\n]|\([^()\r\n]*\))*)\)/g, "New Object() {$1}")
    .replace(/\bDebug\.Print\b/g, "TraceRun")
    // Fake CAD objects expose the COM GetType value without .NET Object.GetType.
    .replace(/\.GetType\b/g, ".DocType")
    .replace(/^([ \t]*)(MsgBox|\w+\.ForceRebuild3) (.+)$/gm, "$1$2($3)")
    .replace(/^([ \t]*)RegisterDxfNameOwner (.+)$/gm, "$1RegisterDxfNameOwner($2)")
    .replace(/^([ \t]*)VerifyDxfClaimedIdentity (.+)$/gm, "$1VerifyDxfClaimedIdentity($2)")
    .replace(/^([ \t]*)(AddDxfOccurrence|MergeDxfOccurrences|CollectEligibleSubassemblyChildren) (.+)$/gm, "$1$2($3)")
    .replace(/\bThen (\w+\.(?:Add|Remove|CloseDoc)|Err\.Raise|TraceRun|PreserveCandidateDocument|ActivateConfigurationChecked|ActivateModelDocument) (.+)$/gm, "Then $1($2)")
    .replace(/^([ \t]*)(\w+\.(?:Add|Remove|CloseDoc|QuitDoc)|Err\.Raise|TraceRun|DxfTraceTiming|DxfGetWindowThreadProcessId|PreserveCandidateDocument|TrackCandidateDocument|BeginDxfCandidate|FinishDxfCandidate|RememberOriginalConfiguration|RebuildDocumentIfNeeded|ResolveSelectedPartIfLightweight|ActivateModelDocument|ProcessFullAssemblyInContext|ProcessAssemblyCandidateSnapshot|ExportSelectedSubassemblyParts|CollectSelectedSubassemblyParts|AddSelectedSubassemblyContext|ExportSelectedSubassembliesInContext|ProcessSelectedSubassemblyContext) (.+)$/gm, "$1$2($3)")
    .replace(/^(Function|Sub) ([\s\S]*?)(?=\)\s*(?:As \w+)?\s*\r?\n)/gm, (declaration) =>
      declaration.replace(/([,(]\s*)(?!ByVal\b|ByRef\b|Optional\b)(\w+(?:\(\))? As \w+)/g, "$1ByRef $2"));
}

for (const file of ["DXF_v16.swb", "DXF_v16_ROfriendy.swb"]) {
  const source = fs.readFileSync(path.join(root, "macros", file), "utf8");
  const main = procedure(source, "ExcelsisMacroMain");
  assert.equal((main.match(/AskDxfRunOptions\(/g) || []).length, 1);
  assert.equal((main.match(/AskDxfSelectionScope\(/g) || []).length, 1);
  assert.ok(main.indexOf("AskDxfSelectionScope(") < main.indexOf("AskMaterial("));
  assert.ok(main.indexOf("AskMaterial(") < main.indexOf("AskDxfRunOptions("));
  assert.doesNotMatch(source, /ExcelsisTaskDialog|AskFullAssemblyImportedFilter|ClosePartOpenedForCandidate/);
  assert.doesNotMatch(procedure(source, "RememberOriginalConfiguration"), /Array\(swModel/);
  assert.doesNotMatch(source, /g_initiallyVisibleDocuments\.(?:Add|Remove|RemoveAll)\b/);
  assert.match(procedure(source, "GetModelWindowDocuments"), /modelWindows = swFrame.ModelWindows/);
  assert.doesNotMatch(procedure(source, "GetModelWindowDocuments"), /GetFirstDocument|GetDocuments|GetComponents/);
  assert.match(procedure(source, "PreserveCandidateDocument"), /g_preservedDocuments\(key\) = reason/);
  assert.doesNotMatch(procedure(source, "CloseCandidateDocument"), /\.Visible\s*=\s*False/);
  assert.match(procedure(source, "CloseCandidateDocument"), /FindCandidateAssemblyReference\(partPath\)[\s\S]*swApp.CloseDoc closeName[\s\S]*model.SetSaveFlag/);
  for (const route of ["ProcessSelectedComponents", "ProcessAssemblyCandidateSnapshot", "ExportSelectedSubassemblyParts"]) {
    assert.match(procedure(source, route), /ExportAssemblyCandidate\(/);
    assert.match(procedure(source, route), /DxfStopRequested\(\)/);
  }
  assert.match(procedure(source, "ProcessSelectedSubassemblyContext"), /CloseCandidateDocument\(/);
  assert.doesNotMatch(source, /ExportAssemblyComponentViaTemporaryPart|CloseTemporaryExportDocument|swApp\.NewPart/);
  assert.match(procedure(source, "ExportAssemblyContextThinSolidDxf"), /DxfExportBodyProfiles/);
  assert.match(procedure(source, "main"), /If g_userCancelled Then\s+WriteDxfRunResult "CANCELLED"/);
  const runner = procedure(source, "ExportAssemblyCandidate");
  assert.ok(runner.indexOf("CandidatePreflightAllows(") < runner.indexOf("OpenPartForExport("));
  const resolutionIndex = runner.indexOf("ResolveSelectedPartIfLightweight swComp");
  const resolvedCheckIndex = runner.indexOf("CandidatePreflightAllows(", resolutionIndex);
  assert.ok(resolvedCheckIndex > resolutionIndex && resolvedCheckIndex < runner.indexOf("OpenPartForExport("));
  assert.doesNotMatch(runner, /ResolveAll|LightweightAll/);
  assert.match(source, /Const swNormalBody_e As Long = 1\b/);
  assert.match(source, /Const swComponentFullyResolved As Long = 2\b/);
  const referencePreflight = procedure(source, "ReferencedComponentBodiesMayBeSheetLike");
  assert.doesNotMatch(referencePreflight, /OpenDoc|Activate|ShowConfiguration|SetSuppression|ForceRebuild|DoEvents/i);
  assert.match(runner, /openedPath = CStr\(swPart.GetPathName\)/);
  for (const name of ["ExportOnePart", "ExportOnePartInAssemblyContext"]) {
    const exporter = procedure(source, name);
    assert.match(exporter, /KeepExistingDxf\(outPath\)/);
    const exportCalls = name === "ExportOnePart"
      ? ["ok = DxfExportBodyProfiles", "ok = ExportSMFlatPattern", "ok = ExportThinSolidRegularDxf", "ok = ExportPartPrecut"]
      : ["ok = ExportAssemblyContextThinSolidDxf"];
    for (const call of exportCalls) assert.ok(exporter.indexOf("KeepExistingDxf(outPath)") < exporter.indexOf(call));
  }
  if (process.platform !== "win32") continue;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "excelsis-dxf-lifecycle-"));
  const input = path.join(dir, "lifecycle.vb");
  fs.writeFileSync(path.join(dir, "existing.dxf"), "existing export must not change");
  fs.writeFileSync(path.join(dir, "empty.dxf"), "");
  const output = path.join(dir, "lifecycle.exe");
  const compiler = path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "vbc.exe");
  // Only language syntax is adapted. Documents, prompts and keys are in-memory
  // doubles: no SOLIDWORKS attachment, native hotkeys or production file writes.
  fs.writeFileSync(input, `Option Strict Off
Imports System
Imports Microsoft.VisualBasic
Module Lifecycle
Public swApp As TestApp
Dim g_generalImportedFilter As Boolean, g_userCancelled As Boolean
Dim g_allMatchingInstances As Boolean, g_material As String
Dim g_traceComponent As String, g_stopBatchReason As String, g_importHint As String
Dim g_importUnknown As Boolean, g_importComponent As Object
Dim g_initiallyVisibleDocuments As Object, g_candidateOwnership As Object, g_originalConfigurations As Object
Dim g_preservedDocuments As Object, g_remainingNewWindows As Long
Dim g_preflightToolbox As Object, g_preflightRejected As Object, g_folderNameOwners As Object, mockNameMaps As Object
Dim g_candidateResults As Object, g_candidateKey As String = "", g_existingCount As Long
Dim g_missingOnly As Boolean, g_assemblyFolders As Boolean, g_candidateExisting As Boolean, g_forceIdentityTags As Boolean
Dim g_runRootPath As String, g_runRootConfiguration As String
Dim g_precutOffset_mm As Double, g_precutKeepFeats As Boolean
Public exports As Collections.Generic.List(Of String)
Public traces As Collections.Generic.List(Of String)
Public stopAfter As Integer, pressed As Boolean, controlDown As Boolean, foregroundPid As Long = 99
Public windowsReadable As Boolean = True
Public lastFace As Object, contextCalls As Integer
Public modeAnswer As MsgBoxResult, importAnswer As MsgBoxResult, methodAnswer As MsgBoxResult
Public scopeAnswer As MsgBoxResult, materialAnswer As MsgBoxResult
Public promptTitles As Collections.Generic.List(Of String)
Public exportedFolders As Collections.Generic.List(Of String)
Public groupAnswer As MsgBoxResult
Public usePromptDefaults As Boolean
Const swDocPART As Long = 1, swDocASSEMBLY As Long = 2
Const MODE_REGULAR As Integer = 1, MODE_PRECUT As Integer = 2
Const ASSEMBLY_EXPORT_REGULAR As Integer = 1, ASSEMBLY_EXPORT_CONTEXT As Integer = 2
Const swOpenDocOptions_Silent As Long = 1, swOpenDocOptions_ReadOnly As Long = 2
Const swSolidBody As Integer = 0, THICKNESS_LIMIT As Double = 20.1, THIN_PLATE_MIN_RATIO As Double = 2
Const DXF_FILENAME_LIMIT As Integer = 20
Const swNormalBody_e As Long = 1, swComponentFullyResolved As Long = 2, swComponentResolved As Long = 3
Const swComponentLightweight As Long = 1, swComponentFullyLightweight As Long = 4
Function Dict() As Object
  Return CreateObject("Scripting.Dictionary")
End Function
Function ConfiguredDxfOutputPrefix() As String
  Return "LV"
End Function
Function ConfiguredDefaultMaterial() As String
  Return "S235"
End Function
Function DxfGlobalNameAvailable(file As String) As Boolean
  Return True
End Function
Function DxfSha256(value As String) As String
  Using hash = Security.Cryptography.SHA256.Create()
    Return BitConverter.ToString(hash.ComputeHash(Text.Encoding.UTF8.GetBytes(value))).Replace("-", "")
  End Using
End Function
Sub VerifyDxfClaimedIdentity(file As String)
  ' Synthetic lifecycle naming has no persistent files; native tests verify identities.
End Sub
Function ClaimShortDxfName(folder As String, request As Object, owner As String) As String
  If Not mockNameMaps.Exists(folder) Then
    Dim owners = Dict()
    owners.CompareMode = vbTextCompare
    mockNameMaps(folder) = New Object() {owners, Dict()}
  End If
  Dim stored As Object = mockNameMaps(folder)
  Return folder & ChooseDxfOutputStem(folder, request, owner, stored(0), stored(1)) & ".dxf"
End Function
Function DxfUsedNameNumbers(folder As String, owners As Object) As Object
  ' Lifecycle folders are synthetic; real enumeration is exercised by names tests.
  Dim used = Dict()
  For Each key In owners.Keys
    Dim token = DxfNumberKey(DxfNumberToken(CStr(key)))
    If token <> "" Then used(token) = True
  Next
  Return used
End Function
Sub Check(ok As Boolean, label As String)
  If Not ok Then Throw New Exception(label & Environment.NewLine & String.Join(Environment.NewLine, traces.ToArray()))
End Sub
Sub TraceRun(message As String)
  traces.Add(message)
End Sub
Function DiagnosticLineValue(value As String) As String
  Return value
End Function
Function TraceFileLabel(value As String) As String
  Return IO.Path.GetFileName(value)
End Function
Function IsEmpty(value As Object) As Boolean
  Return value Is Nothing
End Function
Function IsArray(value As Object) As Boolean
  Return TypeOf value Is Array
End Function
Function MsgBox(prompt As Object, Optional style As MsgBoxStyle = 0, Optional title As Object = Nothing) As MsgBoxResult
  promptTitles.Add(CStr(title))
  If usePromptDefaults Then
    Select Case (CInt(style) And &H300)
      Case CInt(vbDefaultButton1) : Return vbYes
      Case CInt(vbDefaultButton2) : Return vbNo
      Case Else : Throw New Exception("unexpected prompt default")
    End Select
  End If
  Select Case CStr(title)
    Case "DXF selection scope" : Return scopeAnswer
    Case "DXF material" : Return materialAnswer
    Case "Export type" : Return modeAnswer
    Case "Imported parts filter" : Return importAnswer
    Case "Assembly DXF method" : Return methodAnswer
    Case "Crude precut" : Return vbYes
    Case "Existing DXFs" : Return vbYes
    Case "DXF folder layout" : Return groupAnswer
  End Select
  Throw New Exception("unexpected prompt")
End Function
Function InputBox(prompt As String, title As String, value As String) As String
  promptTitles.Add(title & " input")
  Return "20"
End Function
Function DxfGetAsyncKeyState(key As Long) As Integer
  If key = &H11 Then Return If(controlDown, -32768, 0)
  Return If(pressed, -32768, 0)
End Function
Function DxfGetForegroundWindow() As Long
  Return 1
End Function
Function DxfGetWindowThreadProcessId(hwnd As Long, ByRef pid As Long) As Long
  pid = foregroundPid : Return 1
End Function
Function ExcelsisGetCurrentProcessId() As Long
  Return 99
End Function
Sub DoEvents()
End Sub
Sub BeginDxfCandidate(file As String, cfg As String, route As String)
  g_importHint = ""
End Sub
Sub FinishDxfCandidate(ok As Boolean)
End Sub
Sub RebuildDocumentIfNeeded(model As Object)
End Sub
Sub DxfTraceTiming(stage As String, started As Double)
End Sub
Function IsComponentHiddenSafe(comp As Object) As Boolean
  Return comp.Hidden
End Function
Function IsComponentActuallySuppressedSafe(comp As Object) As Boolean
  Return comp.Suppressed
End Function
Function ComponentHasExcludedAssemblyAncestor(comp As Object, a As Boolean, b As Boolean) As Boolean
  Return comp.ExcludedParent
End Function
Function ComponentBodiesMayBeSheetLike(comp As Object) As Boolean
  Return BodiesMayBeSheetLike(comp.Model.GetBodies2(0, False))
End Function
Function GetBodiesPlateDimensions(bodies As Object, ByRef t As Double, ByRef w As Double, ByRef length As Double) As Boolean
  Dim body As TestBody = bodies(LBound(bodies))
  t = body.Thickness : w = body.Width : length = body.Length
  Return body.Readable
End Function
Function BodiesContainOutOfSlabSolid(bodies As Object) As Boolean
  For Each body As TestBody In bodies
    If body.OutsideSlab And Not body.IsSheetMetal Then Return True
  Next
  Return False
End Function
Function EnsureSubFolder(folder As String, name As String) As String
  Return folder & name & "\\"
End Function
Function DxfFileBytes(file As String) As Double
  If Not IO.File.Exists(file) Then Return -1
  Return CDbl(New IO.FileInfo(file).Length)
End Function
Function IsPlanarFace(item As Object) As Boolean
  Return TypeOf item Is TestFace
End Function
Function IsImportedGeometryPart(model As Object) As Boolean
  Return model.Imported
End Function
Function IsImportedAssemblyComponent(comp As Object) As Boolean
  Return comp.Imported
End Function
Function GetActiveConfigName(model As Object) As String
  Return model.Config
End Function
Function GetDocumentActivationName(model As Object) As String
  Return model.GetTitle()
End Function
Function GetDocumentWindowKey(model As Object) As String
  Return "path|" & CStr(model.DocType) & "|" & LCase(model.FilePath)
End Function
Function VisibleDocumentSnapshotContains(entries As Object, model As Object) As Boolean
  If entries Is Nothing Or model Is Nothing Then Return False
  Return entries.Exists(GetDocumentWindowKey(model))
End Function
Function ModelDocumentsAreSame(left As Object, right As Object) As Boolean
  Return Object.ReferenceEquals(left, right)
End Function
Function ActivateModelDocument(model As Object) As Boolean
  If model Is Nothing Then Return False
  model.WindowOpen = True : swApp.ActiveDoc = model : swApp.Measure()
  Return True
End Function
Function ComponentImportHint(comp As Object) As String
  Return If(comp.Imported, "source.step", "")
End Function
Function ExportOnePart(model As Object, file As String, cfg As String, qty As Long, folder As String, mode As Integer, face As Object) As Boolean
  Check(model.Config = cfg, "wrong export configuration")
  If model.Toolbox Or ShouldRejectImportedCandidate(model, model.Washer) Then Return False
  ActivateModelDocument(model)
  lastFace = face
  If model.ExportError Then Throw New Exception("export failed")
  exports.Add(file & "@" & cfg & ":" & CStr(mode))
  exportedFolders.Add(folder & ":" & CStr(qty))
  model.Dirty = True
  If model.BreakRestore Then model.FailConfig = "ORIGINAL"
  If stopAfter > 0 And exports.Count >= stopAfter Then pressed = True
  Return True
End Function
Function ExportOnePartInAssemblyContext(model As Object, comp As Object, part As Object, file As String, cfg As String, qty As Long, folder As String, face As Object) As Boolean
  contextCalls += 1
  If Not ActivateConfigurationChecked(part, cfg) Then Return False
  Return ExportOnePart(part, file, cfg, qty, folder, MODE_REGULAR, face)
End Function
${names.map((n) => adapt(procedure(source, n))).join("\n")}
Function ResetFixture() As TestDoc
  swApp = New TestApp : exports = New Collections.Generic.List(Of String) : traces = New Collections.Generic.List(Of String)
  promptTitles = New Collections.Generic.List(Of String)
  g_initiallyVisibleDocuments = Dict() : g_candidateOwnership = Dict() : g_originalConfigurations = Dict()
  g_preservedDocuments = Dict() : g_remainingNewWindows = 0
  g_preflightToolbox = Dict() : g_preflightRejected = Dict() : g_folderNameOwners = Dict() : mockNameMaps = Dict() : g_candidateResults = Dict()
  g_candidateKey = "" : g_existingCount = 0 : g_missingOnly = True : g_assemblyFolders = False : g_candidateExisting = False : g_forceIdentityTags = False
  exportedFolders = New Collections.Generic.List(Of String) : groupAnswer = vbNo
  usePromptDefaults = False
  g_allMatchingInstances = False : scopeAnswer = vbNo : materialAnswer = vbYes
  g_stopBatchReason = "" : g_userCancelled = False : g_importHint = "" : g_importComponent = Nothing
  g_generalImportedFilter = False : stopAfter = 0 : pressed = False : controlDown = False : foregroundPid = 99 : windowsReadable = True
  contextCalls = 0 : lastFace = Nothing : modeAnswer = vbYes : importAnswer = vbNo : methodAnswer = vbNo
  Dim model As New TestDoc With {.FilePath = "C:\\fixture\\root.SLDASM", .DocType = 2, .Loaded = True, .WindowOpen = True}
  swApp.Docs.Add(LCase(model.FilePath), model) : swApp.ActiveDoc = model
  g_runRootPath = model.FilePath : g_runRootConfiguration = model.Config
  g_initiallyVisibleDocuments.Add(GetDocumentWindowKey(model), True)
  Return model
End Function
Function Part(name As String, Optional loaded As Boolean = False) As TestDoc
  Dim model As New TestDoc With {.FilePath = "C:\\fixture\\" & name & ".SLDPRT", .Loaded = loaded, .Referenced = loaded}
  swApp.Docs.Add(LCase(model.FilePath), model)
  If loaded Then
    Dim assembly As TestDoc = swApp.Docs(LCase(g_runRootPath))
    Dim references As New Collections.Generic.List(Of Object)(assembly.Components)
    references.Add(Component(model)) : assembly.Components = references.ToArray()
  End If
  Return model
End Function
Function Component(model As TestDoc, Optional cfg As String = "A") As TestComponent
  Return New TestComponent With {.FilePath = model.FilePath, .ReferencedConfiguration = cfg, .Model = model}
End Function
Sub Main()
  For Each docType As Long In New Long() {swDocPART, swDocASSEMBLY}
    For Each selectionCount As Long In New Long() {0, 1}
      ResetFixture()
      usePromptDefaults = True
      Dim defaultMode As Integer, defaultMethod As Integer
      Check(AskDxfSelectionScope(docType, selectionCount), "accept scope default")
      Check(Not g_allMatchingInstances, "Enter preserves selection-only default")
      Check(AskMaterial(), "accept default material")
      Check(AskDxfRunOptions(docType, selectionCount, defaultMode, defaultMethod), "accept default prompts")
      Check(defaultMode = MODE_REGULAR And defaultMethod = ASSEMBLY_EXPORT_REGULAR, "Enter defaults to regular referenced-part export")
      Check(g_assemblyFolders = (docType = swDocASSEMBLY), "Enter defaults to parent-assembly folders only in assemblies")
      Check(g_missingOnly And Not g_generalImportedFilter, "missing-only and import defaults unchanged")
      Dim expectedOrder As String = If(docType = swDocASSEMBLY And selectionCount > 0, "DXF selection scope|", "") & "DXF material|"
      If docType = swDocPART Or selectionCount > 0 Then expectedOrder &= "Export type|"
      expectedOrder &= "Imported parts filter|Existing DXFs"
      If docType = swDocASSEMBLY Then expectedOrder &= "|DXF folder layout|Assembly DXF method"
      Check(String.Join("|", promptTitles.ToArray()) = expectedOrder, "exact prompt order by document/selection route")
    Next
  Next
  ResetFixture() : scopeAnswer = vbCancel
  Check(Not AskDxfSelectionScope(swDocASSEMBLY, 1), "scope cancel aborts before all later prompts")
  Check(promptTitles.Count = 1 And Not g_allMatchingInstances And exports.Count = 0, "scope cancel has no document operation")
  ResetFixture() : scopeAnswer = vbYes
  Check(AskDxfSelectionScope(swDocASSEMBLY, 1) And g_allMatchingInstances, "all-instances choice retained")
  Check(AskMaterial(), "material follows scope")
  modeAnswer = vbNo
  Dim precutMode As Integer, precutMethod As Integer
  Check(AskDxfRunOptions(swDocASSEMBLY, 1, precutMode, precutMethod), "precut route accepts new scope")
  Check(String.Join("|", promptTitles.ToArray()) = "DXF selection scope|DXF material|Export type|Imported parts filter|Existing DXFs|DXF folder layout|Crude precut input|Crude precut", "exact precut prompt order")
  For Each kind In New String() {"single", "face", "selected", "selected-face", "subassembly", "full"}
    For Each method In New Integer() {1, 2, 3}
      If kind = "full" And method = 3 Then Continue For
      For Each strict As Boolean In New Boolean() {False, True}
        Dim model = ResetFixture(), target = Part("target", True)
        target.Imported = True : target.Washer = False
        Dim comp = Component(target), selected As New Collection, face As New TestFace With {.Owner = comp}
        Dim count As Long = If(kind = "full" Or kind = "single", 0, 1)
        Dim docType As Long = If(kind = "single" Or kind = "face", 1, 2)
        If docType = 1 Then
          target.WindowOpen = True : swApp.ActiveDoc = target
          g_initiallyVisibleDocuments.Add(GetDocumentWindowKey(target), True)
        End If
        model.Components = New Object() {comp}
        Dim selectedObject As Object = If(kind = "selected-face", DirectCast(face, Object), comp)
        Dim subDoc As TestDoc = Nothing
        If kind = "subassembly" Then
          subDoc = New TestDoc With {.FilePath = "C:\\fixture\\child.SLDASM", .DocType = 2, .Loaded = True, .Referenced = True, .Components = New Object() {comp}}
          swApp.Docs.Add(LCase(subDoc.FilePath), subDoc)
          selectedObject = Component(subDoc)
          model.Components = New Object() {selectedObject, comp}
        End If
        If docType = 2 And count > 0 Then selected = SnapshotSelectedComponents(model, New TestSelection With {.Items = New Object() {selectedObject}}, 1)
        modeAnswer = If(method = 3, vbNo, vbYes) : methodAnswer = If(method = 2, vbYes, vbNo) : importAnswer = If(strict, vbYes, vbNo)
        Dim mode As Integer, asmMethod As Integer
        Check(AskDxfRunOptions(docType, count, mode, asmMethod), "route options accepted")
        Check(promptTitles.FindAll(Function(t) t = "Imported parts filter").Count = 1, "every route must ask import scope exactly once")
        Check(g_generalImportedFilter = strict, "chosen import scope retained")
        Dim done As Object = Dict(), opened As Object = Dict()
        Select Case kind
          Case "single", "face"
            ProcessSinglePart(target, target.FilePath, "A", 1, "C:\\out\\", mode, done, If(kind = "face", face, Nothing))
          Case "full"
            ProcessFullAssembly(model, "C:\\out\\", asmMethod, done, opened)
          Case Else
            ProcessSelectedComponents(model, selected, "C:\\out\\", mode, asmMethod, done, opened)
        End Select
        Check(exports.Count = If(strict, 0, 1), "import scope enforced for " & kind & "/" & method)
        Check(g_stopBatchReason = "", "route cleanup unexpectedly stopped")
        Check(opened.Count = 0, "route leaves no owned document pending")
        If docType = 2 Then Check(Not target.WindowOpen, "batch part window closed, even when preloaded")
        If subDoc IsNot Nothing Then Check(Not subDoc.WindowOpen, "selected subassembly window closed")
        Check(model.WindowOpen, "original assembly preserved")
        If kind = "selected-face" And method = 2 And Not strict Then Check(lastFace Is face, "selected context face preserved")
        If docType = 2 Then Check(target.Config = "ORIGINAL", "candidate configuration restored")
      Next
    Next
  Next
  Dim root = ResetFixture(), p = Part("batch", True), a = Component(p), b = Component(p, "B")
  Dim doneBatch As Object = Dict(), openedBatch As Object = Dict()
  For i As Integer = 1 To 120
    Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "long batch candidate")
    Check(Not p.WindowOpen And openedBatch.Count = 0, "every candidate releases its window")
    Check(g_originalConfigurations.Count = 0, "closed candidate retains no document/configuration entries")
  Next
  Check(swApp.PeakWindows <= 2, "120 candidates cannot accumulate 120 windows")
  Check(swApp.CloseCalls.Count = 120 And p.Loaded, "preloaded referenced data retained while UI resources close")
  root = ResetFixture() : p = Part("new") : a = Component(p) : openedBatch = Dict()
  Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "new document export")
  Check(Not p.Loaded And Not p.WindowOpen, "new unreferenced document unloaded")
  Check(swApp.LastOpenOptions = ${file.includes("ROfriendy") ? 3 : 1}, "variant read-only option retained")
  For Each visible As Boolean In New Boolean() {False, True}
    For Each dirty As Boolean In New Boolean() {False, True}
      root = ResetFixture() : p = Part("protected", True) : a = Component(p) : openedBatch = Dict()
      p.Dirty = dirty : p.WindowOpen = visible
      g_initiallyVisibleDocuments = BuildVisibleDocumentWindowKeyDict()
      Dim initialCount = g_initiallyVisibleDocuments.Count
      Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "protected document export")
      Check(p.WindowOpen = visible And p.Loaded And p.Dirty = (dirty Or visible), "original visibility and pre-existing unsaved data retained")
      Check(g_initiallyVisibleDocuments.Count = initialCount, "starting real-window snapshot is immutable")
      Check(swApp.CloseCalls.Count = If(visible, 0, 1), "all macro-owned windows close, retaining referenced unsaved data")
      Check(Not p.HiddenWindowResource, "no hidden taskbar/UI resource remains")
      CloseVisibleDocumentsOpenedByMacro(g_initiallyVisibleDocuments, root)
      Check(g_remainingNewWindows = 0 And p.WindowOpen = visible, "final cleanup respects exact starting windows")
    Next
  Next
  For Each route In New String() {"full", "selected", "subassembly"}
    For Each method As Integer In New Integer() {1, 2}
      root = ResetFixture() : p = Part("hidden-unsaved", True) : a = Component(p) : p.Dirty = True
      root.Components = New Object() {a}
      doneBatch = Dict() : openedBatch = Dict()
      Dim selected As Collection = Nothing, subDoc As TestDoc = Nothing
      If route = "subassembly" Then
        subDoc = New TestDoc With {.FilePath = "C:\\fixture\\unit.SLDASM", .DocType = 2, .Loaded = True, .Referenced = True, .Dirty = True, .Components = New Object() {a}}
        swApp.Docs.Add(LCase(subDoc.FilePath), subDoc)
        root.Components = New Object() {Component(subDoc), a}
        selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = New Object() {Component(subDoc)}}, 1)
      ElseIf route = "selected" Then
        selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = New Object() {a}}, 1)
      End If
      g_initiallyVisibleDocuments = BuildVisibleDocumentWindowKeyDict()
      If route = "full" Then
        ProcessFullAssembly(root, "C:\\out\\", method, doneBatch, openedBatch)
      Else
        ProcessSelectedComponents(root, selected, "C:\\out\\", MODE_REGULAR, method, doneBatch, openedBatch)
      End If
      CloseVisibleDocumentsOpenedByMacro(g_initiallyVisibleDocuments, root)
      Check(doneBatch.Count = 1 And exports.Count = 1 And g_stopBatchReason = "", "dirty hidden component still exports in " & route & "/" & method)
      Check(Not p.WindowOpen And p.Loaded And p.Dirty And p.Config = "ORIGINAL", "dirty hidden part returns to original state in " & route)
      If subDoc IsNot Nothing Then Check(Not subDoc.WindowOpen And subDoc.Loaded And subDoc.Dirty, "dirty subassembly visibility restored")
      Check(g_initiallyVisibleDocuments.Count = 1 And g_remainingNewWindows = 0 And swApp.CloseCalls.Count >= 1, "real closure without polluted baseline in " & route)
      Check(Not p.HiddenWindowResource, "no taskbar proxy left in " & route)
    Next
  Next
  root = ResetFixture() : openedBatch = Dict()
  g_initiallyVisibleDocuments = BuildVisibleDocumentWindowKeyDict()
  For i As Integer = 1 To 12
    p = Part("unsaved-" & i, True) : p.Dirty = True : a = Component(p)
    Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "batch dirty candidate exports")
    Check(Not p.WindowOpen And p.Loaded And p.Dirty And openedBatch.Count = 0, "batch restores hidden unsaved state each time")
  Next
  CloseVisibleDocumentsOpenedByMacro(g_initiallyVisibleDocuments, root)
  Check(g_initiallyVisibleDocuments.Count = 1 And BuildVisibleDocumentWindowKeyDict().Count = 1 And g_remainingNewWindows = 0, "one-window baseline remains one window after dirty batch")
  Check(swApp.CloseCalls.Count = 12 And swApp.PeakWindows <= 2 And swApp.ProxyCount = 1, "close real UI without discarding dirty data or accumulating taskbar entries")
  ActivateModelDocument(p)
  CloseVisibleDocumentsOpenedByMacro(g_initiallyVisibleDocuments, root)
  Check(Not p.WindowOpen And p.Loaded And p.Dirty And swApp.CloseCalls.Count = 13 And swApp.ProxyCount = 1, "final sweep closes reappearing unsaved part UI but retains its data")
  Check(g_initiallyVisibleDocuments.Count = 1 And g_remainingNewWindows = 0, "final sweep retains the real original-window snapshot")
  root = ResetFixture() : p = Part("close-failure", True) : p.Dirty = True : p.IgnoreClose = True : a = Component(p) : openedBatch = Dict()
  Check(Not ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "failed visibility restore cannot claim success")
  CloseVisibleDocumentsOpenedByMacro(g_initiallyVisibleDocuments, root)
  Check(g_stopBatchReason <> "" And p.WindowOpen And p.Loaded And p.Dirty And swApp.CloseCalls.Count = 1, "failed close stops without repeated attempts or discarding data")
  Check(g_initiallyVisibleDocuments.Count = 1 And g_remainingNewWindows = 1, "preserved new window is reported, not relabeled original")
  root = ResetFixture() : p = Part("unreferenced-dirty", True) : p.Dirty = True : a = Component(p) : openedBatch = Dict()
  root.Components = New Object() {}
  Check(Not ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "dirty document without a live assembly reference is not closed")
  Check(p.Loaded And p.Dirty And swApp.CloseCalls.Count = 0 And g_stopBatchReason <> "", "missing reference fails closed")
  root = ResetFixture() : p = Part("unreadable-unsaved-state", True) : p.FailSaveFlag = True : a = Component(p) : openedBatch = Dict()
  Check(Not ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "unknown dirty state stops before activation")
  Check(g_stopBatchReason <> "" And Not p.WindowOpen And p.Loaded And swApp.CloseCalls.Count = 0 And g_initiallyVisibleDocuments.Count = 1, "unknown ownership leaves data alone")
  root = ResetFixture() : windowsReadable = False
  Check(BuildVisibleDocumentWindowKeyDict() Is Nothing, "failed real-window snapshot fails closed")
  CloseVisibleDocumentsOpenedByMacro(g_initiallyVisibleDocuments, root)
  Check(g_remainingNewWindows = -1 And swApp.CloseCalls.Count = 0, "unverified cleanup cannot claim zero leftovers")
  root = ResetFixture() : p = Part("rebuild-flagged", True) : p.RebuildStatus = 1 : p.WindowOpen = True
  g_initiallyVisibleDocuments = BuildVisibleDocumentWindowKeyDict() : a = Component(p) : openedBatch = Dict()
  Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "flagged candidate exports evaluated geometry")
  Check(p.Config = "ORIGINAL" And p.WindowOpen And g_stopBatchReason = "", "original configuration and visible window restored")
  Check(p.EditCalls = 0 And p.ForceCalls = 0 And exports.Count = 1, "flagged part does not force any rebuild")
  Check(traces.Exists(Function(t) t.Contains("geometry use-current-model rebuild-status=1")), "ignored rebuild flag is traced")
  For Each failure In New String() {"export", "configuration", "close", "restore"}
    root = ResetFixture() : p = Part("failure", True) : a = Component(p) : openedBatch = Dict()
    p.ExportError = failure = "export" : p.IgnoreClose = failure = "close" : p.BreakRestore = failure = "restore"
    If failure = "configuration" Then p.FailConfig = "A"
    Check(Not ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "failed candidate must not report success")
    If failure = "close" Or failure = "restore" Then
      Check(g_stopBatchReason <> "" And p.WindowOpen, "unsafe cleanup stops batch and leaves document available")
      If failure = "restore" Then
        Dim beforeClose = swApp.CloseCalls.Count
        CloseVisibleDocumentsOpenedByMacro(g_initiallyVisibleDocuments, root)
        Check(g_initiallyVisibleDocuments.Count = 1 And g_remainingNewWindows = 1 And swApp.CloseCalls.Count = beforeClose, "restore-failed window is explicitly preserved and counted")
      End If
      Dim priorCount = exports.Count
      Check(Not ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "unsafe cleanup blocks subsequent candidates")
      Check(exports.Count = priorCount, "no new exports after cleanup failure")
    Else
      Check(Not p.WindowOpen And openedBatch.Count = 0, "failure still closes owned part")
    End If
  Next
  ResetFixture()
  g_candidateResults("C:\\fixture\\filtered.sldprt@A") = "NOT-EXPORTED preflight reject=non-sheet-body before-open"
  g_candidateResults("C:\\fixture\\good.sldprt@A") = "EXPORTED"
  g_candidateResults("C:\\fixture\\bad.sldprt@B") = "NOT-EXPORTED queue reject=candidate-api-error number=5"
  g_candidateResults("C:\\fixture\\profile.sldprt@C") = "NOT-EXPORTED profile reject=unsupported-curve"
  Dim issueCount As Long, issueList As String = DxfCandidateFailureSummary(issueCount)
  Check(issueCount = 2 And issueList.Contains("bad.sldprt@B") And issueList.Contains("profile.sldprt@C"), "actual export failures are shown")
  Check(Not issueList.Contains("filtered") And Not issueList.Contains("good"), "normal filters and successful outputs are not errors")
  root = ResetFixture() : p = Part("stop", True) : a = Component(p) : b = Component(p, "B")
  root.Components = New Object() {a, b} : doneBatch = Dict() : openedBatch = Dict() : stopAfter = 1
  ProcessFullAssembly(root, "C:\\out\\", 1, doneBatch, openedBatch)
  Check(g_userCancelled And exports.Count = 1 And Not p.WindowOpen, "Alt+S stops after first export and closes it")
  pressed = False : Check(DxfStopRequested(), "stop remains latched after keys released")
  ResetFixture() : pressed = True : foregroundPid = 100
  Check(Not DxfStopRequested(), "shortcut in another application does not stop macro")
  foregroundPid = 99 : controlDown = True
  Check(Not DxfStopRequested(), "Ctrl+Alt+S is not Alt+S")
  controlDown = False : Check(DxfStopRequested(), "Alt+S in SOLIDWORKS is recognized")
  ResetFixture() : importAnswer = vbCancel
  Dim cancelledMode As Integer, cancelledMethod As Integer
  Check(Not AskDxfRunOptions(1, 0, cancelledMode, cancelledMethod), "filter cancel aborts before export")
  Check(promptTitles.Count = 2, "no later dialogs after import cancel")
  For Each reason In New String() {"toolbox", "solid-section", "bent-solid"}
    root = ResetFixture() : p = Part("preflight", True) : p.Config = "A" : a = Component(p) : b = Component(p)
    p.Toolbox = reason = "toolbox"
    If reason = "solid-section" Then p.Body.Thickness = 40 : p.Body.Width = 40 : p.Body.Length = 600
    p.Body.OutsideSlab = reason = "bent-solid"
    root.Components = New Object() {a, b} : doneBatch = Dict() : openedBatch = Dict()
    ProcessFullAssembly(root, "C:\\out\\", 1, doneBatch, openedBatch)
    Check(exports.Count = 0 And swApp.LastOpenOptions = 0 And swApp.PeakWindows <= 1 And Not p.WindowOpen, "known " & reason & " never opened/activated")
    Check(traces.Exists(Function(t) t.Contains("preflight reject=")), "early rejection is diagnosed")
  Next
  For Each exception In New String() {"sheetmetal", "unknown", "other-configuration", "selected-face", "precut"}
    root = ResetFixture() : p = Part("defer", True) : p.Config = "A" : a = Component(p) : openedBatch = Dict()
    p.Body.Thickness = 40 : p.Body.Width = 40 : p.Body.Length = 600
    p.Body.IsSheetMetal = exception = "sheetmetal" : p.Body.Readable = exception <> "unknown"
    If exception = "other-configuration" Then p.Config = "OTHER"
    Dim preferred As Object = If(exception = "selected-face", New TestFace With {.Owner = a}, Nothing)
    Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", exception = "selected-face", openedBatch, If(exception = "precut", 2, 1), preferred), "early filter must preserve " & exception)
    Check(exports.Count = 1, "uncertain/explicit exception reaches normal exporter")
  Next
  For Each loaded As Boolean In New Boolean() {False, True}
    For Each state As Long In New Long() {2, 3}
      root = ResetFixture() : p = Part("reference-section", loaded) : a = Component(p) : openedBatch = Dict()
      a.State = state
      a.Bodies = New Object() {New TestBody With {.Thickness = 100, .Width = 100, .Length = 850}}
      a.BodyInfo = New Object() {1}
      Check(Not ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "reference configuration section rejected before open")
      Check(exports.Count = 0 And swApp.LastOpenOptions = 0 And swApp.PeakWindows <= 1 And Not p.WindowOpen, "reference section never opened/activated")
      Check(p.Config = "ORIGINAL" And p.Loaded = loaded And Not p.Dirty And openedBatch.Count = 0, "preflight does not mutate the source or own a window")
      Check(a.BodyReads = 1 And g_preflightRejected.Exists(LCase(p.FilePath) & "@A"), "normal reference rejection cached per configuration")
      Check(Not CandidatePreflightAllows(a, p.FilePath, "A", False, 1, False) And a.BodyReads = 1, "repeat normal reference uses proven rejection without reading again")
      Check(traces.Exists(Function(t) t.Contains("source=normal-component-bodies")), "reference geometry source diagnosed")
    Next
  Next
  For Each exception In New String() {"sheetmetal", "later-sheetmetal-body", "thin", "unknown-geometry", "body-error", "missing-info", "missing-bodies", "empty-bodies", "short-info", "long-info", "nonarray-info", "nonarray-bodies", "user-body", "later-user-body", "unknown-kind", "null-kind", "empty-kind", "string-kind", "wrong-path", "wrong-config", "empty-config", "suppression-error", "selected-face", "precut"}
    root = ResetFixture() : p = Part("reference-defer", True) : a = Component(p) : openedBatch = Dict()
    Dim section As New TestBody With {.Thickness = 100, .Width = 100, .Length = 850}
    a.Bodies = New Object() {section} : a.BodyInfo = New Object() {1}
    Dim requestCfg As String = "A"
    Select Case exception
      Case "sheetmetal" : section.IsSheetMetal = True
      Case "later-sheetmetal-body" : a.Bodies = New Object() {section, New TestBody With {.IsSheetMetal = True}} : a.BodyInfo = New Object() {1, 1}
      Case "thin" : section.Thickness = 3
      Case "unknown-geometry" : section.Readable = False
      Case "body-error" : a.FailBodies = True
      Case "missing-info" : a.BodyInfo = Nothing
      Case "missing-bodies" : a.Bodies = Nothing
      Case "empty-bodies" : a.Bodies = New Object() {} : a.BodyInfo = New Object() {}
      Case "short-info" : a.BodyInfo = New Object() {}
      Case "long-info" : a.BodyInfo = New Object() {1, 1}
      Case "nonarray-info" : a.BodyInfo = 1
      Case "nonarray-bodies" : a.Bodies = section
      Case "user-body" : a.BodyInfo = New Object() {0}
      Case "later-user-body" : a.Bodies = New Object() {section, section} : a.BodyInfo = New Object() {1, 0}
      Case "unknown-kind" : a.BodyInfo = New Object() {99}
      Case "null-kind" : a.BodyInfo = New Object() {DBNull.Value}
      Case "empty-kind" : a.BodyInfo = New Object() {Nothing}
      Case "string-kind" : a.BodyInfo = New Object() {"1"}
      Case "wrong-path" : a.FilePath = "C:\\fixture\\other.SLDPRT"
      Case "wrong-config" : a.ReferencedConfiguration = "B"
      Case "empty-config" : requestCfg = "" : a.ReferencedConfiguration = ""
      Case "suppression-error" : a.FailSuppression = True
    End Select
    Check(CandidatePreflightAllows(a, p.FilePath, requestCfg, False, If(exception = "precut", 2, 1), exception = "selected-face"), "reference preflight preserves " & exception)
    Check(g_preflightRejected.Count = 0 And swApp.LastOpenOptions = 0 And Not p.WindowOpen And p.Config = "ORIGINAL" And Not p.Dirty, "uncertain/excepted reference never cached or altered: " & exception)
    If exception = "selected-face" Or exception = "precut" Or exception = "suppression-error" Or exception.StartsWith("wrong-") Or exception = "empty-config" Then Check(a.BodyReads = 0, "bypass checks no reference geometry: " & exception)
  Next
  For Each state As Long In New Long() {-1, 0, 1, 4, 5, 99}
    root = ResetFixture() : p = Part("reference-unresolved", True) : a = Component(p)
    a.State = state : a.Bodies = New Object() {New TestBody With {.Thickness = 100}} : a.BodyInfo = New Object() {1}
    Check(CandidatePreflightAllows(a, p.FilePath, "A", False, 1, False), "uncertain component state defers: " & CStr(state))
    Check(a.BodyReads = 0 And g_preflightRejected.Count = 0, "unresolved/unknown component not inspected or cached")
  Next
  root = ResetFixture() : p = Part("reference-config-cache", True) : a = Component(p) : b = Component(p, "B")
  a.Bodies = New Object() {New TestBody With {.Thickness = 100}} : a.BodyInfo = New Object() {1}
  b.Bodies = New Object() {New TestBody} : b.BodyInfo = New Object() {1}
  Check(Not CandidatePreflightAllows(a, p.FilePath, "A", False, 1, False), "reject thick configuration A")
  Check(CandidatePreflightAllows(b, p.FilePath, "B", False, 1, False) And b.BodyReads = 1, "configuration A cannot reject thin configuration B")
  Check(CandidatePreflightAllows(a, p.FilePath, "A", False, 1, True), "explicit face bypasses cached thickness rejection")
  Check(CandidatePreflightAllows(a, p.FilePath, "A", False, 2, False), "precut bypasses cached thickness rejection")
  Check(CandidatePreflightAllows(Nothing, p.FilePath, "C", False, 1, False), "missing component and wrong source configuration defer")
  root = ResetFixture() : p = Part("reference-aligned-info", True) : a = Component(p)
  Dim shiftedBodies As Array = Array.CreateInstance(GetType(Object), New Integer() {1}, New Integer() {2})
  Dim shiftedInfo As Array = Array.CreateInstance(GetType(Integer), New Integer() {1}, New Integer() {4})
  shiftedBodies.SetValue(New TestBody With {.Thickness = 100}, 2) : shiftedInfo.SetValue(1, 4)
  a.Bodies = shiftedBodies : a.BodyInfo = shiftedInfo
  Check(Not CandidatePreflightAllows(a, p.FilePath, "A", False, 1, False), "body flags align by position, not equal array lower bound")
  root = ResetFixture() : p = Part("matching-source", True) : p.Config = "A" : a = Component(p)
  a.Bodies = New Object() {New TestBody With {.Thickness = 100}} : a.BodyInfo = New Object() {0}
  Check(CandidatePreflightAllows(a, p.FilePath, "A", False, 1, False) And a.BodyReads = 0, "matching source configuration stays primary, ignores assembly-modified bodies")
  For Each route In New String() {"full", "selected", "subassembly"}
    root = ResetFixture() : p = Part("reference-route", True) : a = Component(p)
    a.Bodies = New Object() {New TestBody With {.Thickness = 100, .Width = 100, .Length = 850}} : a.BodyInfo = New Object() {1}
    root.Components = New Object() {a}
    Dim selected As Collection, subDoc As TestDoc = Nothing
    If route = "subassembly" Then
      subDoc = New TestDoc With {.FilePath = "C:\\fixture\\reference-scope.SLDASM", .DocType = 2, .Loaded = True, .Referenced = True, .Components = root.Components}
      swApp.Docs.Add(LCase(subDoc.FilePath), subDoc)
      selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = New Object() {Component(subDoc)}}, 1)
    Else
      selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = root.Components}, 1)
    End If
    doneBatch = Dict() : openedBatch = Dict()
    If route = "full" Then
      ProcessFullAssembly(root, "C:\\out\\", 1, doneBatch, openedBatch)
    Else
      ProcessSelectedComponents(root, selected, "C:\\out\\", 1, 1, doneBatch, openedBatch)
    End If
    Check(exports.Count = 0 And a.BodyReads = 1 And Not p.WindowOpen And p.Config = "ORIGINAL", "reference body preflight rejects before part activation in " & route)
    Check(openedBatch.Count = 0 And Not swApp.CloseCalls.Contains(p.FilePath), "rejected part never acquired in " & route)
  Next
  For Each context As Boolean In New Boolean() {False, True}
    For Each state As Long In New Long() {1, 4}
      For Each kind In New String() {"beam", "beam-other-config", "thin", "sheetmetal", "unknown", "assembly-user-body", "toolbox", "selected-face", "precut"}
        If context And (kind = "precut" Or kind = "assembly-user-body") Then Continue For
        root = ResetFixture() : p = Part("lightweight", False) : p.Config = "A" : a = Component(p) : a.State = state : openedBatch = Dict()
        p.Body.Thickness = 40 : p.Body.Width = 40 : p.Body.Length = 600
        If kind = "thin" Then p.Body.Thickness = 3
        p.Body.IsSheetMetal = kind = "sheetmetal" : p.Body.Readable = kind <> "unknown"
        p.Toolbox = kind = "toolbox"
        a.Bodies = New Object() {p.Body} : a.BodyInfo = New Object() {1}
        If kind = "beam-other-config" Or kind = "assembly-user-body" Then p.Config = "OTHER"
        If kind = "assembly-user-body" Then a.BodyInfo = New Object() {0}
        Dim originalConfig As String = p.Config
        Dim preferred As Object = If(kind = "selected-face", New TestFace With {.Owner = a}, Nothing)
        Dim shouldReject As Boolean = kind = "beam" Or kind = "beam-other-config" Or kind = "toolbox"
        Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", context, openedBatch, If(kind = "precut", 2, 1), preferred) <> shouldReject, "post-resolve decision: " & kind & "/" & CStr(context))
        Check(a.ResolveCalls = 1 And a.State = 3, "exactly the existing per-component resolve, no duplicate resolve")
        Check(p.Config = originalConfig And root.WindowOpen And Not p.WindowOpen And openedBatch.Count = 0, "post-resolve source configuration/window cleanup preserved")
        Check(traces.Exists(Function(t) t.Contains("phase=after-resolve-attempt")), "post-resolve phase is traced")
        If shouldReject Then
          Check(exports.Count = 0 And swApp.PeakWindows <= 1 And swApp.LastOpenOptions = 0 And swApp.CloseCalls.Count = 0 And Not p.Dirty, "resolved non-sheet/Toolbox never opened, activated or acquired")
          Check(Not traces.Exists(Function(t) t.StartsWith("cleanup acquired")), "rejected resolved component does not enter ownership tracking")
        Else
          Check(exports.Count = 1, "resolved exceptions still reach exporter")
        End If
      Next
    Next
  Next
  For Each context As Boolean In New Boolean() {False, True}
    root = ResetFixture() : p = Part("failed-resolve") : a = Component(p) : a.State = 1 : a.FailResolve = True : openedBatch = Dict()
    Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", context, openedBatch) <> context, "failed resolve retains regular fallback and context rejection")
    Check(a.ResolveCalls = 1 And a.State = 1, "failed resolve is not retried in a loop")
    If context Then Check(swApp.LastOpenOptions = 0 And exports.Count = 0, "unresolved context never opened")
  Next
  root = ResetFixture() : p = Part("changed-on-resolve") : a = Component(p) : a.State = 1 : a.ResolveReference = "B" : openedBatch = Dict()
  Check(Not ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "configuration change during resolve stops candidate")
  Check(a.ResolveCalls = 1 And swApp.LastOpenOptions = 0 And exports.Count = 0, "changed instance does not open wrong configuration")
  root = ResetFixture() : p = Part("already-resolved", True) : p.Config = "A" : a = Component(p) : openedBatch = Dict()
  Check(ExportAssemblyCandidate(root, a, p.FilePath, "A", 1, "C:\\out\\", False, openedBatch), "resolved plate unchanged")
  Check(a.ResolveCalls = 0 And Not traces.Exists(Function(t) t.Contains("phase=after-resolve-attempt")), "resolved parts do not get extra resolution or duplicate precheck")
  For Each route In New String() {"full", "full-context", "selected", "selected-context", "subassembly", "subassembly-context"}
    root = ResetFixture() : p = Part("lightweight-route") : p.Config = "A" : a = Component(p) : a.State = 1
    p.Body.Thickness = 100 : p.Body.Width = 100 : p.Body.Length = 850
    root.Components = New Object() {a}
    Dim selected As Collection
    If route.StartsWith("subassembly") Then
      Dim subDoc As New TestDoc With {.FilePath = "C:\\fixture\\lightweight-scope.SLDASM", .DocType = 2, .Loaded = True, .Referenced = True, .Components = root.Components}
      swApp.Docs.Add(LCase(subDoc.FilePath), subDoc)
      selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = New Object() {Component(subDoc)}}, 1)
    Else
      selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = root.Components}, 1)
    End If
    doneBatch = Dict() : openedBatch = Dict()
    Dim method As Integer = If(route.EndsWith("context"), 2, 1)
    If route.StartsWith("full") Then
      ProcessFullAssembly(root, "C:\\out\\", method, doneBatch, openedBatch)
    Else
      ProcessSelectedComponents(root, selected, "C:\\out\\", 1, method, doneBatch, openedBatch)
    End If
    Check(exports.Count = 0 And a.ResolveCalls = 1 And Not p.WindowOpen And p.Config = "A", "lightweight beam rejected before activation in " & route)
    Check(openedBatch.Count = 0 And Not swApp.CloseCalls.Contains(p.FilePath), "lightweight beam never acquired in " & route)
  Next
  For Each group As Boolean In New Boolean() {False, True}
    For Each route In New String() {"full", "selected", "subassembly", "subassembly-context"}
      root = ResetFixture() : p = Part("shared", True)
      Dim parentA As New TestComponent With {.FilePath = "C:\\fixture\\unitA.SLDASM", .ReferencedConfiguration = "Default"}
      Dim parentB As New TestComponent With {.FilePath = "C:\\fixture\\unitB.SLDASM", .ReferencedConfiguration = "Default"}
      a = Component(p) : a.Parent = parentA : b = Component(p) : b.Parent = parentA
      Dim c = Component(p) : c.Parent = parentB
      root.Components = New Object() {a, b, c}
      Dim subDoc As New TestDoc With {.FilePath = "C:\\fixture\\scope.SLDASM", .DocType = 2, .Loaded = True, .Referenced = True, .Components = root.Components}
      swApp.Docs.Add(LCase(subDoc.FilePath), subDoc)
      Dim selected As Collection
      If route.StartsWith("subassembly") Then
        selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = New Object() {Component(subDoc)}}, 1)
      Else
        selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = root.Components}, 3)
      End If
      groupAnswer = If(group, vbYes, vbNo)
      Check(AskDxfOutputOptions(2), "output options accepted")
      Check(g_assemblyFolders = group And g_missingOnly, "layout and missing-only defaults")
      BuildDxfNameInventory(root)
      doneBatch = Dict() : openedBatch = Dict()
      If route = "full" Then
        ProcessFullAssembly(root, "C:\\out\\", 1, doneBatch, openedBatch)
      Else
        ProcessSelectedComponents(root, selected, "C:\\out\\", 1, If(route = "subassembly-context", 2, 1), doneBatch, openedBatch)
      End If
      Check(doneBatch.Count = If(group, 2, 1), "shared part dedupes per chosen folder in " & route)
      If group Then
        Check(exportedFolders.Contains("C:\\out\\unita\\:2") And exportedFolders.Contains("C:\\out\\unitb\\:1"), "per-parent occurrence quantities in " & route)
      Else
        Check(exportedFolders.Contains("C:\\out\\:3"), "flat occurrence total in " & route)
      End If
      Check(openedBatch.Count = 0 And Not p.WindowOpen And Not subDoc.WindowOpen, "grouping retains cleanup in " & route)
    Next
  Next
  For Each grouped As Boolean In New Boolean() {False, True}
    For Each method As Integer In New Integer() {1, 2, 3}
      For Each scenario As String In New String() {"one", "two", "overlap", "mixed", "faces", "direct-copies", "full"}
        root = ResetFixture() : p = Part("selected-plate", True)
        g_assemblyFolders = grouped
        Dim unitDoc As New TestDoc With {.FilePath = "C:\\fixture\\repeat-unit.SLDASM", .DocType = 2, .Config = "Default", .Loaded = True, .Referenced = True}
        swApp.Docs.Add(LCase(unitDoc.FilePath), unitDoc)
        Dim one = Component(unitDoc, "Default"), two = Component(unitDoc, "Default")
        one.Name2 = "unit-1" : two.Name2 = "unit-2"
        Dim first = Component(p), second = Component(p), third = Component(p), fourth = Component(p), loose = Component(p)
        first.Name2 = "unit-1/plate-1" : second.Name2 = "unit-1/plate-2"
        third.Name2 = "unit-2/plate-1" : fourth.Name2 = "unit-2/plate-2"
        first.Parent = one : second.Parent = one : third.Parent = two : fourth.Parent = two
        one.Children = New Object() {first, second} : two.Children = New Object() {third, fourth}
        unitDoc.Components = New Object() {Component(p), Component(p)}
        root.Components = New Object() {one, first, second, two, third, fourth, loose}
        Dim faceOne As New TestFace With {.Owner = first}, faceTwo As New TestFace With {.Owner = first}
        Dim items As Object(), expectedQty As Long, expectedScopes As Integer = 1
        Select Case scenario
          Case "one"
            items = New Object() {one} : expectedQty = 2
          Case "two"
            items = New Object() {one, two} : expectedQty = 4
          Case "overlap"
            items = New Object() {one, first, faceOne, one} : expectedQty = 2
          Case "mixed"
            items = New Object() {one, loose} : expectedQty = 3
            If grouped Then expectedScopes = 2
          Case "faces"
            items = New Object() {faceOne, faceTwo, first} : expectedQty = 1
          Case "direct-copies"
            items = New Object() {first, third} : expectedQty = 2
          Case Else
            items = New Object() {} : expectedQty = 5
            If grouped Then expectedScopes = 2
        End Select
        doneBatch = Dict() : openedBatch = Dict()
        If scenario = "full" Then
          ProcessFullAssembly(root, "C:\\out\\", If(method = 2, 2, 1), doneBatch, openedBatch)
        Else
          Dim selected = SnapshotSelectedComponents(root, New TestSelection With {.Items = items}, items.Length)
          ProcessSelectedComponents(root, selected, "C:\\out\\", If(method = 3, MODE_PRECUT, MODE_REGULAR), If(method = 2, 2, 1), doneBatch, openedBatch)
        End If
        Dim total As Long = 0
        For Each output As String In exportedFolders
          total += CLng(output.Substring(output.LastIndexOf(":"c) + 1))
        Next
        Check(total = expectedQty And doneBatch.Count = expectedScopes, "actual route quantity: " & scenario & "/" & method & "/group=" & grouped & " actual=" & total)
        Check(openedBatch.Count = 0 And Not p.WindowOpen And Not unitDoc.WindowOpen And root.WindowOpen, "quantity routes preserve real-window cleanup")
      Next
    Next
  Next
  root = ResetFixture()
  Check(KeepExistingDxf("${path.join(dir, "existing.dxf")}"), "nonempty output is kept")
  Check(g_candidateExisting And g_existingCount = 1, "existing count is separate")
  Check(Not KeepExistingDxf("${path.join(dir, "empty.dxf")}"), "empty output gets retried")
  Check(Not KeepExistingDxf("${path.join(dir, "missing.dxf")}"), "deleted/new output gets exported")
  g_missingOnly = False
  Check(Not KeepExistingDxf("${path.join(dir, "existing.dxf")}"), "regenerate-all bypasses existing detection")
  root = ResetFixture() : p = Part("collision", True) : a = Component(p, "A/B") : b = Component(p, "A:B")
  root.Components = New Object() {a, b}
  BuildDxfNameInventory(root)
  Dim pathA = ClaimDxfOutput("C:\\out\\", p.FilePath, "A/B", "collision", "3", "S235", 1)
  Dim pathB = ClaimDxfOutput("C:\\out\\", p.FilePath, "A:B", "collision", "3", "S235", 1)
  ' The mock folder registry survives a fresh run's in-memory reservations.
  Check(pathB = ClaimDxfOutput("C:\\out\\", p.FilePath, "A:B", "collision", "3", "S235", 1), "collision filename stable when order reverses")
  Check(pathA = ClaimDxfOutput("C:\\out\\", p.FilePath, "A/B", "collision", "3", "S235", 1) And pathA <> pathB, "sanitized configurations do not reuse wrong existing output")
  g_assemblyFolders = True
  a.Parent = New TestComponent With {.FilePath = "C:\\one\\unit.SLDASM", .ReferencedConfiguration = "Default"}
  b.Parent = New TestComponent With {.FilePath = "C:\\two\\unit.SLDASM", .ReferencedConfiguration = "Default"}
  BuildDxfNameInventory(root)
  Check(CandidateExportFolder("C:\\out\\", root, a) <> CandidateExportFolder("C:\\out\\", root, b), "same-name assemblies in different directories have different folders")
  Console.WriteLine("DXF option/route matrix, referenced/lightweight preflight, 120-candidate cleanup, failures, protected documents and cancellation passed.")
End Sub
End Module
Class TestApp
  Public Docs As Object = CreateObject("Scripting.Dictionary")
  Public ActiveDoc As TestDoc
  Public CloseCalls As New Collections.Generic.List(Of String)
  Public PeakWindows As Integer, LastOpenOptions As Long
  Public IgnoreQuit As Boolean
  ReadOnly Property ProxyCount As Integer
    Get
      Dim count As Integer
      For Each model As TestDoc In Docs.Items
        If model.WindowOpen Or model.HiddenWindowResource Then count += 1
      Next
      Return count
    End Get
  End Property
  ReadOnly Property Frame As TestFrame
    Get
      Return New TestFrame With {.App = Me}
    End Get
  End Property
  Function GetOpenDocumentByName(file As String) As Object
    For Each model As TestDoc In Docs.Items
      If model.Loaded And (String.Equals(model.FilePath, file, StringComparison.OrdinalIgnoreCase) Or String.Equals(model.GetTitle(), file, StringComparison.OrdinalIgnoreCase)) Then Return model
    Next
    Return Nothing
  End Function
  Function OpenDoc6(file As String, kind As Long, options As Long, cfg As String, ByRef errs As Long, ByRef warns As Long) As Object
    LastOpenOptions = options
    Dim model As TestDoc = Docs(LCase(file))
    model.Loaded = True : model.WindowOpen = True : ActiveDoc = model : Measure()
    Return model
  End Function
  Sub CloseDoc(file As String)
    Lifecycle.Check(file <> "", "never close unnamed active document")
    Dim model As TestDoc = GetOpenDocumentByName(file)
    CloseCalls.Add(file)
    If model Is Nothing Then Return
    If model.IgnoreClose Then Return
    model.WindowOpen = False : model.HiddenWindowResource = False
    model.Loaded = model.Referenced : model.Dirty = False
  End Sub
  Sub QuitDoc(title As String)
    If Not IgnoreQuit Then CloseDoc(title)
  End Sub
  Sub Measure()
    Dim count As Integer
    For Each model As TestDoc In Docs.Items
      If model.WindowOpen Or model.HiddenWindowResource Then count += 1
    Next
    PeakWindows = Math.Max(PeakWindows, count)
  End Sub
End Class
Class TestFrame
  Public App As TestApp
  ReadOnly Property ModelWindows As Object
    Get
      If Not Lifecycle.windowsReadable Then Throw New Exception("Window snapshot unavailable")
      Dim result As New Collections.Generic.List(Of Object)
      For Each model As TestDoc In App.Docs.Items
        If model.WindowOpen Then result.Add(New TestModelWindow With {.ModelDoc = model})
      Next
      Return result.ToArray()
    End Get
  End Property
End Class
Class TestModelWindow
  Public ModelDoc As TestDoc
End Class
Class TestDoc
  Public FilePath As String, DocType As Long = 1, Config As String = "ORIGINAL", FailConfig As String = ""
  Public Loaded As Boolean, Referenced As Boolean, WindowOpen As Boolean, Dirty As Boolean
  Public RebuildStatus As Long, EditCalls As Integer, ForceCalls As Integer
  Public HiddenWindowResource As Boolean, IgnoreHide As Boolean, FailSaveFlag As Boolean
  Public Imported As Boolean, Washer As Boolean, Toolbox As Boolean, ExportError As Boolean, IgnoreClose As Boolean, BreakRestore As Boolean
  Public Components As Object() = New Object() {}
  Public Body As New TestBody
  Property Visible As Boolean
    Get
      Return WindowOpen
    End Get
    Set(value As Boolean)
      If Not value And IgnoreHide Then Return
      HiddenWindowResource = WindowOpen And Not value
      WindowOpen = value
    End Set
  End Property
  ReadOnly Property Extension As TestExtension
    Get
      Return New TestExtension With {.ToolboxPartType = If(Toolbox, 1, 0), .NeedsRebuild2 = RebuildStatus}
    End Get
  End Property
  Function GetBodies2(kind As Integer, visible As Boolean) As Object
    Return New Object() {Body}
  End Function
  Function GetPathName() As String
    Return FilePath
  End Function
  Function GetTitle() As String
    If FilePath = "" Then Return "PartTemp"
    Return IO.Path.GetFileName(FilePath)
  End Function
  Function GetSaveFlag() As Boolean
    If FailSaveFlag Then Throw New Exception("Save state unavailable")
    Return Dirty
  End Function
  Sub SetSaveFlag()
    Dirty = True
  End Sub
  Function GetComponents(top As Boolean) As Object
    Return Components
  End Function
  Function ShowConfiguration2(value As String) As Boolean
    If value = FailConfig Then Return False
    Config = value : Return True
  End Function
  Sub EditRebuild3()
    EditCalls += 1
  End Sub
  Sub ForceRebuild3(top As Boolean)
    ForceCalls += 1
  End Sub
End Class
Class TestComponent
  Private Shared nextIdentity As Integer
  Public FilePath As String, ReferencedConfiguration As String, Name2 As String
  Sub New()
    nextIdentity += 1
    Name2 = "fixture-instance-" & CStr(nextIdentity)
  End Sub
  Public Hidden As Boolean, Suppressed As Boolean, ExcludedParent As Boolean, Imported As Boolean
  Public Parent As TestComponent, Model As TestDoc
  Public Children As Object()
  Function GetChildren() As Object
    Return If(Children, Model.Components)
  End Function
  Public Bodies As Object, BodyInfo As Object, State As Long = 3, BodyReads As Integer
  Public FailBodies As Boolean, FailSuppression As Boolean
  Public ResolveCalls As Integer, FailResolve As Boolean, ResolveReference As String = ""
  Function SetSuppression2(value As Long) As Long
    ResolveCalls += 1
    If FailResolve Then Return 1
    State = value : Model.Loaded = True : Model.Referenced = True
    If ResolveReference <> "" Then ReferencedConfiguration = ResolveReference
    Return 0
  End Function
  Function GetBodies3(kind As Long, ByRef info As Object) As Object
    BodyReads += 1
    If FailBodies Then Throw New Exception("component geometry unavailable")
    info = BodyInfo
    Return Bodies
  End Function
  Function GetSuppression2() As Long
    If FailSuppression Then Throw New Exception("component state unavailable")
    Return State
  End Function
  Function GetSuppression() As Long
    Return GetSuppression2()
  End Function
  Function GetParent() As Object
    Return Parent
  End Function
  Function GetModelDoc2() As Object
    Return If(Model.Loaded, Model, Nothing)
  End Function
  Function GetPathName() As String
    Return FilePath
  End Function
End Class
Class TestExtension
  Public ToolboxPartType As Long, NeedsRebuild2 As Long
End Class
Class TestBody
  Public Visible As Boolean = True
  Public Thickness As Double = 3, Width As Double = 100, Length As Double = 200
  Public IsSheetMetal As Boolean, Readable As Boolean = True
  Public OutsideSlab As Boolean
End Class
Class TestFace
  Public Owner As TestComponent
  Function GetComponent() As Object
    Return Owner
  End Function
End Class
Class TestSelection
  Public Items As Object()
  Function GetSelectedObjectCount2(mark As Integer) As Long
    Return Items.Length
  End Function
  Function GetSelectedObject6(index As Long, mark As Integer) As Object
    Return Items(index - 1)
  End Function
  Function GetSelectedObjectType3(index As Long, mark As Integer) As Long
    Return If(TypeOf Items(index - 1) Is TestFace, 2, 20)
  End Function
  Function GetSelectedObjectsComponent4(index As Long, mark As Integer) As Object
    If TypeOf Items(index - 1) Is TestFace Then Return Items(index - 1).GetComponent()
    Return Items(index - 1)
  End Function
End Class
`, "utf8");
  const compiled = spawnSync(compiler, ["/nologo", "/quiet", "/optionstrict-", `/out:${output}`, input], { encoding: "utf8", windowsHide: true, timeout: 30000 });
  assert.equal(compiled.status, 0, `${file}: ${compiled.stdout}\n${compiled.stderr}`);
  const result = spawnSync(output, [], { encoding: "utf8", windowsHide: true, timeout: 30000 });
  assert.equal(result.status, 0, `${file}: ${result.stdout}\n${result.stderr}`);
  assert.equal(fs.readFileSync(path.join(dir, "existing.dxf"), "utf8"), "existing export must not change");
}
console.log("Both DXF variants: lifecycle, prompt, route and cooperative-stop tests passed (no SOLIDWORKS automation).");
