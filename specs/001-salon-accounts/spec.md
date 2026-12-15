# 001 — Salon accounts and login

- **Status:** Approved
- **Owner approval:** 2026-12-16 (PR #23)
- **Depends on:** 000

## Problem

Nobody can log in. The platform owner needs to create salons, decide what each one may use, and cut them off when their subscription ends. Salon owners need to log in to their own dashboard. Every later feature (WhatsApp, the assistant, booking) hangs off a salon and its limits.

## Goals

- The platform owner logs in and manages salons: create, edit, suspend, reset password.
- Each salon has a subscription end date, enabled features, and monthly limits.
- A salon owner logs in to their salon's dashboard while the salon is active, and can change their password.
- An expired or suspended salon is locked out completely.

## Non-goals

- Enforcing feature flags and monthly limits. They are stored and shown here; WhatsApp and assistant specs enforce them.
- Usage counters, analytics, billing, payment gateway.
- Salon staff accounts, more than one platform owner, self-signup, "forgot password" by SMS or email.
- Real dashboard screens beyond what is listed here.

## Users and scenarios

- **Platform owner, first run:** runs one command on the server, picks a username and password, then logs in at `/login`.
- **Platform owner, new salon:** opens Salons → New, enters the salon name, the salon owner's username and starting password, the subscription end date, enabled features, and limits. Gives the username and password to the salon owner.
- **Salon owner:** logs in at the same `/login`, lands on the salon home showing the salon name, subscription end date, enabled features, and limits. Changes their password from Settings.
- **Subscription ends / owner suspends:** the salon owner is logged out on their next request and cannot log in; the login page says the account is inactive and to contact the platform.
- **Forgotten password:** the platform owner sets a new one from the salon's page.

## Requirements

### Functional

- **FR-1 Owner bootstrap.** `bun run owner:create` asks for a username and password and creates the platform owner. It refuses if a platform owner already exists.
- **FR-2 Login.** One login page for both roles, by username and password. Usernames are case-insensitive and unique across the platform. Wrong username and wrong password give the same message.
- **FR-3 Sessions.** Logging in sets an HTTP-only session cookie valid for 30 days. Logout ends the session. Changing or resetting a password ends that user's other sessions.
- **FR-4 Roles.** Platform owner sees only owner pages; salon owner sees only their own salon. The API checks the role and salon on every request, not just the web app.
- **FR-5 Salons.** The platform owner can list, create, view, and edit salons: name, salon owner username, subscription end date, features, monthly message limit, monthly conversation limit.
- **FR-6 Features.** Per-salon switches: **booking**, **reminders**, **knowledge files**. The assistant's replies are always on for an active salon.
- **FR-7 Limits.** Monthly message limit and monthly conversation limit, each a whole number or "unlimited".
- **FR-8 Suspend.** The platform owner can suspend and reactivate a salon at any time, independent of the subscription date.
- **FR-9 Lockout.** A salon is **active** when it is not suspended and its subscription has not ended. An inactive salon's owner cannot log in, and existing sessions stop working on the next request.
- **FR-10 Passwords.** A salon owner can change their password (current password required). The platform owner can set a new password for any salon owner.
- **FR-11 Time.** Dates are stored as exact instants (UTC). The platform shows and interprets dates in one fixed zone, Asia/Riyadh (UTC+3, no daylight saving). A subscription "ending on 2027-01-31" ends at 23:59:59 Riyadh time that day.

### Non-functional

- **NFR-1 Passwords** are hashed with Argon2id (`Bun.password`); minimum 8 characters.
- **NFR-2 Brute force.** After 5 failed logins for a username within 15 minutes, further attempts for it are refused for 15 minutes.
- **NFR-3 Neon budget (000 NFR-6).** Session checks query the database only when a request arrives; no background jobs or timers expire sessions or subscriptions. Expiry is checked at request time.

## Acceptance criteria

- **AC-1** `bun run owner:create` creates the owner once; a second run refuses.
- **AC-2** The owner logs in, creates a salon, and the salon owner can log in with the given credentials and sees their salon's details.
- **AC-3** A salon owner calling an owner API route, or another salon's data, gets `403`.
- **AC-4** Setting a salon's subscription end date to yesterday, or suspending it, makes its owner's next request fail with `401` and the login page show the inactive message.
- **AC-5** After a password change or reset, the old password fails and other sessions are logged out.
- **AC-6** Five wrong passwords lock the username for 15 minutes.
- **AC-7** No password or password hash appears in any API response or log line.

## Open questions

None.

## Decisions

- 2026-12-16 — Login by username + password, for both the platform owner and salon owners.
- 2026-12-16 — Platform owner controls per salon: feature switches, monthly message limit, monthly conversation limit, manual suspend.
- 2026-12-16 — When a subscription ends, everything stops: no assistant and no login.
- 2026-12-16 — Platform owner account created by one command on first run; one platform owner.
- 2026-12-16 — Salon owners change their own password; the platform owner can reset it.
- 2026-12-16 — One fixed time zone for the whole platform ("fixed, not confusing, works for everyone"): Asia/Riyadh, which has no daylight saving. Stored in UTC.
