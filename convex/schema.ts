// Optional Convex real-time schema for live multi-user seat locking
// Run `npx convex dev` if using Convex instead of Postgres.
export const CONVEX_SPATIAL_SCHEMA_DOC = {
  tables: {
    zones: {
      venueKey: "string",
      name: "string",
      capacityMin: "number",
      capacityMax: "number",
      openHour: "number",
      closeHour: "number",
      active: "boolean",
    },
    bookings: {
      code: "string",
      zoneId: "string",
      date: "string",
      time: "string",
      guests: "number",
      guestName: "string",
      guestEmail: "string",
      notes: "string",
    },
  },
};
