Option Explicit
On Error Resume Next

Dim sw, doc, selection, selected, sourcePath, sourceType, sourceFile
Dim fso, target, sourceBytes, sourceModified, started, elapsed
Dim sourceConfig, sourceStamp, saveFailure

Function HexUtf16(value)
  Dim index, code, result
  result = ""
  For index = 1 To Len(value)
    code = AscW(Mid(value, index, 1))
    If code < 0 Then code = code + 65536
    result = result & Right("0000" & Hex(code), 4)
  Next
  HexUtf16 = result
End Function

' BEGIN GUARDED SAVE METHODS
Const SaveAsCommandId = 620
Const SaveAsNotifyHandled = 1
Dim activeGlbSaveAs

Class GlbSaveAsState
  Public Model, App, Files, Destination, ModelPath, Configuration, Stamp
  Public ExpectedBytes, ExpectedModified, Callbacks, NameSet, Failure
End Class

Function ProtocolBoolean(value)
  ProtocolBoolean = "False"
  If value Then ProtocolBoolean = "True"
End Function

Function SaveReturnFlag(value)
  On Error Resume Next
  SaveReturnFlag = "0"
  If IsNull(value) Or IsEmpty(value) Then Exit Function
  If CBool(value) Then SaveReturnFlag = "1"
End Function

' FileSaveAsNotify2 accepts an alternate filename and S_FALSE to bypass the dialog.
Function GlbSaveAs_FileSaveAsNotify2(eventPath)
  On Error Resume Next
  Dim state
  GlbSaveAs_FileSaveAsNotify2 = CLng(0)
  If Not IsObject(activeGlbSaveAs) Then Exit Function
  If activeGlbSaveAs Is Nothing Then Exit Function
  Set state = activeGlbSaveAs
  GlbSaveAs_FileSaveAsNotify2 = CLng(SaveAsNotifyHandled)
  state.Callbacks = state.Callbacks + 1
  If state.Callbacks <> 1 Then Exit Function

  state.Failure = SaveIdentityError(state.Model, state.App, state.Files, state.ModelPath, _
    state.Configuration, state.Stamp, state.ExpectedBytes, state.ExpectedModified)
  If Len(state.Failure) > 0 Then Exit Function
  Err.Clear
  If state.Model.GetSaveFlag() Or state.Files.FileExists(state.Destination) Or _
    state.Files.FolderExists(state.Destination) Then
    state.Failure = "The source or GLB target changed before the Save As command."
    Exit Function
  End If
  If Err.Number <> 0 Then state.Failure = "Cannot verify the Save As command target.": Exit Function
  state.Model.SetSaveAsFileName state.Destination
  If Err.Number <> 0 Then state.Failure = "SOLIDWORKS could not set the local GLB filename.": Exit Function
  state.NameSet = True
End Function

Function SaveGlbUsingCommand(model, app, files, destination, modelPath, configuration, stamp, _
  expectedBytes, expectedModified, ByRef exceptionNumber, ByRef description)
  On Error Resume Next
  Dim state, activeSketch, returned
  SaveGlbUsingCommand = False
  Err.Clear
  Set activeSketch = model.GetActiveSketch2()
  If model.GetSaveFlag() Or CLng(model.Extension.NeedsRebuild2) <> 0 Or Not activeSketch Is Nothing Then
    description = "The Save As command requires a saved assembly with no pending rebuild or sketch edit."
    Exit Function
  End If
  If Err.Number <> 0 Then
    exceptionNumber = Err.Number: description = Err.Description
    Exit Function
  End If

  Set state = New GlbSaveAsState
  Set state.Model = model: Set state.App = app: Set state.Files = files
  state.Destination = destination: state.ModelPath = modelPath
  state.Configuration = configuration: state.Stamp = stamp
  state.ExpectedBytes = expectedBytes: state.ExpectedModified = expectedModified
  state.Callbacks = 0: state.NameSet = False: state.Failure = ""
  Err.Clear
  WScript.ConnectObject model, "GlbSaveAs_"
  If Err.Number <> 0 Then
    exceptionNumber = Err.Number: description = Err.Description
    Exit Function
  End If

  Set activeGlbSaveAs = state
  Err.Clear
  returned = app.RunCommand(CLng(SaveAsCommandId), "")
  exceptionNumber = Err.Number: description = Err.Description
  Set activeGlbSaveAs = Nothing
  Err.Clear
  WScript.DisconnectObject model
  If Err.Number <> 0 And exceptionNumber = 0 Then
    exceptionNumber = Err.Number: description = Err.Description
  End If
  If exceptionNumber <> 0 Then Exit Function
  If Len(state.Failure) > 0 Then description = state.Failure: Exit Function
  If Not state.NameSet Then description = "SOLIDWORKS did not request the local GLB filename.": Exit Function
  SaveGlbUsingCommand = (SaveReturnFlag(returned) = "1")
End Function

Function ElapsedMilliseconds(since)
  Dim seconds
  seconds = Timer - since
  If seconds < 0 Then seconds = seconds + 86400
  ElapsedMilliseconds = CLng(seconds * 1000)
End Function

Function SaveIdentityError(model, app, files, modelPath, configuration, stamp, expectedBytes, expectedModified)
  On Error Resume Next
  Dim active, currentFile, identityOk
  SaveIdentityError = "The source or active model changed; no further save methods were attempted."
  Err.Clear
  Set active = app.ActiveDoc
  Set currentFile = files.GetFile(modelPath)
  identityOk = (StrComp(model.GetPathName(), modelPath, vbTextCompare) = 0)
  identityOk = identityOk And (StrComp(active.GetPathName(), modelPath, vbTextCompare) = 0)
  identityOk = identityOk And (CStr(model.ConfigurationManager.ActiveConfiguration.Name) = configuration)
  If Not IsEmpty(stamp) Then identityOk = identityOk And (model.GetUpdateStamp() = stamp)
  identityOk = identityOk And (model.SelectionManager.GetSelectedObjectCount2(-1) = 0)
  identityOk = identityOk And (currentFile.Size = expectedBytes And currentFile.DateLastModified = expectedModified)
  If Err.Number = 0 And identityOk Then SaveIdentityError = ""
End Function

Function TerminalSaveFailure(status, exceptionNumber, description)
  Dim text
  text = LCase(CStr(description))
  TerminalSaveFailure = ((CLng(status) And (2 + 4 + 8 + 16 + 128 + 2048 + 8192)) <> 0)
  If exceptionNumber = 18 Or exceptionNumber = 70 Or exceptionNumber = 75 Or exceptionNumber = 76 _
    Or exceptionNumber = -2147467260 Or exceptionNumber = -2147024891 _
    Or exceptionNumber = -2147024864 Or exceptionNumber = -2147418111 _
    Or exceptionNumber = -2147417846 Then TerminalSaveFailure = True
  If InStr(text, "cancel") > 0 Or InStr(text, "interrupt") > 0 Or InStr(text, "aborted") > 0 Then
    TerminalSaveFailure = True
  End If
End Function

Function PreserveFailedGlb(files, destination, attempt)
  On Error Resume Next
  Dim slot, preserved, moveError, exists
  PreserveFailedGlb = ""
  Err.Clear
  If files.FolderExists(destination) Then PreserveFailedGlb = "The GLB target is occupied by a folder.": Exit Function
  If Err.Number <> 0 Then PreserveFailedGlb = "Cannot inspect the failed GLB target.": Exit Function
  exists = files.FileExists(destination)
  If Err.Number <> 0 Then PreserveFailedGlb = "Cannot inspect the failed GLB target.": Exit Function
  If Not exists Then Exit Function
  For slot = 1 To 20
    preserved = files.BuildPath(files.GetParentFolderName(destination), _
      files.GetBaseName(destination) & ".failed-" & CStr(attempt) & "-" & CStr(slot) & ".glb")
    Err.Clear
    If Not files.FileExists(preserved) And Not files.FolderExists(preserved) Then
      files.MoveFile destination, preserved
      moveError = Err.Number
      If moveError <> 0 Then PreserveFailedGlb = "Cannot preserve the partial GLB (Windows error " & CStr(moveError) & ").": Exit Function
      If files.FileExists(destination) Or Not files.FileExists(preserved) Or Err.Number <> 0 Then
        PreserveFailedGlb = "Could not verify the preserved partial GLB.": Exit Function
      End If
      WScript.Echo "SAVE_PRESERVED_HEX=" & HexUtf16(preserved)
      Exit Function
    End If
    If Err.Number <> 0 Then PreserveFailedGlb = "Cannot inspect the partial GLB backup path.": Exit Function
  Next
  PreserveFailedGlb = "No unused partial GLB backup name is available."
End Function

Function ExportGlbWithRetries(model, app, files, destination, modelPath, configuration, expectedBytes, expectedModified)
  On Error Resume Next
  Dim methods, index, stamp, methodStarted, status, warnings, ok, exceptionNumber, description
  Dim identityError, preservationError, summary, attempts, fileOk, methodMs, revision, commandEligible
  methods = Array("IModelDoc2.SaveAs3", "IModelDocExtension.SaveAs3", _
    "IModelDocExtension.SaveAs2", "IModelDocExtension.SaveAs", "IModelDoc2.SaveAs4", _
    "ISldWorks.RunCommand(SaveAs)")
  ExportGlbWithRetries = "Cannot read the model identity before GLB export."
  Err.Clear
  stamp = CLng(model.GetUpdateStamp())
  If Err.Number <> 0 Then Exit Function
  Err.Clear
  revision = CStr(app.RevisionNumber())
  If Err.Number <> 0 Then revision = "unavailable"
  WScript.Echo "SW_REVISION=" & revision
  ' On the affected build, a command event reaches the XR exporter for assemblies.
  commandEligible = False
  If revision = "33.2.0" Then
    Err.Clear
    commandEligible = (CLng(model.GetType()) = 2)
    If Err.Number <> 0 Then commandEligible = False
  End If
  summary = "": attempts = 0
  For index = 0 To UBound(methods)
    If index = 5 And Not commandEligible Then Exit For
    identityError = SaveIdentityError(model, app, files, modelPath, configuration, stamp, expectedBytes, expectedModified)
    If Len(identityError) > 0 Then ExportGlbWithRetries = identityError & " " & summary: Exit Function
    Err.Clear
    If files.FileExists(destination) Or files.FolderExists(destination) Then
      ExportGlbWithRetries = "The GLB target already exists; it was not overwritten. " & summary: Exit Function
    End If
    If Err.Number <> 0 Then ExportGlbWithRetries = "Cannot inspect the GLB target. " & summary: Exit Function
    status = CLng(0): warnings = CLng(0): ok = False
    exceptionNumber = 0: description = ""
    methodStarted = Timer
    Err.Clear
    Select Case index
      Case 0
        status = model.SaveAs3(destination, 0, 1)
      Case 1
        ok = model.Extension.SaveAs3(destination, 0, 1, Nothing, Nothing, status, warnings)
      Case 2
        ok = model.Extension.SaveAs2(destination, 0, 1, Nothing, "", False, status, warnings)
      Case 3
        ok = model.Extension.SaveAs(destination, 0, 1, Nothing, status, warnings)
      Case 4
        ok = model.SaveAs4(destination, 0, 1, status, warnings)
      Case 5
        ok = SaveGlbUsingCommand(model, app, files, destination, modelPath, configuration, stamp, _
          expectedBytes, expectedModified, exceptionNumber, description)
    End Select
    If index < 5 Then exceptionNumber = Err.Number: description = Err.Description
    methodMs = ElapsedMilliseconds(methodStarted)
    If index = 0 Then ok = (exceptionNumber = 0 And status = 0)
    attempts = attempts + 1
    WScript.Echo "SAVE_ATTEMPT_" & CStr(attempts) & "=" & methods(index) _
      & "; status=" & CStr(status) & "; warnings=" & CStr(warnings) _
      & "; COM=" & CStr(exceptionNumber) & "; ms=" & CStr(methodMs) & "; returned=" & SaveReturnFlag(ok)
    WScript.Echo "SAVE_ATTEMPT_COUNT=" & CStr(attempts)
    summary = summary & methods(index) & " [status " & CStr(status) & ", COM " & CStr(exceptionNumber) & "]; "
    If index = 5 And Len(description) > 0 Then summary = summary & description & " "
    Err.Clear
    fileOk = False
    If files.FileExists(destination) Then fileOk = (files.GetFile(destination).Size > 0)
    If Err.Number = 0 And exceptionNumber = 0 And ok And status = 0 And fileOk Then
      ' A completed native export may advance the update stamp; capture pins its post-save value.
      identityError = SaveIdentityError(model, app, files, modelPath, configuration, Empty, expectedBytes, expectedModified)
      If Len(identityError) > 0 Then ExportGlbWithRetries = identityError & " " & summary: Exit Function
      WScript.Echo "SAVE_METHOD=" & methods(index)
      ExportGlbWithRetries = ""
      Exit Function
    End If
    If TerminalSaveFailure(status, exceptionNumber, description) Then
      ExportGlbWithRetries = "GLB save stopped on a terminal save/Windows error. " & summary: Exit Function
    End If
    If commandEligible Then
      If index = 0 Then
        commandEligible = (status = 256 And exceptionNumber = 0)
      ElseIf index < 5 Then
        commandEligible = (status = 0 And exceptionNumber = 13)
      End If
    End If
    If index < 4 Or (index = 4 And commandEligible) Then
      identityError = SaveIdentityError(model, app, files, modelPath, configuration, stamp, expectedBytes, expectedModified)
      If Len(identityError) > 0 Then ExportGlbWithRetries = identityError & " " & summary: Exit Function
      preservationError = PreserveFailedGlb(files, destination, attempts)
      If Len(preservationError) > 0 Then ExportGlbWithRetries = preservationError & " " & summary: Exit Function
    End If
  Next
  ExportGlbWithRetries = "SOLIDWORKS could not save the GLB after " & CStr(attempts) & " methods. " & summary _
    & "Revision " & revision & ". Test File > Save As > Extended Reality (*.glb) to a local folder."
End Function
' END GUARDED SAVE METHODS

If WScript.Arguments.Count <> 1 Then WScript.Echo "ERROR=Expected one GLB output path.": WScript.Quit 1
target = CStr(WScript.Arguments(0))
If LCase(Right(target, 4)) <> ".glb" Then WScript.Echo "ERROR=Output must be a GLB file.": WScript.Quit 1
Set fso = CreateObject("Scripting.FileSystemObject")
If Not fso.FolderExists(fso.GetParentFolderName(target)) Or fso.FileExists(target) Then
  WScript.Echo "ERROR=Output folder is missing or the GLB already exists."
  WScript.Quit 1
End If

Err.Clear
Set sw = GetObject(, "SldWorks.Application")
If Err.Number <> 0 Or sw Is Nothing Then WScript.Echo "ERROR=SOLIDWORKS is unavailable.": WScript.Quit 1
Err.Clear
Set doc = sw.ActiveDoc
If Err.Number <> 0 Or doc Is Nothing Then WScript.Echo "ERROR=No active SOLIDWORKS document.": WScript.Quit 1

Err.Clear
sourceType = CLng(doc.GetType())
sourcePath = CStr(doc.GetPathName())
If Err.Number <> 0 Or (sourceType <> 1 And sourceType <> 2) Or Len(sourcePath) = 0 Then
  WScript.Echo "ERROR=Open a saved part or assembly before exporting."
  WScript.Quit 1
End If
Set selection = doc.SelectionManager
selected = CLng(selection.GetSelectedObjectCount2(-1))
If Err.Number <> 0 Or selected <> 0 Then
  WScript.Echo "ERROR=Clear selections before exporting the full model."
  WScript.Quit 1
End If
Set sourceFile = fso.GetFile(sourcePath)
If Err.Number <> 0 Then WScript.Echo "ERROR=Cannot read the source document.": WScript.Quit 1
sourceBytes = sourceFile.Size
sourceModified = sourceFile.DateLastModified
Err.Clear
sourceConfig = CStr(doc.ConfigurationManager.ActiveConfiguration.Name)
If Err.Number <> 0 Or Len(sourceConfig) = 0 Then
  WScript.Echo "ERROR=Cannot read the source configuration."
  WScript.Quit 1
End If

WScript.Echo "SOURCE_PATH_HEX=" & HexUtf16(sourcePath)
If sourceType = 2 Then
  WScript.Echo "SOURCE_TYPE=assembly"
Else
  WScript.Echo "SOURCE_TYPE=part"
End If
WScript.Echo "EXPORT_STARTED=1"
started = Timer
Err.Clear
saveFailure = ExportGlbWithRetries(doc, sw, fso, target, sourcePath, sourceConfig, sourceBytes, sourceModified)
elapsed = Timer - started
If elapsed < 0 Then elapsed = elapsed + 86400
If Err.Number <> 0 Or Len(saveFailure) > 0 Or Not fso.FileExists(target) Then
  If Len(saveFailure) = 0 Then saveFailure = "SOLIDWORKS GLB save returned an incomplete result."
  WScript.Echo "ERROR=" & saveFailure
  WScript.Quit 1
End If

Err.Clear
Set sourceFile = fso.GetFile(sourcePath)
If Err.Number <> 0 Then WScript.Echo "ERROR=Cannot verify the source document.": WScript.Quit 1
Err.Clear
sourceStamp = CLng(doc.GetUpdateStamp())
If Err.Number <> 0 Or CStr(doc.ConfigurationManager.ActiveConfiguration.Name) <> sourceConfig Then
  WScript.Echo "ERROR=The source configuration changed during GLB export."
  WScript.Quit 1
End If
WScript.Echo "SOURCE_UNCHANGED=" & ProtocolBoolean(sourceFile.Size = sourceBytes And sourceFile.DateLastModified = sourceModified)
WScript.Echo "ACTIVE_UNCHANGED=" & ProtocolBoolean(sw.ActiveDoc.GetPathName() = sourcePath)
WScript.Echo "SOURCE_CONFIG_HEX=" & HexUtf16(sourceConfig)
WScript.Echo "SOURCE_STAMP=" & CStr(sourceStamp)
WScript.Echo "EXPORT_MS=" & CLng(elapsed * 1000)
WScript.Echo "RESULT_STATUS=OK"
