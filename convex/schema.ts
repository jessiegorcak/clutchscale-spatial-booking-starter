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
  // Restaurant overhead floor-plan booking
  floorPlans: {
    venueId: "string",
    venueName: "string",
    planJson: "string", // serialized FloorPlan (tables, walls, areas, trace background, references)
    source: "string",
    updatedAt: "number",
  },
  tableReservations: {
    code: "string",
    venueId: "string",
    tableIds: "string[]",
    date: "string",
    time: "string",
    durationMin: "number",
    guests: "number",
    guestName: "string",
    guestEmail: "string",
    status: "string",
  },
  tableHolds: {
    venueId: "string",
    tableIds: "string[]",
    date: "string",
    time: "string",
    sessionId: "string",
    expiresAt: "number",
  },
};
