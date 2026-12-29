# ClutchScale 3D Spatial Booking Starter

Production Next.js 15 + React Three Fiber + Postgres / Convex starter template for interactive 3D floor-plan reservations.

## Capabilities
- **Interactive 3D Top-Down Floor Plan** with hover zone highlighting, live capacity & minimum spend badges.
- **Smooth Eye-Level Camera Fly-In** when clicking any zone, with `< Back to the layout` return.
- **Dark-Mode Reservation Modal** with guest count, date picker, real zone availability slots, confirmation code, `.ics` calendar download & Google Calendar link.
- **Spatial Admin Console** to edit zones, capacity, hours, active state, and view bookings.
- **5 Industry Presets** out of the box: Restaurants, Event Venues, Performance Gyms, Executive Offices, and Real Estate Tours.
- **Mobile-Ready & Reduced-Motion / No-WebGL Fallback** accessible 2D layout.

## Restaurant Overhead Table Booking (`/demo/restaurant`, also `/restaurant`)
- **Overhead floor plan** with a **2.5D isometric** view and a **true top-down** toggle. Every table shows its label, seat count, shape (round, square, rect, booth, bar stool) and chairs.
- **Live availability colours** for the chosen date, time and party size: available (green), held (amber), booked (red), joinable (blue) and grey when the table does not fit the party.
- **Booking flow:** tap a table, pick a live seating time (30-minute slots, configurable turn time, default 90 minutes), enter details, confirm. The table is held for 8 minutes while the guest completes the form. Conflicts, overlapping turns and party-size mismatches are blocked on the server. Tables in the same join group can be combined for larger parties.
- **Confirmation** with code, `.ics` download and Google Calendar link (same builders as the zone booking).
- **Admin floor-plan editor:** drag and drop tables, draw walls (wall, window, door, opening) and areas (dining, patio, bar, window, private room, kitchen, entrance), set seats and min/max party size, rotation, size, join group and bookable state, upload a floor-plan image as a trace background with opacity and scale, undo, export/import JSON, and save per venue (`/api/floor-plan`).
- **Import your space wizard** (agency staff and self-serve customers):
  1. **Phone LiDAR scan:** RoomPlan JSON, GLB, OBJ, and USDZ (when it contains RoomPlan JSON or a text USDA layer). Scale, walls, doors, windows and tables are derived automatically, with an iPhone Pro how-to.
  2. **Floor-plan upload (PDF or image):** PDF page 1 is rendered in the browser, scale is set by marking two points with a known distance (metres or feet), the image becomes the trace background, and assisted detection drafts walls and tables. If `OPENAI_API_KEY`, `XAI_API_KEY` or `ANTHROPIC_API_KEY` is set, `/api/floor-detect` uses that vision model; otherwise a local detection pass runs, and if it is not confident you trace manually.
  3. **Photos / video:** stored as reference media on the venue; a rough draft is offered where detection finds structure, otherwise reference only.
  4. **Templates:** 40-seat bistro, bar & patio, café, fine dining, event hall.
  Every path ends in the drag-and-drop editor.
- **API:** `GET/PUT /api/floor-plan?venue=`, `GET/POST/DELETE /api/table-reservations`, `POST/DELETE /api/table-holds`, `GET/POST /api/floor-detect`. The demo uses an in-memory per-venue store; `db/schema.sql` and `convex/schema.ts` include tables for persistent storage.
- **Tests:** `bun test tests/`.

## Quick Start
```bash
npm install
npm run dev
```

## Database Options
- **Postgres (Railway / Neon / Supabase):** apply `db/schema.sql` and set `DATABASE_URL`.
- **Convex (Real-Time):** see `convex/schema.ts` and run `npx convex dev`.

Built by **ClutchScale (1532516 B.C. LTD.)** — Suite 200 – 100 Park Royal South, West Vancouver, BC V7T 1A2.
