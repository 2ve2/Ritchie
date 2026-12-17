# 005 — Booking: tasks

Each task is one GitHub Issue and one PR, merged before the next starts.

## T1 — Booking engine

- **Issue:** #62
- **Branch:** `feat/005-booking-engine`
- **Covers:** FR-1 (data), FR-2, FR-3, FR-5, FR-6 (logic), FR-7, NFR-1, AC-3, AC-4, AC-8

Migration `0006_booking`, booking settings in the shared schema, `freeTimes`, `BookingProvider` and `LocalCalendar` with the advisory lock, booking events.

## T2 — The assistant books

- **Issue:** #63
- **Branch:** `feat/005-assistant-books`
- **Depends on:** T1
- **Covers:** FR-4, FR-6, FR-8, NFR-3, NFR-4, AC-2, AC-5, AC-7 (logic)

Gemini function calling, tool handlers, prompt rules and dates, upcoming bookings in the prompt, handoff when booking is unavailable.

## T3 — Bookings API

- **Issue:** #64
- **Branch:** `feat/005-bookings-api`
- **Depends on:** T1
- **Covers:** FR-1, FR-9, FR-10, FR-12, FR-13, AC-6, AC-9

Settings fields, list and cancel routes, the cancellation WhatsApp message, home and owner counts.

## T4 — Bookings pages

- **Issue:** #65
- **Branch:** `feat/005-bookings-pages`
- **Depends on:** T2, T3
- **Covers:** FR-1, FR-9, FR-10, FR-11, FR-12, FR-13, AC-1 to AC-9

Booking settings card, Bookings page, nav item, live updates and notifications, home card, owner column, design pass, real-phone check.
