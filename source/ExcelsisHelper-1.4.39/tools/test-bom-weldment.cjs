"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
let shared;
let fullSource;
for (const name of ["BOM_v19", "BOM_v19_ROfriendy"]) {
  const source = fs.readFileSync(path.join(root, "macros", name + ".swb"), "utf8").replace(/\r\n/g, "\n");
  fullSource = source;
  const block = source.slice(source.indexOf("Private Function NativeWeldmentText("), source.indexOf("Private Function GetDocumentWindowKey("));
  assert.ok(block.length > 1000);
  if (shared) assert.equal(block, shared, "Identical native route in both BOM variants");
  shared = block;
  const main = source.match(/^Private Sub ExcelsisMacroMain\([\s\S]*?^End Sub/m)[0];
  assert.ok(main.indexOf("ExportWeldmentPart") < main.indexOf("AskReportMode()"));
  assert.ok(main.indexOf("ExportWeldmentPart") < main.indexOf("ForceRebuild3"));
  assert.doesNotMatch(block, /Save3|ForceRebuild|ShowConfiguration|SetAutomatic|CloseDoc|OpenDoc|GetPartBox|GetBodyBox|\.Add3|\.Set2/);
  assert.match(block, /Get6\(propertyName, False,/);
  assert.match(block, /If feature.ExcludeFromCutList Then Exit Function/);
  assert.match(block, /members.Count <> count/);
  assert.match(block, /lengthMm \* CLng\(item\("qty"\)\)/);
  assert.match(block, /If Not xl Is Nothing Then xl.Quit/);
  for (const line of block.split("\n").filter(line => /\.Value2 =/.test(line))) {
    assert.match(line, /lengthMm|CLng\(|CDbl\(|CBool\(|totalQty|totalHidden|totalLength|totalUsed|totalKerf|totalRemaining|= 1$/, "Text must go through SetExcelTextCell: " + line);
  }
}
if (process.platform !== "win32") { console.log("Weldment source guards passed; Windows execution skipped."); process.exit(0); }
const procedure = name => fullSource.match(new RegExp(`^Private (?:Sub|Function) ${name}\\([\\s\\S]*?^End (?:Sub|Function)`, "m"))[0];
let code = ["NativeWeldmentRows", "NativeWeldmentWalk", "NativeWeldmentItem", "NativeWeldmentProperty", "NativeWeldmentLengthMm", "NativeWeldmentFileName", "NativeWeldmentText", "NativeWeldmentGroupKey", "NativeWeldmentGroups", "NativeWeldmentProfileText", "NativeWeldmentPropertyLabel", "NativeWeldmentValue", "NativeWeldmentStockPlan", "NativeWeldmentStockPiece", "NativeWeldmentStockMaterial", "VisibleCutQty", "ScaledStockLen", "FirstOversizedUnused", "PickBestStockSubset", "SortCutPiecesDescending", "AddPieceToBar", "FormatDim"].map(procedure).join("\n\n")
  .replace(/\s+_\n\s*/g, " ")
  .replace(/\bSet\s+(?=[A-Za-z])/g, "")
  .replace(/\bLong\b/g, "Integer").replace(/\bVariant\b/g, "Object")
  .replace(/\b(Left|Mid|UCase|LCase|Trim|Format)\$/g, "$1")
  .replace(/\bArray\(/g, "VbaArray(")
  .replace(/\((?:0|1) To /g, "(").replace(/, (?:0|1) To /g, ", ")
  .replace(/Dim keep\(\) As Byte/g, "Dim keep(,) As Byte")
  .replace(/(?<!\.)\b(Abs|Round)\(/g, "Math.$1(")
  .replace(/(^[ \t]*|\bThen\s+)(Err\.Raise|NativeWeldmentWalk|seen\.Add|rows\.Add|props\.Add|rawProps\.Add|member\.Add|members\.Add|item\.Add|group\.Add|lookup\.Add|groups\.Add|cuts\.Add|materialPlans\.Add|result\.Add|plan\.Add|oversized\.Add|bars\.Add|bar\.Add|SortCutPiecesDescending|PickBestStockSubset|AddPieceToBar) (.+)$/gm, "$1$2($3)");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bom-weldment-"));
const input = path.join(dir, "test.vb"), output = path.join(dir, "test.exe");
const vb = `Option Strict Off
Imports System
Imports System.Collections.Generic
Imports Microsoft.VisualBasic
Module Checks
Private Const STOCK_LENGTH_MM As Double = 6000
Private Const SAW_KERF_MM As Double = 2
Private Const STOCK_DP_SCALE As Integer = 10
Dim fixtureLanguage As String = "en"
Function BomLanguage() As String
 Return fixtureLanguage
End Function
Function VbaArray(ParamArray values() As Object) As Object
 Return values
End Function
${code}
Sub Check(value As Boolean, label As String)
 If Not value Then Throw New Exception(label)
End Sub
Sub MustFail(action As Action, label As String)
 Dim failed As Boolean
 Try
  action()
 Catch
  failed = True
 End Try
 Check(failed,label)
End Sub
Function ItemFeature(name As String, length As String, count As Integer) As Feature
 Dim f As New Feature(name,"CutListFolder")
 For i = 1 To count
  f.Folder.Bodies.Add(New Body With {.Name = name & ":" & i, .Visible = True})
 Next
 f.Folder.CountOverride = count
 f.Props.Values.Add("LENGTH",length)
 f.Props.Values.Add("DESCRIPTION","40 x 40 x 4")
 f.Props.Values.Add("TOTAL LENGTH","10860")
 Return f
End Function
Sub StockFixture(rows As Collection, ids As Object, name As String, length As String, count As Integer, Optional hidden As Integer = 0, Optional material As String = "S235", Optional profile As String = "40x40x4")
 Dim f = ItemFeature(name,length,count)
 f.Props.Values("DESCRIPTION") = profile
 f.Props.Values.Add("MATERIAL",material)
 f.Props.Values.Add("ANGLE1","45" & ChrW(176)) : f.Props.Values.Add("ANGLE2","45" & ChrW(176))
 For i = 0 To hidden-1
  f.Folder.Bodies(i).Visible = False
 Next
 rows.Add(NativeWeldmentItem(f,New Units)) : ids.Add(name,name)
End Sub
Sub TestStock()
 Dim rows As New Collection, ids As Object = CreateObject("Scripting.Dictionary")
 StockFixture(rows,ids,"1.1","940",4) : StockFixture(rows,ids,"1.2","1015",4) : StockFixture(rows,ids,"1.3","760",4)
 Dim plan = NativeWeldmentStockPlan(rows,ids), group = plan(1)("materials")(1), bars = group("bars")
 Check(plan.Count = 1 And bars.Count = 2,"sample weldment needs two 6m bars using existing allocator")
 Dim used As Double, kerf As Double, remaining As Double, count As Integer, text As String = ""
 For Each bar As Object In bars
  Check(CDbl(bar("used")) <= 6000.000001 And CDbl(bar("remaining")) >= -0.000001,"no overfull stock")
  Check(Math.Abs(CDbl(bar("used")) + CDbl(bar("remaining")) - 6000) < 0.000001,"bar conservation")
  Check(Math.Abs(CDbl(bar("kerf")) - (CInt(bar("qty"))-1)*2) < 0.000001,"existing between-pieces kerf convention")
  used += CDbl(bar("used")) : kerf += CDbl(bar("kerf")) : remaining += CDbl(bar("remaining")) : count += CInt(bar("qty"))
  text &= CStr(bar("cuts"))
 Next
 Check(count = 12 And Math.Abs(used-10880) < 0.000001 And kerf = 20 And Math.Abs(remaining-1120) < 0.000001,"all twelve pieces plus 20mm kerf accounted for")
 For Each key As Object In ids.Keys
  Check(text.Split(New String(){"[" & CStr(key) & "]"},StringSplitOptions.None).Length-1 = 4,"every item appears exactly its quantity")
 Next
 Check(text.Contains("45" & ChrW(176)),"angles preserved in stock labels, IDs link to main table")
 rows = New Collection : ids = CreateObject("Scripting.Dictionary")
 StockFixture(rows,ids,"a","1000",1,0,"S235") : StockFixture(rows,ids,"b","1000",1,0,"S355") : StockFixture(rows,ids,"c","1000",1,0,"S235","60x60x4")
 plan = NativeWeldmentStockPlan(rows,ids)
 Check(plan.Count = 2 And plan(1)("materials").Count = 2,"sections and grades never mix")
 Check(plan(1)("materials")(1)("bars").Count = 1 And plan(1)("materials")(2)("bars").Count = 1,"separate stock for different grades even when both could fit together")
 rows = New Collection : ids = CreateObject("Scripting.Dictionary")
 StockFixture(rows,ids,"visible","5999",1) : StockFixture(rows,ids,"hidden","100",3,3) : StockFixture(rows,ids,"missing","",1) : StockFixture(rows,ids,"oversized","6001",2)
 plan = NativeWeldmentStockPlan(rows,ids) : group = plan(1)("materials")(1)
 Check(group("bars").Count = 1 And group("oversized").Count = 2 And group("hiddenQty") = 3 And group("unknownQty") = 1,"oversize, hidden and missing length are explicit and not packed")
 Check(CInt(group("bars")(1)("qty")) = 1 And CStr(group("missingIds")).Contains("[missing]"),"only visible known-length parts allocated; missing IDs retained")
 rows = New Collection : ids = CreateObject("Scripting.Dictionary")
 StockFixture(rows,ids,"full","6000",1)
 group = NativeWeldmentStockPlan(rows,ids)(1)("materials")(1)
 Check(group("bars").Count = 1 And Math.Abs(CDbl(group("bars")(1)("remaining"))) < 0.000001,"exact stock length fits")
 rows = New Collection : ids = CreateObject("Scripting.Dictionary")
 StockFixture(rows,ids,"half","3000",2)
 Check(NativeWeldmentStockPlan(rows,ids)(1)("materials")(1)("bars").Count = 2,"kerf prevents two 3000mm pieces fitting one bar")
 rows = New Collection : ids = CreateObject("Scripting.Dictionary")
 StockFixture(rows,ids,"left","3000",1) : StockFixture(rows,ids,"right","2998",1)
 Check(NativeWeldmentStockPlan(rows,ids)(1)("materials")(1)("bars").Count = 1,"exact total plus 2mm kerf fits")
 rows = New Collection : ids = CreateObject("Scripting.Dictionary")
 StockFixture(rows,ids,"allhidden","500",2,2)
 group = NativeWeldmentStockPlan(rows,ids)(1)("materials")(1)
 Check(group("bars").Count = 0 And group("hiddenQty") = 2,"all-hidden group has no fictional stock")
End Sub
Sub Main()
 TestStock()
 Dim a = ItemFeature("A","940",4), b = ItemFeature("B","1015",4), c = ItemFeature("C","760",4)
 Dim excluded = ItemFeature("Excluded","100",5), empty = ItemFeature("Empty","123",0)
 excluded.ExcludeFromCutList = True
 a.Folder.Bodies(0).Visible = False
 Dim root As New Feature("Cut list","SolidBodyFolder"), nested As New Feature("Group","SubWeldFolder")
 root.Child = a : a.NextSub = nested : nested.Child = b : b.NextSub = c : c.NextSub = excluded : excluded.NextSub = empty
 Dim duplicate As New Feature("A","CutListFolder")
 nested.NextSub = duplicate
 root.NextTop = b
 Dim model As New Model With {.FirstFeature = root}
 Dim rows = NativeWeldmentRows(model)
 Check(rows.Count = 3,"one row per native folder, not duplicate aliases/empty/excluded groups")
 Check(root.Folder.Updates = 1,"automatic cut list refresh once")
 Check(rows(1)("qty") = 4 And rows(1)("hidden") = 1,"body count is quantity including separately counted hidden bodies")
 Check(Math.Abs(CDbl(rows(1)("lengthMm")) - 940) < 0.000001 And Math.Abs(CDbl(rows(2)("lengthMm")) - 1015) < 0.000001 And Math.Abs(CDbl(rows(3)("lengthMm")) - 760) < 0.000001,"native member lengths, not whole-part bounds")
 Check(rows(1)("properties")("total length") = "10860","retain native profile-wide total without using it as row total")
 Check(NativeWeldmentProperty(rows(1)("properties"),"description") = "40 x 40 x 4","case-insensitive native property names")
 Check(NativeWeldmentProperty(rows(1)("properties"),"absent") = "","missing optional properties")
 Check(a.Props.Reads = 3,"read every property once, fresh")
 Dim groups = NativeWeldmentGroups(rows)
 Check(groups.Count = 1 And groups(1)("cuts").Count = 3,"all cuts grouped below one profile without merging distinct cut items")
 Check(NativeWeldmentGroupKey(" 40.00 X 40,0 x 4.000 ") = NativeWeldmentGroupKey("40x40x4"),"equivalent decimal notation and spacing share a section")
 Dim mix As New Collection, steel235 = ItemFeature("steel235","500",2), steel355 = ItemFeature("steel355","500",3)
 steel235.Props.Values.Add("MATERIAL","S235") : steel355.Props.Values.Add("MATERIAL","S355")
 mix.Add(NativeWeldmentItem(steel235,New Units)) : mix.Add(NativeWeldmentItem(steel355,New Units))
 groups = NativeWeldmentGroups(mix)
 Check(groups.Count = 1,"same section size appears once even with multiple material grades")
 Check(NativeWeldmentGroups(groups(1)("cuts"),True).Count = 2,"material grades keep separate subtables under that section")
 fixtureLanguage = "hu"
 Check(NativeWeldmentText("cutSheet") = "Darabjegyzék","Hungarian setting applies to worksheet names")
 Check(NativeWeldmentText("nativeSheet") = "Tulajdonságok","Hungarian setting applies to detail sheets")
 Check(NativeWeldmentValue("Angle Direction","Opposite") = "Ellentétes","built-in angle values are localized")
 Check(NativeWeldmentPropertyLabel("LENGTH") = "Taghossz","native property labels are localized")
 Check(NativeWeldmentProfileText("TUBE, SQUARE 40.00 X 40.00 X 4.00") = "Négyzetes zártszelvény 40X40X4","section label translated and dimensions preserved")
 Check(NativeWeldmentProfileText("Custom section 42") = "Custom section 42","custom identifiers are not renamed")
 Check(NativeWeldmentValue("MATERIAL","Material <not specified>") = "Nincs megadva","missing material is Hungarian")
 Check(NativeWeldmentValue("Custom property","original") = "original","unknown source values remain intact")
 fixtureLanguage = "en"
 Check(NativeWeldmentText("nativeSheet") = "Native properties","English setting remains supported")
 root.Folder.Automatic = False : rows = NativeWeldmentRows(model)
 Check(root.Folder.Updates = 1,"manual cut list does not change automatic settings")
 Check(NativeWeldmentLengthMm("12,5",New Units) = 12.5,"decimal comma via SW unit parser")
 Check(Math.Abs(NativeWeldmentLengthMm("2",New Units With {.Scale = 0.0254}) - 50.8) < 0.000001,"document inches become millimeters")
 Check(NativeWeldmentLengthMm("",New Units) = 0,"missing length is not guessed")
 Check(NativeWeldmentLengthMm("unresolved-link",New Units) = 0,"unresolved length is not guessed")
 Check(NativeWeldmentLengthMm("0",New Units) = 0,"zero length does not create a stock member")
 a.Props.Values.Remove("DESCRIPTION")
 Check(NativeWeldmentItem(a,New Units)("profile") = "A","folder name is description fallback")
 a.Folder.CountOverride = 9
 MustFail(Sub() NativeWeldmentItem(a,New Units),"count mismatch fails instead of publishing wrong quantities")
 a.Folder.CountOverride = 4 : a.Folder.ReturnEmpty = True
 MustFail(Sub() NativeWeldmentItem(a,New Units),"unavailable body array fails")
 a.Folder.ReturnEmpty = False
 root.Folder.Automatic = True : root.Folder.UpdateOk = False
 MustFail(Sub() NativeWeldmentRows(model),"refresh failure fails instead of exporting stale data")
 root.Folder.UpdateOk = True : a.Props.Fail = True
 MustFail(Sub() NativeWeldmentRows(model),"property read failure is not swallowed")
 a.Props.Fail = False : model.Weldment = False
 MustFail(Sub() NativeWeldmentRows(model),"non-weldment is not guessed from its bounding box")
 model.Weldment = True
 Dim cycle As New Feature("loop","SubWeldFolder") : cycle.Child = cycle : root.Child = cycle
 Check(NativeWeldmentRows(model).Count = 0,"seen folders terminate cyclic traversal")
 Dim folder = "${dir}" & "\\"
 Dim filename = NativeWeldmentFileName("C:\\frame.SLDPRT",folder)
 IO.File.WriteAllText(folder & filename,"original")
 Dim filename2 = NativeWeldmentFileName("C:\\frame.SLDPRT",folder)
 Check(filename <> filename2,"repeat exports do not intentionally replace existing output")
 IO.Directory.CreateDirectory(folder & filename2)
 Check(NativeWeldmentFileName("C:\\frame.SLDPRT",folder) <> filename2,"occupied folder names also avoided")
 Check(IO.File.ReadAllText(folder & filename) = "original","original workbook untouched")
 Console.WriteLine("Native weldment collection, quantities, exclusions, aliases, units, failures and output-name checks passed.")
End Sub
End Module
Public Class Body
 Public Name As String, Visible As Boolean
End Class
Public Class Props
 Public Values As New Dictionary(Of String,String)(StringComparer.OrdinalIgnoreCase)
 Public Reads As Integer, Fail As Boolean
 Public Function GetNames() As Object
  Return New List(Of String)(Values.Keys).ToArray()
 End Function
 Public Function Get6(name As String, cached As Boolean, ByRef raw As String, ByRef resolved As String, ByRef wasResolved As Boolean, ByRef linked As Boolean) As Integer
  If cached Or Fail Then Throw New Exception("Fresh property read required")
  Reads += 1 : raw = "raw:" & name : resolved = Values(name) : wasResolved = True : Return 2
 End Function
End Class
Public Class Folder
 Public Bodies As New List(Of Body)
 Public CountOverride As Integer, Updates As Integer
 Public Automatic As Boolean = True, UpdateOk As Boolean = True, ReturnEmpty As Boolean
 Public Function GetAutomaticCutList() As Boolean
  Return Automatic
 End Function
 Public Function UpdateCutList() As Boolean
  Updates += 1 : Return UpdateOk
 End Function
 Public Function GetBodyCount() As Integer
  Return CountOverride
 End Function
 Public Function GetBodies() As Object
  If ReturnEmpty Then Return Nothing
  Return Bodies.ToArray()
 End Function
End Class
Public Class Feature
 Public Name As String, Kind As String, ExcludeFromCutList As Boolean
 Public Folder As New Folder, Props As New Props
 Public Child As Feature, NextSub As Feature, NextTop As Feature
 Public Sub New(n As String,k As String)
  Name = n : Kind = k
 End Sub
 Public Function GetTypeName2() As String
  Return Kind
 End Function
 Public Function GetSpecificFeature2() As Object
  Return Folder
 End Function
 Public Function GetFirstSubFeature() As Object
  Return Child
 End Function
 Public Function GetNextSubFeature() As Object
  Return NextSub
 End Function
 Public Function GetNextFeature() As Object
  Return NextTop
 End Function
 Public ReadOnly Property CustomPropertyManager As Object
  Get
   Return Props
  End Get
 End Property
End Class
Public Class Config
 Public Name As String = "Active"
End Class
Public Class ConfigManager
 Public ActiveConfiguration As New Config
End Class
Public Class Model
 Public FirstFeature As Feature, ConfigurationManager As New ConfigManager
 Public Weldment As Boolean = True
 Public Function IsWeldment() As Boolean
  Return Weldment
 End Function
 Public Function GetUserUnit(kind As Integer) As Object
  If kind <> 0 Then Throw New Exception("length units required")
  Return New Units
 End Function
End Class
Public Class Units
 Public Scale As Double = 0.001
 Public Function ConvertToSystemValue(value As String, ByRef result As Double) As Boolean
  Dim number As Double
  If Not Double.TryParse(value.Replace(",","."),Globalization.NumberStyles.Float,Globalization.CultureInfo.InvariantCulture,number) Then Return False
  result = number * Scale : Return True
 End Function
End Class
`;
fs.writeFileSync(input, vb);
function run(file, args) {
  const result = spawnSync(file, args, { windowsHide: true, encoding: "utf8", timeout: 60000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout.trim();
}
run(path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "vbc.exe"), ["/nologo", "/codepage:65001", "/target:exe", "/out:" + output, input]);
console.log(run(output, []));
console.log("Fixtures retained at " + dir);
