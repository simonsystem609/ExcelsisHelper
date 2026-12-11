# Excelsis Helper: ERP file links

## Setup

1. In Helper 1.4.39 or later, open **Settings > ERP File Links**.
2. Set **ERP file links inbox** to the existing `imports\filelinks\inbox`
   directory on the mapped `Y:` share, alongside the ERP's other imports.
   Use `Y:\<ERP folder>\imports\filelinks\inbox` or its equivalent UNC path.
   This is independent of the CAD model and worklog destinations. The installer
   has no destination or user preset.
3. Click **Load ERP users**, select your ERP user, and save settings. The
   list comes from the ERP-published `users.json` next to the `inbox` folder.
   It contains visible user IDs and names, not credentials. It is not a login.
4. In **Recent SOLIDWORKS Documents** or **Doc Search**, right-click an existing
   document on `Y:` and choose **Link file to ERP**. A matching UNC path works
   too. Helper reports *queued*, not *imported*. It never copies, opens, saves,
   or changes the source file.

## ERP integration

Reuse the existing **File Links** (Fájl linkek / `file-links`) inbox scanner.
Helper uses the existing File Links inbox contract.
The scanner creates the list entry using the basename of the linked file. It
does not attach it to a project or ingest its contents.

Helper writes a UTF-8 JSON sidecar as `link-<32 lowercase hex digits>.tmp`,
flushes it, then renames it to `link-<same digits>.json` in the same folder.
Only the final `.json` is ready to consume. Example with synthetic values:

```json
{
  "format": "example-file-link",
  "version": 1,
  "operationId": "0123456789abcdef0123456789abcdef",
  "userId": "example-user-id",
  "paths": ["\\\\example-server\\Engineering\\Projects\\Bracket.SLDPRT"]
}
```

- `format` is the format in the ERP's `users.json` without the `-users` suffix.
- `operationId` is the exact ID in the sidecar filename, without `link-` or `.json`.
- `userId` must still be a visible ERP user at import time. The share's ACLs
  establish trust in the submitter; this ID is only attribution.
- `paths` contains one canonical UNC file path. The ERP must validate it
  against its own approved share root, check file existence and realpath,
  and apply its existing authentication and system-folder exclusions.
  Do not treat the sidecar as a browser credential or an arbitrary file URL.

The existing importer handles duplicate active links and operation replays.
Look in **File Links**, or check `results/link-<operationId>.json`; accepted and
rejected submissions are retained in `processed` and `failed` respectively.
A stopped ERP host leaves the ready file in the queue until it starts.
Ignore abandoned `.tmp` files. For automated tests use an isolated inbox,
synthetic visible users, and disposable sources, not the live queue.
