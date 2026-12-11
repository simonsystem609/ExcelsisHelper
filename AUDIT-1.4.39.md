# Excelsis Helper 1.4.39 release audit

## Source and build

The corresponding-source archive contains 204 files and expands to 5,800,392
bytes. Every file was compared with the source used for the public build. The
project is GPL-3.0-only. The archive includes readable VBA, native C# sources, a
deterministic native build script, dependency locks and third-party notices.
Electron and Chromium notices and the retained NSIS and Elevate notices are
included. The independently authored SOLIDWORKS preview extractor remains read-only.

The public build pins Electron 42.11.18, electron-builder 27.0.0-alpha.17 and
the previously audited NSIS 1.2.1 bundle. Both full and production lockfile
audits reported zero findings. No npm runtime dependencies are bundled. The
independent developer renderer fixture is outside the main lockfile audit.

Both native utilities were built twice with identical results using signed
Microsoft compiler and Dassault interop inputs. The build used the included
C# source. The installer contains no vendor assemblies, configured ERP
destination or deployment profile.

## Independent checks

- The complete offline test suite passed, including synthetic ERP queue tests,
  guarded GLB export tests and macro deployment checks. All nine SWPs yield
  executable VBA that matches the readable source. Their module and project
  cache bytes match previously reviewed project-owned macro caches.
- All 81 extracted installer files match the build output. Forty authored
  ASAR files, 46 external source files, all nine Electron fuse settings and the
  embedded ASAR integrity hash passed independent checks.
- The encoding-aware privacy scan covered 336 files and reported zero findings.
  The Hungarian locale matched the exact upstream Electron asset. The final
  source, extracted ASAR and reachable Git history passed secret scans.

ClamAV 1.5.5 with signature database 28208 reported
`Win.Packed.Mikey-9859688-0` on the installer. The same signature was reproduced
on the untouched `electron.exe` from Electron's checksum-verified 42.11.18
archive and on the earlier immutable Helper 1.4.37 installer. All Electron
executable code sections matched that upstream copy.
The only changed data were the expected fuse bytes and icon, version and ASAR
integrity resources. The observed signature is treated as a match inherited
from the pinned upstream binary. The signatures and scan protections stayed
enabled, and the original assets and scan copies were verified byte-for-byte.

The installer and macros are unsigned. Public installation, upgrade, live ERP
queue processing and live SOLIDWORKS work were outside the offline verification.

## Release assets

| Asset | Bytes | SHA-256 |
| --- | ---: | --- |
| `ExcelsisHelper-1.4.39-Setup.exe` | 95,060,261 | `F9554B0299ADDD1F5D96929F497957CC88B9B3F0F7F4AB0E630B374E2C0824D1` |
| `ExcelsisHelper-1.4.39-Setup.exe.blockmap` | 47,276 | `3F239E31BF8BC593300D0220C829A2692C51D3B4F87EFC7A0E3A341D44DA4761` |
| `ExcelsisHelper-1.4.39-source.zip` | 1,858,770 | `473EC36084ADB344292B149A75BEF059F165D996D95B17CCA07A1528122783AE` |

The release checksum file lists all three assets.
