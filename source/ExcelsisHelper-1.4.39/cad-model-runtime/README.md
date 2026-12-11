# CAD Model Export Runtime

The installed Helper copies these starter files to
`Documents\Excelsis Helper\CAD Model Export`. This folder is separate from
`Macros`. Helper loads its JavaScript workflow from there for each CAD export,
then runs `export-active-glb.vbs` and `capture-sw-assembly-geometry.exe` from
the same folder. Existing files are never replaced automatically.

Edit only while no CAD export is running. Helper checks that runtime files stay
unchanged during an export and withholds delivery if they change. A bad or
missing file fails the export; it never falls back silently to a different
version. Restarting Helper is not required for JavaScript edits.

Each export creates the configured CAD model drop folder, any missing parent
folders and its `.staging` subfolder before contacting SOLIDWORKS. This also
initializes the default local ERP inbox on a fresh Windows profile. Existing
files are preserved. An unavailable drive/share, permission failure or file in
place of a directory still stops the export at the configured path; no alternate
destination is chosen.

## Save API Compatibility Retries

The current IModelDoc2.SaveAs3 path stays first. A failed save can retry, once
each, IModelDocExtension.SaveAs3, SaveAs2, SaveAs, and IModelDoc2.SaveAs4.
Each call uses the same silent GLB export options, with no reference renaming,
document activation, rebuild, add-in loading or preference changes. Before
retrying, the source path, configuration, update stamp, disk identity, active
document and empty selection must still match. A successful export pins its
post-save update stamp as before, since native export may advance that stamp.

Cancellation, read-only/lock/access failures and other explicit terminal save
conditions stop retries. Any partial target is moved to an unused sibling
`.failed-<attempt>-<slot>.glb` before another method is called. Existing or locked
files are never overwritten/deleted; preservation failures stop the export.
All methods share the existing five-minute native-export timeout. A nonempty
file alone is not delivery approval: normal geometry repair/validation still
runs. Every attempted method reports its save status, warning/COM codes and
duration in the Helper log, including failed exports. A listed GLB menu entry
does not prove a particular API succeeds; real-PC verification remains required.

Save-return diagnostics use numeric `0`/`1`, independent of the COM Boolean
variant type. The parser also accepts earlier `True`/`False` and `-1` values.
On a native failure, malformed optional diagnostics are logged separately with
bounded attempt records; they never replace the actual save error. A malformed
success result still stops delivery, and all source/geometry gates remain.

For saved assemblies on SOLIDWORKS revision 33.2.0 only, the exact observed
failure sequence (legacy status 256, then four status-0/COM-13 failures) enables
a sixth route. It invokes Save As command 620 while a scoped FileSaveAsNotify2
handler supplies the unused staging GLB filename and handles the notification
without the file picker. Saved/rebuild/sketch preconditions and event-time
source/configuration/stamp/selection/disk/target guards must pass. Event hooks
are disconnected after the call; no filename on a rejected event means no save.
Other revisions, parts, different failures and normal successful APIs retain
their existing routes. No native document save or forced rebuild is requested.

Source-verification flags are emitted as literal True/False strings instead of
locale-dependent CStr(Boolean), keeping the strict parser contract on Hungarian
Windows too. The other-PC handoff reports a complete Alt+C acceptance on 33.2.0;
integration here was checked offline, without contacting SOLIDWORKS. Geometry,
mirror repair, source ownership, validation and JSON-last delivery are unchanged.

These files execute with your Windows account's permissions. Only put trusted
code in this folder. Keep a backup before replacing any file. The C# source
for the capture executable is under `scripts` in the corresponding source;
compile and replace the executable here when changing that component.

Build the capture executable as a console-subsystem program. Helper launches it
with hidden, piped standard handles; `/target:winexe` breaks that protocol.

~~~powershell
$csc = 'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
$api = 'C:\Program Files\SOLIDWORKS Corp\SOLIDWORKS\api\redist'
& $csc /nologo /target:exe /optimize+ `
  '/out:cad-model-runtime\capture-sw-assembly-geometry.exe' `
  /r:System.Web.Extensions.dll `
  "/link:$api\SolidWorks.Interop.sldworks.dll" `
  "/link:$api\SolidWorks.Interop.swconst.dll" `
  scripts\capture-sw-assembly-geometry.cs scripts\capture-sw-assembly-session.cs `
  scripts\capture-sw-assembly-cache.cs
node tools\test-cad-model-session.cjs
~~~

Assembly capture pins the exported document's path, configuration, and update
stamp before it reports that switching models is safe. Keep that assembly and
its components open and unchanged until capture ends. Work Logger pauses during
the capture rather than assigning time to a stale document snapshot.

Part exports also identify the source by path, configuration and update stamp.
Every multibody part is captured body by body, including all visible solid and
surface bodies, without activating, rebuilding, saving or closing the CAD
document. A valid native single-body export is retained; an invalid one uses the
same body-capture fallback. During body capture the log reports when switching
models is safe; keep the target part open and unchanged until capture ends.

Each captured body becomes a separate named mesh in the GLB. Its native-meter
positions and normals are checked against the body's exact XYZ and diagonal
support extents. Body colors are used where available, otherwise neutral gray;
face-specific appearances and textures are not captured by this fallback.
Hidden bodies are excluded. Wire/graphics-only bodies, incomplete tessellation,
changed source identities or captures above the bounded geometry limits fail
without delivery; missing bodies are never silently dropped.

Delivery checks the actual binary buffer, accessor ranges, indices and usable
triangles in the active scene, not just the GLB header. Draco-compressed geometry
has structural checks only, not a full decoder. Invalid native part staging
files are preserved beside the repaired local stage as `.native.glb`. Existing
ERP exports are not repaired, replaced or deleted automatically.

After empty-mesh rebuilding, unused zero-length buffer views are removed with
their indices remapped. Referenced empty records and unknown extension
references still fail closed. This cleanup changes JSON bookkeeping only;
the complete binary geometry chunk is preserved byte for byte.

The capture session keeps a bounded, per-occurrence geometry cache (64 MiB
including conservative metadata estimates). Repeated bounds, exact metrics and
tessellations reuse successful results; shape/support upgrades request only
missing metrics. Every command still verifies the pinned document and every
component pose before cache lookup. Nothing is reused between exports. The
Helper timing report includes cache hits/misses after a successful session.

## Mesh Ownership Recovery

Mesh matching respects a uniquely identified assembly ancestor, so nearby or
coincident copies in a different assembly branch cannot steal that child's
identity. Parent ownership still requires both filename/occurrence evidence and
the existing transform tolerance; nearest-position guessing is not used.

For an unnamed mesh colliding with multiple parts at an identical pose, the
workflow requests native visibility and body counts only for those candidates.
It accepts a remaining owner only when all visible candidates are single-body,
their poses coincide tightly, the other occurrences have unique named mesh
claims, and exactly one mesh and one source occurrence remain unclaimed.
Missing facts, hidden contradictions, multibody ambiguity or multiple possible
assignments keep delivery blocked. Recovered nodes must be rebuilt from native
source tessellation and pass the existing geometry/scene audits before delivery.

The native check uses the specific suppression state and IsHidden(false), not
IsSuppressed(), which also reports true for lightweight components. Hidden
ancestors are respected without resolving, activating, rebuilding or saving
documents. The additional native owners command requires the matching capture
executable; update it together with the workflow, mirror and capture scripts.

If matching remains unresolved, a no-overwrite `.glb.matching.json` diagnostic is
written beside the pending GLB in `.staging`. It preserves the inventory,
candidate/claimed node identities, repair report and owner-query errors. These
files contain source paths: keep them private. The original stage and delivered
ERP models are not replaced or deleted by this recovery.
