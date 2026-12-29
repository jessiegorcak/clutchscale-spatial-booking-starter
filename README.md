# ClutchScale 3D Spatial Booking Starter

Production Next.js 15 + React Three Fiber + Postgres / Convex starter template for interactive 3D floor-plan reservations.

## Capabilities
- **Interactive 3D Top-Down Floor Plan** with hover zone highlighting, live capacity & minimum spend badges.
- **Smooth Eye-Level Camera Fly-In** when clicking any zone, with `< Back to the layout` return.
- **Dark-Mode Reservation Modal** with guest count, date picker, real zone availability slots, confirmation code, `.ics` calendar download & Google Calendar link.
- **Spatial Admin Console** to edit zones, capacity, hours, active state, and view bookings.
- **5 Industry Presets** out of the box: Restaurants, Event Venues, Performance Gyms, Executive Offices, and Real Estate Tours.
- **Mobile-Ready & Reduced-Motion / No-WebGL Fallback** accessible 2D layout.

## Quick Start
```bash
npm install
npm run dev
```

## Database Options
- **Postgres (Railway / Neon / Supabase):** apply `db/schema.sql` and set `DATABASE_URL`.
- **Convex (Real-Time):** see `convex/schema.ts` and run `npx convex dev`.

Built by **ClutchScale (1532516 B.C. LTD.)** — Suite 200 – 100 Park Royal South, West Vancouver, BC V7T 1A2.
