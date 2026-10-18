<p align="center">
  <img src="assets/icons/daymark-icon.svg" width="96" alt="Daymark icon">
</p>

<h1 align="center">Daymark</h1>

<p align="center">
  A private, offline to-do list with a due-date calendar and automatic daily JSON backups.
</p>

## What is Daymark?

Daymark is a lightweight task manager that runs locally in Google Chrome or Microsoft Edge. It does not need an account, server, database, subscription, or internet connection.

Your tasks stay on your device. Each user receives a separate, empty task list because browser data and backup folders are not included with the app.

## Features

- Add, edit, complete, reopen, and delete tasks.
- Add notes, due dates, and Low, Medium, or High priorities.
- Search and filter tasks by All, Active, Completed, Today, or Overdue.
- Sort by creation time, due date, or priority.
- View tasks in a monthly calendar.
- Calendar colours show completion progress:

  | Colour | Meaning |
  | --- | --- |
  | Red | No tasks for that date are completed. |
  | Yellow | At least one task is completed, but others remain. |
  | Green | Every task for that date is completed. |

- Save changes immediately in browser `localStorage`.
- Optionally maintain one complete JSON backup per day.
- Import and export JSON backups.
- Work entirely offline after downloading the folder.

## Quick start on Windows

1. Download and extract the complete Daymark folder. Do not run it from inside the ZIP file.
2. Double-click **`Create Desktop Shortcut.cmd`** once.
3. A **Daymark** shortcut will appear on the Windows Desktop.
4. Double-click the desktop shortcut whenever you want to use Daymark.

The shortcut opens Daymark in its own Chrome window. If Chrome is unavailable, the setup will use Microsoft Edge.

### Open without creating a shortcut

Double-click **`index.html`**, then choose Chrome or Edge if Windows asks which browser to use.

## Set up daily backups

1. Open Daymark.
2. Select **Choose backup folder**.
3. Choose or create a folder outside the Daymark application folder.
4. Give Chrome read-and-write permission when requested.

Daymark then updates a file such as:

```text
daymark-record-2026-10-18.json
```

The file contains the complete current task list. Changes made on the same day overwrite that day's snapshot; the next day receives a new file.

When folder permission needs to be restored, press **Enable auto-backup**. The button changes to **Auto-backup enabled** after access is granted. Choose **Allow on every visit** if Chrome offers that option. Chrome may ask again after browser data is cleared, the folder is moved, another Chrome profile is used, or permission is revoked.

## Restore a backup

1. Open Daymark.
2. Select **Import JSON**.
3. Choose a `daymark-record-YYYY-MM-DD.json` file.
4. Confirm the import.

Importing replaces the current task list. If a backup folder is connected, the imported list is also written as today's dated record.

## Privacy and sharing

- Daymark does not send tasks to a server or cloud service.
- Browser data stays in that user's browser profile.
- JSON records stay in the folder selected by that user.
- This repository excludes dated JSON records, so personal tasks are not uploaded accidentally.
- When sharing Daymark, send only the clean application folder—not your separate backup folder.

## Moving the application

Keep the Daymark folder in the same location after creating the desktop shortcut. If you move or rename it:

1. Delete the old desktop shortcut.
2. Run **`Create Desktop Shortcut.cmd`** again.

Opening the app from a different location may also make Chrome treat it as a different local page. Export important tasks before moving it.

## Troubleshooting

### The backup folder needs permission again

Press **Enable auto-backup** and approve access. The control changes to **Auto-backup enabled** when daily backups are active. Choose **Allow on every visit** if Chrome displays that choice. This permission is controlled by Chrome and cannot be bypassed by a normal web page.

### The desktop shortcut does not open

Confirm that Chrome or Edge is installed, then run **`Create Desktop Shortcut.cmd`** again.

### My old tasks are missing after moving the folder

Return the folder to its previous location or import your most recent JSON backup.

### Windows warns about the shortcut creator

Only continue if you downloaded this project from a source you trust. The script only finds Chrome or Edge and creates a local Windows shortcut.

## Project structure

```text
Daymark/
├── index.html
├── README.md
├── Create Desktop Shortcut.cmd
├── assets/
│   ├── app.js
│   ├── styles.css
│   └── icons/
│       ├── daymark-icon.ico
│       └── daymark-icon.svg
└── scripts/
    └── Create Desktop Shortcut.ps1
```

Daymark uses plain HTML, CSS, and JavaScript and has no external runtime dependencies.
