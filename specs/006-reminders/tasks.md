# 006 — Reminders: tasks

Each task is one GitHub Issue and one PR, merged before the next starts.

## T1 — Reminder scheduler

- **Issue:** #71
- **Branch:** `feat/006-reminder-scheduler`
- **Covers:** FR-1 (data, API), FR-2 to FR-8, NFR-1 to NFR-3, AC-1 to AC-6 (logic)

Migration `0008_reminders`, settings in the shared schema and API, `reminded` on bookings, `/me` permission, the `Reminders` scheduler wired to the calendar and settings, the fixed message.

## T2 — Reminder settings and marks

- **Issue:** #72
- **Branch:** `feat/006-reminder-pages`
- **Depends on:** T1
- **Covers:** FR-1, FR-9, AC-1, AC-5, AC-7

Settings card on the Assistant page, "تم التذكير" on the Bookings page, design pass, real-phone check.
