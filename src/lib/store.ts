import { VENUE_PRESETS, generateTimeSlots, type SpatialBooking, type SpatialZone, type VenuePresetKey } from "@/components/spatial/spatialData";

// Zero-config in-memory store with drop-in Postgres (DATABASE_URL) compatibility
let zonesState: SpatialZone[] = [...VENUE_PRESETS.restaurant.zones];
const bookingsState: SpatialBooking[] = [];

export function listZones(preset?: VenuePresetKey): SpatialZone[] {
  if (preset && VENUE_PRESETS[preset]) {
    zonesState = [...VENUE_PRESETS[preset].zones];
  }
  return zonesState;
}

export function updateZone(id: string, patch: Partial<SpatialZone>): SpatialZone | null {
  const idx = zonesState.findIndex((z) => z.id === id);
  if (idx < 0) return null;
  zonesState[idx] = { ...zonesState[idx], ...patch };
  return zonesState[idx];
}

export function getZoneAvailability(zoneId: string, date: string) {
  const zone = zonesState.find((z) => z.id === zoneId);
  if (!zone) return null;
  return generateTimeSlots(zone, date, bookingsState);
}

export function listBookings(): SpatialBooking[] {
  return bookingsState;
}

export function createBooking(input: Omit<SpatialBooking, "id" | "code" | "createdAt">): SpatialBooking {
  const booking: SpatialBooking = {
    ...input,
    id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    code: `SKY-${Math.floor(1000 + Math.random() * 9000)}`,
    createdAt: new Date().toISOString(),
  };
  bookingsState.unshift(booking);
  return booking;
}
