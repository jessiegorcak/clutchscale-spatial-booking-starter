import { marloweAndVinePlan } from "@/components/restaurant/floorTemplates";
import { cancelReservationInDb, persistHoldToDb, persistPlanToDb, persistReservationToDb, releaseHoldInDb } from "@/lib/floorDb";
import {
  createReservation,
  placeHold,
  validatePlan,
  type FloorPlan,
  type ReservationInput,
  type TableHold,
  type TableReservation,
} from "@/components/restaurant/floorPlan";

// Per-venue in-memory store (single instance). Swap for Postgres/Convex in production;
// the starter repo ships the SQL schema for floor plans, reservations and holds.
type VenueState = { plan: FloorPlan; reservations: TableReservation[]; holds: TableHold[] };

const g = globalThis as unknown as { __csFloorVenues?: Map<string, VenueState> };
const venues: Map<string, VenueState> = g.__csFloorVenues ?? (g.__csFloorVenues = new Map());

function todayIso() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function seedReservations(plan: FloorPlan): TableReservation[] {
  if (plan.venueId !== "marlowe-vine") return [];
  const date = todayIso();
  const byLabel = (l: string) => plan.tables.find((t) => t.label === l)?.id || l;
  const mk = (labels: string[], time: string, guests: number, name: string): TableReservation => ({
    id: "seed_" + labels.join("_") + "_" + time.replace(":", ""),
    code: "MAR-" + (4100 + labels.join("").length * 37 + guests),
    venueId: plan.venueId,
    tableIds: labels.map(byLabel),
    tableLabel: labels.join(" + "),
    date,
    time,
    durationMin: plan.turnMinutes,
    guests,
    guestName: name,
    guestEmail: name.toLowerCase().replace(/[^a-z]/g, ".") + "@example.com",
    notes: "",
    status: "confirmed",
    createdAt: new Date().toISOString(),
  });
  return [
    mk(["W3"], "19:00", 4, "Priya Shah"),
    mk(["T2"], "19:30", 3, "Daniel Roy"),
    mk(["G4"], "18:30", 7, "Harbour Club"),
    mk(["P1"], "19:00", 9, "Chen Family"),
    mk(["B1"], "20:00", 4, "Amelia Grant"),
    mk(["W6"], "18:00", 5, "Noah Kim"),
  ];
}

function seedHolds(plan: FloorPlan): TableHold[] {
  if (plan.venueId !== "marlowe-vine") return [];
  const date = todayIso();
  const id = (l: string) => plan.tables.find((t) => t.label === l)?.id || l;
  // Demo holds from "other guests" that last until the end of the venue day.
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 0);
  return ["T5", "W5"].map((l) => ({
    id: "seed_hold_" + l,
    venueId: plan.venueId,
    tableIds: [id(l)],
    date,
    time: "19:00",
    durationMin: plan.turnMinutes,
    sessionId: "seed-other-guest",
    expiresAt: Math.max(endOfDay.getTime(), Date.now() + 3600_000),
  }));
}

export function getVenue(venueId: string): VenueState {
  let v = venues.get(venueId);
  if (!v) {
    const plan = marloweAndVinePlan();
    plan.venueId = venueId;
    if (venueId !== "marlowe-vine") {
      plan.venueName = venueId;
    }
    v = { plan, reservations: seedReservations(plan), holds: seedHolds(plan) };
    venues.set(venueId, v);
  }
  v.holds = v.holds.filter((h) => h.expiresAt > Date.now());
  return v;
}

export function savePlan(venueId: string, plan: unknown) {
  const v = getVenue(venueId);
  const check = validatePlan({ ...(plan as object), venueId });
  if (!check.ok) return check;
  v.plan = { ...check.plan, venueId, updatedAt: new Date().toISOString() };
  void persistPlanToDb(venueId, v.plan);
  return { ok: true as const, plan: v.plan };
}

export function book(venueId: string, input: ReservationInput, sessionId?: string) {
  const v = getVenue(venueId);
  const res = createReservation(v.plan, v.reservations, v.holds, input, sessionId);
  if (res.ok) {
    v.reservations = [res.reservation, ...v.reservations];
    v.holds = v.holds.filter((h) => !(h.sessionId === sessionId && h.date === input.date));
    void persistPlanToDb(venueId, v.plan, "default");
    void persistReservationToDb(res.reservation);
    if (sessionId) void releaseHoldInDb(venueId, sessionId);
  }
  return res;
}

export function hold(venueId: string, input: { tableIds: string[]; date: string; time: string; party: number; sessionId: string }) {
  const v = getVenue(venueId);
  v.holds = v.holds.filter((h) => h.sessionId !== input.sessionId);
  const res = placeHold(v.plan, v.reservations, v.holds, input);
  if (res.ok) {
    v.holds.push(res.hold);
    void persistHoldToDb(res.hold);
  }
  return res;
}

export function releaseHold(venueId: string, sessionId: string) {
  const v = getVenue(venueId);
  v.holds = v.holds.filter((h) => h.sessionId !== sessionId);
  void releaseHoldInDb(venueId, sessionId);
}

export function cancelReservation(venueId: string, id: string) {
  const v = getVenue(venueId);
  const r = v.reservations.find((x) => x.id === id);
  if (!r) return false;
  r.status = "cancelled";
  void cancelReservationInDb(venueId, id);
  return true;
}
