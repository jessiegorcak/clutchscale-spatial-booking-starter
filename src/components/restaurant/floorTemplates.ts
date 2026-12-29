import { type FloorPlan, type FloorTable, type FloorArea, type FloorWall, type TableShape, type AreaKind, tableDefaultsForSeats } from "./floorPlan";

let counter = 0;
function t(
  label: string,
  shape: TableShape,
  seats: number,
  x: number,
  y: number,
  opts: Partial<FloorTable> = {}
): FloorTable {
  const d = tableDefaultsForSeats(seats);
  const w = opts.w ?? (shape === "rect" || shape === "booth" ? Math.max(d.w, seats * 0.32) : shape === "bar" ? 0.6 : d.w);
  const h = opts.h ?? (shape === "booth" ? 1.1 : shape === "bar" ? 0.6 : d.h);
  counter++;
  return {
    id: opts.id ?? "tbl_" + label.toLowerCase().replace(/[^a-z0-9]/g, "") + "_" + counter,
    label,
    shape,
    seats,
    minParty: opts.minParty ?? (seats <= 2 ? 1 : seats <= 4 ? 2 : Math.ceil(seats / 2)),
    maxParty: opts.maxParty ?? seats,
    x,
    y,
    w,
    h,
    rotation: opts.rotation ?? 0,
    areaId: opts.areaId ?? null,
    joinGroup: opts.joinGroup ?? null,
    active: opts.active ?? true,
  };
}

function area(id: string, name: string, kind: AreaKind, x: number, y: number, w: number, h: number): FloorArea {
  return { id, name, kind, x, y, w, h };
}

function rectWalls(prefix: string, x: number, y: number, w: number, h: number, gaps: Partial<Record<"top" | "bottom" | "left" | "right", boolean>> = {}): FloorWall[] {
  const out: FloorWall[] = [];
  if (!gaps.top) out.push({ id: prefix + "_top", x1: x, y1: y, x2: x + w, y2: y, thickness: 0.2, kind: "wall" });
  if (!gaps.bottom) out.push({ id: prefix + "_bottom", x1: x, y1: y + h, x2: x + w, y2: y + h, thickness: 0.2, kind: "wall" });
  if (!gaps.left) out.push({ id: prefix + "_left", x1: x, y1: y, x2: x, y2: y + h, thickness: 0.2, kind: "wall" });
  if (!gaps.right) out.push({ id: prefix + "_right", x1: x + w, y1: y, x2: x + w, y2: y + h, thickness: 0.2, kind: "wall" });
  return out;
}

function base(venueId: string, venueName: string, location: string, tagline: string, widthM: number, heightM: number, source: FloorPlan["source"] = "template"): FloorPlan {
  return {
    version: 1,
    venueId,
    venueName,
    location,
    tagline,
    widthM,
    heightM,
    openHour: 17,
    closeHour: 23,
    turnMinutes: 90,
    slotMinutes: 30,
    areas: [],
    walls: [],
    tables: [],
    background: null,
    references: [],
    source,
    updatedAt: new Date().toISOString(),
  };
}

/** Demo venue: Marlowe & Vine, a waterfront dining room in Gastown, Vancouver. */
export function marloweAndVinePlan(): FloorPlan {
  counter = 0;
  const p = base(
    "marlowe-vine",
    "Marlowe & Vine",
    "Waterfront · Gastown, Vancouver",
    "See the room from above, tap the table you want, and reserve it in seconds.",
    20,
    13
  );
  p.source = "default";
  p.areas = [
    area("a_window", "Harbour Window", "window", 0.4, 0.4, 19.2, 2.6),
    area("a_dining", "Main Dining Room", "dining", 0.4, 3.0, 12.2, 6.4),
    area("a_bar", "Wine Bar", "bar", 12.6, 3.0, 7.0, 3.6),
    area("a_private", "The Vine Room (Private)", "private", 12.6, 6.6, 7.0, 2.8),
    area("a_patio", "Garden Patio", "patio", 0.4, 9.4, 14.2, 3.2),
    area("a_kitchen", "Open Kitchen", "kitchen", 14.6, 9.4, 5.0, 3.2),
  ];
  p.walls = [
    ...rectWalls("w_out", 0.3, 0.3, 19.4, 12.4, { bottom: true }),
    { id: "w_window_glass", x1: 0.3, y1: 0.3, x2: 19.7, y2: 0.3, thickness: 0.12, kind: "window" },
    { id: "w_bar_div", x1: 12.6, y1: 3.0, x2: 12.6, y2: 9.4, thickness: 0.15, kind: "wall" },
    { id: "w_priv_top", x1: 12.6, y1: 6.6, x2: 18.4, y2: 6.6, thickness: 0.15, kind: "wall" },
    { id: "w_priv_door", x1: 18.4, y1: 6.6, x2: 19.6, y2: 6.6, thickness: 0.1, kind: "door" },
    { id: "w_patio_rail_l", x1: 0.3, y1: 12.7, x2: 14.6, y2: 12.7, thickness: 0.1, kind: "opening" },
    { id: "w_kitchen_l", x1: 14.6, y1: 9.4, x2: 14.6, y2: 12.7, thickness: 0.15, kind: "wall" },
    { id: "w_patio_top", x1: 0.3, y1: 9.4, x2: 11.6, y2: 9.4, thickness: 0.1, kind: "opening" },
  ];
  p.tables = [
    // Harbour window row
    t("W1", "round", 2, 2.0, 1.7, { areaId: "a_window" }),
    t("W2", "round", 2, 4.6, 1.7, { areaId: "a_window" }),
    t("W3", "square", 4, 7.4, 1.7, { areaId: "a_window" }),
    t("W4", "square", 4, 10.2, 1.7, { areaId: "a_window" }),
    t("W5", "round", 2, 13.0, 1.7, { areaId: "a_window" }),
    t("W6", "rect", 6, 16.6, 1.7, { areaId: "a_window", w: 1.9, h: 0.95 }),
    // Main dining
    t("T1", "square", 4, 2.0, 4.6, { areaId: "a_dining", joinGroup: "row-a" }),
    t("T2", "square", 4, 4.0, 4.6, { areaId: "a_dining", joinGroup: "row-a" }),
    t("T3", "square", 4, 6.0, 4.6, { areaId: "a_dining", joinGroup: "row-a" }),
    t("T4", "round", 2, 8.6, 4.4, { areaId: "a_dining" }),
    t("B1", "booth", 4, 11.3, 4.2, { areaId: "a_dining", w: 1.5, h: 1.2 }),
    t("T5", "round", 6, 2.6, 7.4, { areaId: "a_dining", w: 1.5, h: 1.5 }),
    t("T6", "rect", 6, 5.8, 7.4, { areaId: "a_dining", w: 1.8, h: 1.0, joinGroup: "row-b" }),
    t("T7", "rect", 6, 8.0, 7.4, { areaId: "a_dining", w: 1.8, h: 1.0, joinGroup: "row-b" }),
    t("B2", "booth", 4, 11.3, 7.4, { areaId: "a_dining", w: 1.5, h: 1.2 }),
    // Wine bar stools
    t("S1", "bar", 1, 13.8, 4.0, { areaId: "a_bar", minParty: 1, maxParty: 1 }),
    t("S2", "bar", 1, 14.8, 4.0, { areaId: "a_bar", minParty: 1, maxParty: 1 }),
    t("S3", "bar", 1, 15.8, 4.0, { areaId: "a_bar", minParty: 1, maxParty: 1 }),
    t("S4", "bar", 1, 16.8, 4.0, { areaId: "a_bar", minParty: 1, maxParty: 1 }),
    t("S5", "bar", 1, 17.8, 4.0, { areaId: "a_bar", minParty: 1, maxParty: 1 }),
    t("L1", "round", 2, 14.6, 5.7, { areaId: "a_bar" }),
    t("L2", "round", 2, 17.4, 5.7, { areaId: "a_bar" }),
    // Private room
    t("P1", "rect", 10, 16.1, 8.0, { areaId: "a_private", w: 3.4, h: 1.2, minParty: 6, maxParty: 10 }),
    // Patio
    t("G1", "round", 4, 2.2, 11.0, { areaId: "a_patio" }),
    t("G2", "round", 4, 5.0, 11.0, { areaId: "a_patio" }),
    t("G3", "square", 2, 7.6, 11.0, { areaId: "a_patio" }),
    t("G4", "rect", 8, 11.0, 11.0, { areaId: "a_patio", w: 2.4, h: 1.0, minParty: 5 }),
  ];
  return p;
}

export interface FloorTemplate {
  key: string;
  name: string;
  description: string;
  seats: number;
  build: () => FloorPlan;
}

function bistro40(): FloorPlan {
  counter = 100;
  const p = base("template-bistro", "40-Seat Bistro", "", "Neighbourhood bistro floor plan", 16, 11);
  p.areas = [area("a_win", "Street Windows", "window", 0.3, 0.3, 15.4, 2.2), area("a_main", "Dining Room", "dining", 0.3, 2.5, 11.4, 8.2), area("a_bar", "Bar", "bar", 11.7, 2.5, 4.0, 4.0), area("a_kitchen", "Kitchen", "kitchen", 11.7, 6.5, 4.0, 4.2)];
  p.walls = [...rectWalls("b", 0.2, 0.2, 15.6, 10.6), { id: "b_k", x1: 11.7, y1: 6.5, x2: 15.8, y2: 6.5, thickness: 0.15 }];
  const tables: FloorTable[] = [];
  for (let i = 0; i < 5; i++) tables.push(t("W" + (i + 1), "round", 2, 1.8 + i * 3.0, 1.4, { areaId: "a_win" }));
  let n = 1;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) tables.push(t("T" + n++, "square", 4, 1.8 + c * 2.6, 3.8 + r * 2.3, { areaId: "a_main", joinGroup: "row-" + r }));
  for (let i = 0; i < 6; i++) tables.push(t("S" + (i + 1), "bar", 1, 12.3 + (i % 3) * 1.2, 3.4 + Math.floor(i / 3) * 1.4, { areaId: "a_bar", minParty: 1, maxParty: 2 }));
  p.tables = tables;
  return p;
}

function barAndPatio(): FloorPlan {
  counter = 200;
  const p = base("template-bar-patio", "Bar & Patio", "", "Cocktail bar with heated patio", 18, 11);
  p.openHour = 16;
  p.closeHour = 24;
  p.areas = [area("a_bar", "Cocktail Bar", "bar", 0.3, 0.3, 10.5, 10.4), area("a_patio", "Patio", "patio", 10.8, 0.3, 6.9, 10.4)];
  p.walls = [...rectWalls("bp", 0.2, 0.2, 17.6, 10.6), { id: "bp_div", x1: 10.8, y1: 0.2, x2: 10.8, y2: 4.6, thickness: 0.15 }, { id: "bp_div2", x1: 10.8, y1: 6.2, x2: 10.8, y2: 10.8, thickness: 0.15, kind: "door" }];
  const tables: FloorTable[] = [];
  for (let i = 0; i < 8; i++) tables.push(t("S" + (i + 1), "bar", 1, 1.4 + i * 1.1, 1.5, { areaId: "a_bar", minParty: 1, maxParty: 2 }));
  let n = 1;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) tables.push(t("B" + n++, "booth", 4, 2.0 + c * 3.0, 4.6 + r * 3.0, { areaId: "a_bar", w: 1.6, h: 1.2 }));
  tables.push(t("H1", "round", 6, 8.8, 6.0, { areaId: "a_bar", w: 1.1, h: 1.1, minParty: 2 }));
  n = 1;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) tables.push(t("P" + n++, "round", 4, 12.6 + c * 3.2, 2.0 + r * 3.2, { areaId: "a_patio" }));
  p.tables = tables;
  return p;
}

function cafe(): FloorPlan {
  counter = 300;
  const p = base("template-cafe", "Café", "", "Daytime café with window bar", 12, 9);
  p.openHour = 7;
  p.closeHour = 18;
  p.turnMinutes = 60;
  p.areas = [area("a_win", "Window Bar", "window", 0.3, 0.3, 11.4, 1.8), area("a_main", "Café Floor", "dining", 0.3, 2.1, 8.0, 6.6), area("a_counter", "Espresso Counter", "bar", 8.3, 2.1, 3.4, 6.6)];
  p.walls = rectWalls("c", 0.2, 0.2, 11.6, 8.6);
  const tables: FloorTable[] = [];
  for (let i = 0; i < 5; i++) tables.push(t("W" + (i + 1), "bar", 1, 1.4 + i * 2.2, 1.2, { areaId: "a_win", minParty: 1, maxParty: 1 }));
  let n = 1;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) tables.push(t("C" + n++, "round", 2, 1.6 + c * 2.5, 3.6 + r * 2.8, { areaId: "a_main" }));
  tables.push(t("C7", "rect", 6, 4.2, 7.8, { areaId: "a_main", w: 2.2, h: 0.9, minParty: 3 }));
  p.tables = tables;
  return p;
}

function fineDining(): FloorPlan {
  counter = 400;
  const p = base("template-fine", "Fine Dining", "", "Spaced tables, chef's counter and private dining", 18, 12);
  p.openHour = 17;
  p.closeHour = 22;
  p.turnMinutes = 120;
  p.areas = [area("a_main", "Dining Room", "dining", 0.3, 0.3, 12.4, 11.4), area("a_chef", "Chef's Counter", "bar", 12.7, 0.3, 5.0, 5.4), area("a_priv", "Private Dining", "private", 12.7, 5.7, 5.0, 6.0)];
  p.walls = [...rectWalls("f", 0.2, 0.2, 17.6, 11.6), { id: "f_div", x1: 12.7, y1: 0.2, x2: 12.7, y2: 11.8, thickness: 0.15 }, { id: "f_priv", x1: 12.7, y1: 5.7, x2: 17.8, y2: 5.7, thickness: 0.15 }];
  const tables: FloorTable[] = [];
  let n = 1;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) tables.push(t("F" + n++, "round", c === 1 ? 6 : 4, 2.4 + c * 4.0, 2.2 + r * 3.8, { areaId: "a_main", w: c === 1 ? 1.6 : 1.2, h: c === 1 ? 1.6 : 1.2 }));
  for (let i = 0; i < 6; i++) tables.push(t("K" + (i + 1), "bar", 1, 13.6 + (i % 2) * 2.6, 1.4 + Math.floor(i / 2) * 1.5, { areaId: "a_chef", minParty: 1, maxParty: 2 }));
  tables.push(t("PD", "rect", 12, 15.2, 8.7, { areaId: "a_priv", w: 3.6, h: 1.3, minParty: 8, maxParty: 12 }));
  p.tables = tables;
  return p;
}

function eventHall(): FloorPlan {
  counter = 500;
  const p = base("template-event", "Event Hall", "", "Banquet rounds for weddings and galas", 24, 15);
  p.openHour = 9;
  p.closeHour = 23;
  p.turnMinutes = 240;
  p.slotMinutes = 60;
  p.areas = [area("a_hall", "Grand Hall", "dining", 0.3, 0.3, 19.4, 14.4), area("a_stage", "Stage", "private", 19.7, 0.3, 4.0, 14.4)];
  p.walls = rectWalls("e", 0.2, 0.2, 23.6, 14.6);
  const tables: FloorTable[] = [];
  let n = 1;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) tables.push(t("R" + n++, "round", 8, 2.8 + c * 4.6, 2.8 + r * 4.6, { areaId: "a_hall", w: 1.8, h: 1.8, minParty: 4, maxParty: 8 }));
  p.tables = tables;
  return p;
}

export const FLOOR_TEMPLATES: FloorTemplate[] = [
  { key: "bistro", name: "40-Seat Bistro", description: "Window two-tops, joinable four-top rows and a small bar.", seats: 0, build: bistro40 },
  { key: "bar-patio", name: "Bar & Patio", description: "Cocktail bar stools, booths and a heated patio.", seats: 0, build: barAndPatio },
  { key: "cafe", name: "Café", description: "Daytime café with a window bar and communal table.", seats: 0, build: cafe },
  { key: "fine-dining", name: "Fine Dining", description: "Spaced rounds, chef's counter and private dining.", seats: 0, build: fineDining },
  { key: "event-hall", name: "Event Hall", description: "Twelve banquet rounds of 8 facing a stage.", seats: 0, build: eventHall },
].map((tpl) => ({ ...tpl, seats: tpl.build().tables.reduce((a, x) => a + x.seats, 0) }));

export function templateByKey(key: string): FloorTemplate | undefined {
  return FLOOR_TEMPLATES.find((x) => x.key === key);
}
