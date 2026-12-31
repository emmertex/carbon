# Testing Carbon 2.0.0

## Try a copy of a workspace

1. Sync each device on the existing version. Keep devices with pending local work intact. Export a complete JSON backup from Settings → Data. Keep the original file unchanged. An export contains only data present on that device.
2. For an isolated trial, run `npm run trial` in the repository and open `apps/web/out/Carbon-2.0.0.html` in a normal browser window. The file bundles SQLite and the interface. It uses a separate trial database, disables network access and skips service workers and background reminders. Browser support for storage on local files varies. Use the web preview if the browser blocks it.
3. For the normal PWA run `npm run preview:v2` and open http://127.0.0.1:3043 in a fresh browser profile. The port is deliberately separate from development. Stay signed out during import. The preview serves only the web client. Connect only to a disposable v2 server if testing sync.
4. Choose **Backup & import** in the trial, or search Settings for **backup**. Select **Import backup**, choose the JSON file, and check counts and user mapping. Cancel leaves the workspace untouched. Import merges by operation ID. In a synced workspace imported changes can propagate to other devices.
5. **This device** combines mapped users’ tasks, plan and time logs under one local owner. For separate timesheets, use an isolated server with distinct users and map each person individually. **Drop** excludes that person's items and their descendants.
6. Compare a project tree, blocked tasks, due and location alerts, note images, recipe servings, and a known weekly CSV against the original. Reload offline and check that edits persist. The trial cannot confirm native background notifications, device permissions or live sync.

## Upgrade an existing installation

- Before updating, back up the server databases, configuration and attachment storage together using the [self-hosting instructions](self-hosting.md). Retain the old application build. Close old tabs on each device before opening the updated client.
- Upgrade the server before clients. The existing migration process adds the item link table in schema 28. No export/import or sync epoch reset is needed for an in-place update. Keep the same server address, browser origin and account.
- Upgrade one client first. Check sync on the same account, then update the remaining devices. Older clients continue to exchange ordinary operations. Link sync requires v2 on both ends. A v2 client keeps new links pending while connected to a v1 server.
- Verify a task edit on both clients, add a link offline, reconnect, and check that the link appears from both ends. Test location and time alerts on the devices that will deliver them.
- For rollback, stop writes and retain the upgraded data and unsent client work. Restore the matching pre-upgrade server snapshot and client backups in isolation before switching over. A pre-upgrade snapshot lacks newer edits. Do not rely on an older binary to read the upgraded database.
