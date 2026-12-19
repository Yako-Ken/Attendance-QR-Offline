# Attendance QR — Offline-first QR attendance PWA

A privacy-first attendance system for university lectures. Students carry a
rotating QR pass on their own phones; the teaching assistant records
attendance by scanning it. Everything runs in the browser: no backend, no
accounts, and **no network calls at runtime** — all data stays on each device
and the service worker precaches the whole app shell, so the full workflow
keeps working with the network disabled.

## How it is used

### Students (once, before the first lecture)

1. Open the app on your phone and install it if prompted (or just keep the tab).
2. In **Student** mode, enter your full name, university ID, and academic year.
   This profile is stored on your own device only — it never leaves the phone
   except as the QR pass you choose to show.
3. Your pass is a QR code that reissues itself every 5 seconds, so a screenshot
   taken minutes ago no longer scans.

### Teaching assistant (each lecture)

1. In **Attendance** mode, start a session for the section.
2. Optionally attach a **Roster**: import a CSV file (in Excel: *Save As →
   CSV UTF-8*) with `Full Name, Student ID, Academic Year` columns — English or
   Arabic headers are recognized. The roster is saved on the TA device only.
3. Scan each student's pass as they arrive. Duplicates are rejected, and a
   second student showing the same device is flagged for your decision instead
   of being silently recorded.
4. A student with no phone, camera, or battery can be recorded with
   **Add manually**.
5. In **Review**, records are listed with present/absent counts. When a roster
   is attached, students on it with no record appear as **Absent**, and
   anyone recorded but not on the roster is flagged.
6. **Export** downloads an `.xlsx` workbook. With a roster attached it includes
   an Absent section. The internal Device ID is never exported.

## Privacy model

- Student profiles live in the browser storage of the student's own device.
- Session records live in the TA device's IndexedDB.
- The Device ID is an installation-level, random identifier used only as a
  duplicate-device heuristic (the same phone recording two different students
  is flagged). It is deliberately excluded from exports.
- Nothing is uploaded anywhere. There is no analytics, no tracking, no server.

## Limitations

- A browser cannot prove physical identity: clearing storage or switching
  browsers creates a new Device ID. The UI says so rather than overclaiming.
- Roster import currently accepts CSV. Native `.xlsx` import is planned.
- Large-lecture self check-in (students scanning a projected code themselves)
  is a planned future direction, not part of the current build.

## Development

Requires Node.js ≥ 20.19.

```bash
npm install
npm run dev        # local development server
npm run verify     # typecheck + lint + tests + production build
npm test           # unit tests (vitest)
npm run qa:e2e     # browser QA harness
```

Production builds are fully bundled (no CDN scripts, fonts, or runtime
network calls) and can be hosted as static files on any static host.
