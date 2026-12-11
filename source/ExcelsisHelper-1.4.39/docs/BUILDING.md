# Reproducible Build and Inspection

## Pinned environment

- Windows 11
- Node.js 24.18.0
- npm 11.16.0
- Electron 42.11.18
- electron-builder 27.0.0-alpha.17 and NSIS bundle 1.2.1
- Exact build dependencies in `package-lock.json`

Interactive setup starts the de-elevated app with `--after-install`. Failed
macro or runtime-settings deployment shows a native warning with Retry and
Later, including instructions to save work and close SOLIDWORKS. A successful
update shows no warning. Silent installation neither launches the app nor
shows this dialog. No process is force-closed to unlock macros.

electron-builder 27 requires Node.js 22.12 or newer.

## Build

From a clean source checkout:

~~~powershell
npm.cmd ci --legacy-peer-deps --ignore-scripts
npm.cmd audit --audit-level=low
npm.cmd audit --omit=dev --audit-level=low
npm.cmd test
npm.cmd run audit:licenses
node --check main.cjs
node --check preload.cjs
node --check automation.js
node --check scripts\doc-search-worker.cjs
node --check scripts\extract-embedded-preview.cjs
npm.cmd run dist -- --win nsis --publish never
~~~

### Native utilities

`scripts/build-cad-utilities.ps1` builds the assembly-date and CAD capture
utilities from the corresponding C# source. Supply a trusted Microsoft Roslyn
compiler and SOLIDWORKS interop directory, and use an empty output directory.

~~~powershell
.\scripts\build-cad-utilities.ps1 -CscPath $compiler -InteropDirectory $interop -OutputDirectory $output
~~~

The native build links the required interop metadata. Keep the two resulting
executables in `scripts` and `cad-model-runtime` respectively for packaging.
Electron and NSIS are fetched from upstream using their published checksums.
The clean install omits the optional Squirrel.Windows peer because the package
uses NSIS exclusively.

Runtime scripts use an exact 18-file resource allowlist, checked by
`tools/test-release-hardening.cjs` and consumed by
`tools/audit-build-correspondence.cjs`. Private iteration helpers are not runtime
resources. The package name is `excelsis-helper`; the installer appId,
productName, explicit user-data directory, and external settings import remain
unchanged. SWPs are scanned as Latin-1 and at both UTF-16 byte alignments.

Do not launch the application merely to inspect a package. The build creates
one universal, preset-free installer:

- dist\Excelsis Helper-Setup-1.4.39.exe
- dist\Excelsis Helper-Setup-1.4.39.exe.blockmap
- dist\win-unpacked\

An optional `ExcelsisHelper-settings.json` beside the setup EXE uses the same
schema as Settings > Import/Export. The installer stages it for first startup;
without that sidecar, generic application defaults remain in effect. The
sidecar is never embedded in the setup EXE.

## Non-launching verification

~~~powershell
Get-FileHash -Algorithm SHA256 '.\dist\Excelsis Helper-Setup-1.4.39.exe'
Get-AuthenticodeSignature '.\dist\Excelsis Helper-Setup-1.4.39.exe'
node -e "import('@electron/asar').then(a => console.log(JSON.parse(a.extractFile('dist/win-unpacked/resources/app.asar','package.json')).version))"
node tools\audit-packaged-runtime.cjs "dist\win-unpacked\Excelsis Helper.exe"
~~~

The packaged-runtime audit verifies all nine Electron fuse slots and recomputes
the embedded SHA-256 hash of the app.asar header. WasmTrapHandlers remains
enabled for its lower compile-time, code-size, and runtime overhead. The
file-protocol privilege fuse is enabled because `BrowserWindow.loadFile()`
loads the packaged renderer from `app.asar`; an isolated packaged smoke test
confirmed that disabling it fails with `ERR_FILE_NOT_FOUND`. CSP, sandboxing,
context isolation, navigation denial, and trusted IPC remain enforced.

The unpacked runtime should contain only en-US.pak and hu.pak under locales.
Hardware acceleration is disabled, and the after-pack hook removes the five
unused GPU runtime files listed in scripts/after-pack.cjs.

The package must retain LICENSE.electron.txt, LICENSES.chromium.html,
resources\LICENSE.txt, resources\THIRD_PARTY_NOTICES.md, and
resources\licenses\.

The NSIS installer is per-machine. It preserves app data on uninstall, launches
only after an interactive install, and does not launch during silent installs.
It presents the project `LICENSE` as its license page. The de-elevated app
performs logged-in-user macro deployment with backups.

Candidates are unsigned unless the distributor supplies a
trusted code-signing certificate. Installer bytes can differ across rebuilds
because PE resources and NSIS output contain build metadata. Reproducibility
means exact source, lockfile, tool versions, upstream checksums, packaged-file
inventory, and recorded artifact hashes, not guaranteed byte-for-byte NSIS
output.
