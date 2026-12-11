# Excelsis Helper 1.4.39

Excelsis Helper supports SOLIDWORKS workflows on Windows.

- Recent Documents and Doc Search rank direct filename and folder matches first.
- Both lists can queue reference-only ERP file links when a compatible inbox and
  user are configured. The installer ships with both fields blank. See the
  [ERP file links guide](docs/tutorial.md).
- The CAM copy macro saves a part to a numbered CAM copy. Both BOM macros add
  localized weldment cut lists and stock plans. DXF export uses evaluated
  geometry, and macro output folders use Unicode-aware opening.
- The CAD model workflow creates the configured inbox when available and uses
  guarded GLB export retries for supported conditions.
- Update Center offers manual app and compatible macro updates. Macro updates
  verify downloads, back up affected files and offer Retry or Later on a lock.

See [build and inspection](docs/BUILDING.md) and [provenance](docs/PROVENANCE.md).
The source includes readable VBA, matching SWP macros and C# for both native
utilities. The build needs separately installed SOLIDWORKS interop assemblies.
The universal installer ships without an external settings file or deployment
catalogue. The installer and macros are unsigned.
