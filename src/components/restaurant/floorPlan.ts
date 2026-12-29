// ClutchScale Restaurant Floor-Plan Booking engine (pure, framework-free).
// Coordinates are in metres on the floor plane (x right, y down).

export type TableShape = "round" | "square" | "rect" | "booth" | "bar";
export type AreaKind = "dining" | "patio" | "bar" | "window" | "private" | "kitchen" | "entrance";

export interface FloorTable {
  id: string;
  label: string;
  shape: TableShape;
  seats: number;
  minParty: number;
  maxParty: number;
  x: number; // centre
  y: number; // centre
  w: number;
  h: number;
  rotation: number; // degrees
  areaId: string | null;
  joinGroup: string | null; // tables sharing a group can be pushed together
  active: boolean;
}

export interface FloorArea {
  id: string;
  name: string;
  kind: AreaKind;
  x: number; // top-left
  y: number;
  w: number;
  h: number;
}

export interface FloorWall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  kind?: "wall" | "window" | "door" | "opening";
}

export interface FloorBackground {
  dataUrl: string;
  opacity: number;
  /** metres represented by one image pixel */
  metersPerPixel: number;
  /** image pixel size */
  pxW: number;
  pxH: number;
  /** top-left placement in metres */
  x: number;
  y: number;
}

export interface ReferenceMedia {
  id: string;
  name: string;
  kind: "image" | "video" | "pdf" | "scan" | "other";
  mime: string;
  size: number;
  dataUrl?: string;
  note?: string;
  createdAt: string;
}

export type ImportSource = "default" | "lidar" | "floorplan" | "media" | "template" | "editor";

export interface FloorPlan {
  version: 1;
  venueId: string;
  venueName: string;
  location: string;
  tagline: string;
  widthM: number;
  heightM: number;
  openHour: number;
  closeHour: number;
  turnMinutes: number;
  slotMinutes: number;
  areas: FloorArea[];
  walls: FloorWall[];
  tables: FloorTable[];
  background: FloorBackground | null;
  references: ReferenceMedia[];
  source: ImportSource;
  updatedAt: string;
}

export interface TableReservation {
  id: string;
  code: string;
  venueId: string;
  tableIds: string[];
  tableLabel: string;
  date: string;
  time: string;
  durationMin: number;
  guests: number;
  guestName: string;
  guestEmail: string;
  notes: string;
  status: "confirmed" | "cancelled";
  createdAt: string;
}

export interface TableHold {
  id: string;
  venueId: string;
  tableIds: string[];
  date: string;
  time: string;
  durationMin: number;
  sessionId: string;
  expiresAt: number;
}

export type TableStatus = "available" | "held" | "booked" | "joinable" | "too_small" | "too_large" | "inactive";

export const AREA_COLORS: Record<AreaKind, string> = {
  dining: "#1b2433",
  patio: "#16302a",
  bar: "#2c2133",
  window: "#16293a",
  private: "#33281a",
  kitchen: "#22262c",
  entrance: "#1d222b",
};

export const STATUS_COLORS: Record<TableStatus, string> = {
  available: "#34d399",
  held: "#fbbf24",
  booked: "#f43f5e",
  joinable: "#38bdf8",
  too_small: "#64748b",
  too_large: "#64748b",
  inactive: "#334155",
};

export function uid(prefix: string): string {
  return prefix + "_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export function toMinutes(t: string): number {
  const [h, m] = t.split(":").map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

export function fromMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

export function rangesOverlap(aStart: number, aDur: number, bStart: number, bDur: number): boolean {
  return aStart < bStart + bDur && bStart < aStart + aDur;
}

/** 30-minute seating slots from opening until the last seating (close minus one turn). */
export function generateSeatingSlots(plan: Pick<FloorPlan, "openHour" | "closeHour" | "turnMinutes" | "slotMinutes">): string[] {
  const step = plan.slotMinutes || 30;
  const last = plan.closeHour * 60 - Math.min(plan.turnMinutes, 60);
  const out: string[] = [];
  for (let m = plan.openHour * 60; m <= last; m += step) out.push(fromMinutes(m));
  return out;
}

function activeReservations(list: TableReservation[], venueId: string, date: string) {
  return list.filter((r) => r.status !== "cancelled" && r.venueId === venueId && r.date === date);
}

export function activeHolds(holds: TableHold[], venueId: string, date: string, now = Date.now()) {
  return holds.filter((h) => h.venueId === venueId && h.date === date && h.expiresAt > now);
}

export interface SlotContext {
  plan: FloorPlan;
  reservations: TableReservation[];
  holds: TableHold[];
  date: string;
  time: string;
  party: number;
  sessionId?: string;
  now?: number;
}

export interface TableAvailability {
  tableId: string;
  status: TableStatus;
  reason: string;
  joinSuggestion?: string[];
}

function occupies(ids: string[], tableId: string) {
  return ids.includes(tableId);
}

/** Is the table free (not booked / not held by someone else) for the turn starting at time? */
export function tableOccupancy(ctx: Omit<SlotContext, "party">, tableId: string): "free" | "held" | "booked" {
  const start = toMinutes(ctx.time);
  const turn = ctx.plan.turnMinutes;
  for (const r of activeReservations(ctx.reservations, ctx.plan.venueId, ctx.date)) {
    if (occupies(r.tableIds, tableId) && rangesOverlap(start, turn, toMinutes(r.time), r.durationMin || turn)) return "booked";
  }
  for (const h of activeHolds(ctx.holds, ctx.plan.venueId, ctx.date, ctx.now)) {
    if (h.sessionId === ctx.sessionId) continue;
    if (occupies(h.tableIds, tableId) && rangesOverlap(start, turn, toMinutes(h.time), h.durationMin || turn)) return "held";
  }
  return "free";
}

export function combinedCapacity(tables: FloorTable[]): { seats: number; minParty: number; maxParty: number } {
  if (!tables.length) return { seats: 0, minParty: 0, maxParty: 0 };
  const seats = tables.reduce((a, t) => a + t.seats, 0);
  const sumMax = tables.reduce((a, t) => a + t.maxParty, 0);
  // Joined tables lose roughly one seat per join; never below the largest single table.
  const maxParty = tables.length > 1 ? Math.max(...tables.map((t) => t.maxParty), sumMax - (tables.length - 1)) : sumMax;
  const minParty = Math.min(...tables.map((t) => t.minParty));
  return { seats, minParty, maxParty };
}

/** Find the best join combination that includes `tableId` and fits `party`. */
export function findJoinCombination(ctx: SlotContext, tableId: string): FloorTable[] | null {
  const table = ctx.plan.tables.find((t) => t.id === tableId);
  if (!table || !table.joinGroup) return null;
  const group = ctx.plan.tables.filter((t) => t.active && t.joinGroup === table.joinGroup);
  if (group.length < 2 || group.length > 10) return null;
  const free = group.filter((t) => tableOccupancy(ctx, t.id) === "free");
  if (!free.some((t) => t.id === tableId)) return null;
  const others = free.filter((t) => t.id !== tableId);
  let best: FloorTable[] | null = null;
  const n = others.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const combo = [table, ...others.filter((_, i) => mask & (1 << i))];
    const cap = combinedCapacity(combo);
    if (ctx.party >= cap.minParty && ctx.party <= cap.maxParty) {
      if (!best || combo.length < best.length || (combo.length === best.length && combinedCapacity(combo).seats < combinedCapacity(best).seats)) best = combo;
    }
  }
  return best;
}

export function tableAvailability(ctx: SlotContext): TableAvailability[] {
  return ctx.plan.tables.map((t) => {
    if (!t.active) return { tableId: t.id, status: "inactive" as const, reason: "Table is offline" };
    const occ = tableOccupancy(ctx, t.id);
    if (occ === "booked") return { tableId: t.id, status: "booked" as const, reason: "Already reserved for this time" };
    if (occ === "held") return { tableId: t.id, status: "held" as const, reason: "Another guest is holding this table" };
    if (ctx.party > t.maxParty) {
      const combo = findJoinCombination(ctx, t.id);
      if (combo) {
        return {
          tableId: t.id,
          status: "joinable" as const,
          reason: "Joins with " + combo.filter((c) => c.id !== t.id).map((c) => c.label).join(", ") + " for up to " + combinedCapacity(combo).maxParty,
          joinSuggestion: combo.map((c) => c.id),
        };
      }
      return { tableId: t.id, status: "too_small" as const, reason: "Seats up to " + t.maxParty + " — too small for " + ctx.party };
    }
    if (ctx.party < t.minParty) return { tableId: t.id, status: "too_large" as const, reason: "Minimum party of " + t.minParty + " for this table" };
    return { tableId: t.id, status: "available" as const, reason: "Available · seats " + t.seats };
  });
}

export interface SelectionCheck {
  ok: boolean;
  reason: string;
  tableIds: string[];
  label: string;
  seats: number;
}

/** Validate a diner's table selection (single or joined) for the chosen slot and party. */
export function checkSelection(ctx: SlotContext, tableIds: string[]): SelectionCheck {
  const tables = tableIds.map((id) => ctx.plan.tables.find((t) => t.id === id)).filter(Boolean) as FloorTable[];
  const label = tables.map((t) => t.label).join(" + ");
  if (!tables.length || tables.length !== tableIds.length) return { ok: false, reason: "Select a table on the floor plan.", tableIds, label, seats: 0 };
  if (tables.some((t) => !t.active)) return { ok: false, reason: label + " is offline.", tableIds, label, seats: 0 };
  if (tables.length > 1) {
    const g = tables[0].joinGroup;
    if (!g || tables.some((t) => t.joinGroup !== g)) return { ok: false, reason: "These tables cannot be joined together.", tableIds, label, seats: 0 };
  }
  for (const t of tables) {
    const occ = tableOccupancy(ctx, t.id);
    if (occ === "booked") return { ok: false, reason: t.label + " is already reserved at " + ctx.time + ".", tableIds, label, seats: 0 };
    if (occ === "held") return { ok: false, reason: t.label + " is being held by another guest. Try another time or table.", tableIds, label, seats: 0 };
  }
  const cap = combinedCapacity(tables);
  if (ctx.party > cap.maxParty) {
    return { ok: false, reason: label + " seats up to " + cap.maxParty + ". Your party is " + ctx.party + (tables[0].joinGroup ? " — add a joinable table." : " — choose a larger table."), tableIds, label, seats: cap.seats };
  }
  if (ctx.party < cap.minParty) {
    return { ok: false, reason: label + " is reserved for parties of " + cap.minParty + "+.", tableIds, label, seats: cap.seats };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ctx.date)) return { ok: false, reason: "Choose a date.", tableIds, label, seats: cap.seats };
  if (!generateSeatingSlots(ctx.plan).includes(ctx.time)) return { ok: false, reason: "Choose an available seating time.", tableIds, label, seats: cap.seats };
  return { ok: true, reason: "Available", tableIds, label, seats: cap.seats };
}

/** Slot list for a selection: each seating time with availability for this party. */
export function selectionSlots(ctx: Omit<SlotContext, "time">, tableIds: string[]): Array<{ time: string; available: boolean; reason: string }> {
  return generateSeatingSlots(ctx.plan).map((time) => {
    const c = checkSelection({ ...ctx, time }, tableIds);
    return { time, available: c.ok, reason: c.reason };
  });
}

export function makeReservationCode(venueName: string): string {
  const prefix = venueName.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "RES";
  return prefix + "-" + Math.floor(1000 + Math.random() * 9000);
}

export interface ReservationInput {
  tableIds: string[];
  date: string;
  time: string;
  guests: number;
  guestName: string;
  guestEmail: string;
  notes?: string;
}

/** Server/client shared booking: validates conflicts & party size, returns reservation or error. */
export function createReservation(
  plan: FloorPlan,
  reservations: TableReservation[],
  holds: TableHold[],
  input: ReservationInput,
  sessionId?: string,
  now = Date.now()
): { ok: true; reservation: TableReservation } | { ok: false; error: string } {
  const name = (input.guestName || "").trim();
  const email = (input.guestEmail || "").trim();
  if (!name) return { ok: false, error: "Please enter your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Please enter a valid email." };
  const guests = Math.floor(Number(input.guests) || 0);
  if (guests < 1) return { ok: false, error: "Party size must be at least 1." };
  const check = checkSelection({ plan, reservations, holds, date: input.date, time: input.time, party: guests, sessionId, now }, input.tableIds || []);
  if (!check.ok) return { ok: false, error: check.reason };
  const reservation: TableReservation = {
    id: uid("tr"),
    code: makeReservationCode(plan.venueName),
    venueId: plan.venueId,
    tableIds: [...input.tableIds],
    tableLabel: check.label,
    date: input.date,
    time: input.time,
    durationMin: plan.turnMinutes,
    guests,
    guestName: name,
    guestEmail: email,
    notes: (input.notes || "").trim(),
    status: "confirmed",
    createdAt: new Date(now).toISOString(),
  };
  return { ok: true, reservation };
}

/** Place a short hold while the diner completes the form. */
export function placeHold(
  plan: FloorPlan,
  reservations: TableReservation[],
  holds: TableHold[],
  input: { tableIds: string[]; date: string; time: string; party: number; sessionId: string },
  ttlMs = 8 * 60 * 1000,
  now = Date.now()
): { ok: true; hold: TableHold } | { ok: false; error: string } {
  const check = checkSelection({ plan, reservations, holds, date: input.date, time: input.time, party: input.party, sessionId: input.sessionId, now }, input.tableIds);
  if (!check.ok) return { ok: false, error: check.reason };
  return {
    ok: true,
    hold: { id: uid("hold"), venueId: plan.venueId, tableIds: [...input.tableIds], date: input.date, time: input.time, durationMin: plan.turnMinutes, sessionId: input.sessionId, expiresAt: now + ttlMs },
  };
}

/** Adapt a table reservation to the existing zone booking shape so the .ics / Google Calendar builders are reused. */
export function reservationAsBooking(plan: FloorPlan, r: TableReservation) {
  return {
    id: r.id,
    code: r.code,
    zoneId: r.tableIds.join("+"),
    zoneName: r.tableLabel + (r.tableIds.length > 1 ? " (joined tables)" : ""),
    venueName: plan.venueName + (plan.location ? " · " + plan.location : ""),
    date: r.date,
    time: r.time,
    guests: r.guests,
    guestName: r.guestName,
    guestEmail: r.guestEmail,
    notes: r.notes,
    createdAt: r.createdAt,
  };
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

export function snap(v: number, step = 0.25): number {
  return Math.round(v / step) * step;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/** Scale calibration: two marked points (image pixels) and the real distance between them. */
export function calibrateScale(p1: { x: number; y: number }, p2: { x: number; y: number }, knownMeters: number): number {
  const px = distance(p1.x, p1.y, p2.x, p2.y);
  if (px <= 0 || !(knownMeters > 0)) throw new Error("Pick two distinct points and a distance greater than zero.");
  return knownMeters / px;
}

export function tableDefaultsForSeats(seats: number): { w: number; h: number; shape: TableShape; minParty: number; maxParty: number } {
  if (seats <= 2) return { w: 0.7, h: 0.7, shape: "round", minParty: 1, maxParty: 2 };
  if (seats <= 4) return { w: 0.9, h: 0.9, shape: "square", minParty: 2, maxParty: 4 };
  if (seats <= 6) return { w: 1.6, h: 0.95, shape: "rect", minParty: 3, maxParty: 6 };
  if (seats <= 8) return { w: 2.1, h: 1.05, shape: "rect", minParty: 5, maxParty: 8 };
  return { w: 2.8, h: 1.15, shape: "rect", minParty: 7, maxParty: seats };
}

export function totalSeats(plan: FloorPlan): number {
  return plan.tables.filter((t) => t.active).reduce((a, t) => a + t.seats, 0);
}

export function emptyPlan(venueId: string, venueName: string): FloorPlan {
  return {
    version: 1,
    venueId,
    venueName,
    location: "",
    tagline: "Tap a table on the floor plan to reserve it.",
    widthM: 16,
    heightM: 11,
    openHour: 17,
    closeHour: 23,
    turnMinutes: 90,
    slotMinutes: 30,
    areas: [],
    walls: [],
    tables: [],
    background: null,
    references: [],
    source: "editor",
    updatedAt: new Date().toISOString(),
  };
}

/** Lightweight structural validation used before saving/loading plans. */
export function validatePlan(p: unknown): { ok: true; plan: FloorPlan } | { ok: false; error: string } {
  if (!p || typeof p !== "object") return { ok: false, error: "Plan must be an object" };
  const plan = p as FloorPlan;
  if (!plan.venueId || typeof plan.venueId !== "string") return { ok: false, error: "venueId required" };
  if (!Array.isArray(plan.tables) || !Array.isArray(plan.walls) || !Array.isArray(plan.areas)) return { ok: false, error: "tables, walls and areas must be arrays" };
  for (const t of plan.tables) {
    if (typeof t.x !== "number" || typeof t.y !== "number" || !(t.seats > 0)) return { ok: false, error: "Invalid table " + (t.id || "?") };
    if (t.minParty > t.maxParty) return { ok: false, error: "Table " + t.label + ": min party exceeds max party" };
  }
  if (!(plan.widthM > 0) || !(plan.heightM > 0)) return { ok: false, error: "Plan dimensions must be positive" };
  return { ok: true, plan: { ...plan, references: plan.references || [], version: 1 } };
}
