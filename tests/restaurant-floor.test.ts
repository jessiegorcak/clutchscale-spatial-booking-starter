import { describe, expect, test } from "bun:test";
import {
  calibrateScale,
  checkSelection,
  combinedCapacity,
  createReservation,
  generateSeatingSlots,
  placeHold,
  reservationAsBooking,
  tableAvailability,
  validatePlan,
  type TableHold,
  type TableReservation,
} from "../src/components/restaurant/floorPlan";
import { FLOOR_TEMPLATES, marloweAndVinePlan } from "../src/components/restaurant/floorTemplates";
import { assemblePlan, importScanFile, parseGlb, parseObj, parseRoomPlanJson, parseUsda, unzip } from "../src/components/restaurant/scanImport";
import { detectLayoutLocally, sanitizeModelDraft } from "../src/components/restaurant/layoutDetect";
import { buildIcsContent, buildGoogleCalendarUrl } from "../src/components/spatial/spatialData";

const DATE = "2026-12-30";
const plan = marloweAndVinePlan();
const id = (label: string) => plan.tables.find((t) => t.label === label)!.id;

function res(labels: string[], time: string, guests = 2): TableReservation {
  return {
    id: "r_" + labels.join("") + time,
    code: "MAR-0001",
    venueId: plan.venueId,
    tableIds: labels.map(id),
    tableLabel: labels.join(" + "),
    date: DATE,
    time,
    durationMin: plan.turnMinutes,
    guests,
    guestName: "Seed",
    guestEmail: "seed@example.com",
    notes: "",
    status: "confirmed",
    createdAt: new Date().toISOString(),
  };
}

describe("restaurant floor plan model", () => {
  test("demo venue has areas for window, bar, private room and patio plus individual tables", () => {
    const kinds = new Set(plan.areas.map((a) => a.kind));
    for (const k of ["window", "bar", "private", "patio", "dining"]) expect(kinds.has(k as never)).toBe(true);
    expect(plan.tables.length).toBeGreaterThanOrEqual(24);
    expect(new Set(plan.tables.map((t) => t.label)).size).toBe(plan.tables.length);
    for (const t of plan.tables) {
      expect(t.seats).toBeGreaterThan(0);
      expect(t.minParty).toBeLessThanOrEqual(t.maxParty);
    }
    expect(validatePlan(plan).ok).toBe(true);
  });

  test("five starter templates exist and are valid", () => {
    expect(FLOOR_TEMPLATES.map((t) => t.key)).toEqual(["bistro", "bar-patio", "cafe", "fine-dining", "event-hall"]);
    for (const t of FLOOR_TEMPLATES) {
      const p = t.build();
      expect(validatePlan(p).ok).toBe(true);
      expect(p.tables.length).toBeGreaterThan(3);
      expect(t.seats).toBeGreaterThan(10);
    }
    expect(FLOOR_TEMPLATES[0].seats).toBeGreaterThanOrEqual(40);
  });

  test("seating slots respect opening hours and turn time", () => {
    const slots = generateSeatingSlots(plan);
    expect(slots[0]).toBe("17:00");
    expect(slots[slots.length - 1]).toBe("22:00");
    expect(slots).toContain("19:30");
  });
});

describe("availability, conflicts and party size", () => {
  test("booked table is booked during its turn and free afterwards", () => {
    const reservations = [res(["W3"], "19:00", 4)];
    const at = (time: string) => tableAvailability({ plan, reservations, holds: [], date: DATE, time, party: 2 }).find((a) => a.tableId === id("W3"))!.status;
    expect(at("19:00")).toBe("booked");
    expect(at("18:00")).toBe("booked"); // 18:00-19:30 overlaps 19:00-20:30
    expect(at("20:30")).toBe("available"); // starts exactly when the turn ends
    expect(at("17:30")).toBe("available");
  });

  test("holds by other guests show as held; own hold does not block", () => {
    const holds: TableHold[] = [{ id: "h", venueId: plan.venueId, tableIds: [id("T5")], date: DATE, time: "19:00", durationMin: 90, sessionId: "other", expiresAt: Date.now() + 60000 }];
    const other = tableAvailability({ plan, reservations: [], holds, date: DATE, time: "19:00", party: 4, sessionId: "me" }).find((a) => a.tableId === id("T5"))!;
    expect(other.status).toBe("held");
    const own = tableAvailability({ plan, reservations: [], holds, date: DATE, time: "19:00", party: 4, sessionId: "other" }).find((a) => a.tableId === id("T5"))!;
    expect(own.status).toBe("available");
    const expired = tableAvailability({ plan, reservations: [], holds: [{ ...holds[0], expiresAt: Date.now() - 1 }], date: DATE, time: "19:00", party: 4 }).find((a) => a.tableId === id("T5"))!;
    expect(expired.status).toBe("available");
  });

  test("party-size mismatches are flagged", () => {
    const big = tableAvailability({ plan, reservations: [], holds: [], date: DATE, time: "19:00", party: 5 }).find((a) => a.tableId === id("W1"))!;
    expect(big.status).toBe("too_small");
    const small = tableAvailability({ plan, reservations: [], holds: [], date: DATE, time: "19:00", party: 2 }).find((a) => a.tableId === id("P1"))!;
    expect(small.status).toBe("too_large");
    expect(checkSelection({ plan, reservations: [], holds: [], date: DATE, time: "19:00", party: 5 }, [id("W1")]).ok).toBe(false);
  });

  test("joinable tables combine for larger parties", () => {
    const av = tableAvailability({ plan, reservations: [], holds: [], date: DATE, time: "19:00", party: 7 });
    const t1 = av.find((a) => a.tableId === id("T1"))!;
    expect(t1.status).toBe("joinable");
    expect(t1.joinSuggestion!.length).toBeGreaterThanOrEqual(2);
    const combo = t1.joinSuggestion!;
    expect(checkSelection({ plan, reservations: [], holds: [], date: DATE, time: "19:00", party: 7 }, combo).ok).toBe(true);
    // non-joinable mix rejected
    expect(checkSelection({ plan, reservations: [], holds: [], date: DATE, time: "19:00", party: 4 }, [id("W1"), id("G1")]).ok).toBe(false);
    const cap = combinedCapacity([plan.tables.find((t) => t.label === "T1")!, plan.tables.find((t) => t.label === "T2")!]);
    expect(cap.maxParty).toBe(7);
  });

  test("a booked partner removes the join option", () => {
    const reservations = [res(["T2"], "19:00"), res(["T3"], "19:00")];
    const t1 = tableAvailability({ plan, reservations, holds: [], date: DATE, time: "19:00", party: 7 }).find((a) => a.tableId === id("T1"))!;
    expect(t1.status).toBe("too_small");
  });
});

describe("booking and holds", () => {
  test("creates a reservation and blocks a conflicting second booking", () => {
    const first = createReservation(plan, [], [], { tableIds: [id("G1")], date: DATE, time: "19:00", guests: 3, guestName: "Ana", guestEmail: "ana@example.com" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.reservation.code.startsWith("MAR-")).toBe(true);
    expect(first.reservation.tableLabel).toBe("G1");
    const second = createReservation(plan, [first.reservation], [], { tableIds: [id("G1")], date: DATE, time: "19:30", guests: 2, guestName: "Bob", guestEmail: "bob@example.com" });
    expect(second.ok).toBe(false);
    const later = createReservation(plan, [first.reservation], [], { tableIds: [id("G1")], date: DATE, time: "20:30", guests: 2, guestName: "Bob", guestEmail: "bob@example.com" });
    expect(later.ok).toBe(true);
    const otherDay = createReservation(plan, [first.reservation], [], { tableIds: [id("G1")], date: "2026-12-31", time: "19:00", guests: 2, guestName: "Bob", guestEmail: "bob@example.com" });
    expect(otherDay.ok).toBe(true);
  });

  test("rejects invalid contact details and party mismatch", () => {
    expect(createReservation(plan, [], [], { tableIds: [id("G1")], date: DATE, time: "19:00", guests: 3, guestName: "", guestEmail: "ana@example.com" }).ok).toBe(false);
    expect(createReservation(plan, [], [], { tableIds: [id("G1")], date: DATE, time: "19:00", guests: 3, guestName: "Ana", guestEmail: "nope" }).ok).toBe(false);
    expect(createReservation(plan, [], [], { tableIds: [id("W1")], date: DATE, time: "19:00", guests: 6, guestName: "Ana", guestEmail: "ana@example.com" }).ok).toBe(false);
    expect(createReservation(plan, [], [], { tableIds: [id("G1")], date: DATE, time: "03:00", guests: 2, guestName: "Ana", guestEmail: "ana@example.com" }).ok).toBe(false);
  });

  test("holds block other sessions until released or expired", () => {
    const h = placeHold(plan, [], [], { tableIds: [id("B2")], date: DATE, time: "20:00", party: 2, sessionId: "s1" });
    expect(h.ok).toBe(true);
    if (!h.ok) return;
    const blocked = createReservation(plan, [], [h.hold], { tableIds: [id("B2")], date: DATE, time: "20:00", guests: 2, guestName: "Cy", guestEmail: "cy@example.com" }, "s2");
    expect(blocked.ok).toBe(false);
    const own = createReservation(plan, [], [h.hold], { tableIds: [id("B2")], date: DATE, time: "20:00", guests: 2, guestName: "Cy", guestEmail: "cy@example.com" }, "s1");
    expect(own.ok).toBe(true);
  });

  test("calendar export reuses the existing .ics and Google builders", () => {
    const r = createReservation(plan, [], [], { tableIds: [id("T6"), id("T7")], date: DATE, time: "19:30", guests: 9, guestName: "Dee", guestEmail: "dee@example.com", notes: "Birthday" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const b = reservationAsBooking(plan, r.reservation);
    const ics = buildIcsContent(b);
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("T6 + T7");
    expect(ics).toContain("DTSTART:20261230T193000");
    expect(buildGoogleCalendarUrl(b)).toContain("calendar.google.com");
  });
});

describe("scale calibration", () => {
  test("two points with a known distance give metres per pixel", () => {
    expect(calibrateScale({ x: 0, y: 0 }, { x: 300, y: 400 }, 10)).toBeCloseTo(0.02, 6);
    expect(() => calibrateScale({ x: 1, y: 1 }, { x: 1, y: 1 }, 5)).toThrow();
  });
});

describe("LiDAR scan import", () => {
  const roomplan = {
    walls: [
      { dimensions: [8, 3, 0.15], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 1.5, 0, 1] },
      { dimensions: [6, 3, 0.15], transform: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 8, 1.5, 3, 1] },
      { dimensions: [8, 3, 0.15], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 1.5, 6, 1] },
      { dimensions: [6, 3, 0.15], transform: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1.5, 3, 1] },
    ],
    doors: [{ dimensions: [0.9, 2.1, 0.1], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 1, 6, 1] }],
    windows: [{ dimensions: [2, 1.2, 0.1], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 1.5, 0, 1] }],
    objects: [
      { dimensions: [1.2, 0.75, 0.8], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 0.4, 2, 1], category: { table: {} } },
      { dimensions: [1.8, 0.75, 0.9], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5.5, 0.4, 3, 1], category: { table: {} } },
      { dimensions: [0.5, 0.9, 0.5], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 0.4, 4, 1], category: { chair: {} } },
    ],
  };

  test("RoomPlan JSON derives walls, doors, windows and tables at metric scale", async () => {
    const parsed = parseRoomPlanJson(roomplan);
    expect(parsed.segs.length).toBe(6);
    const top = parsed.segs[0];
    expect(Math.hypot(top.x2 - top.x1, top.y2 - top.y1)).toBeCloseTo(8, 5);
    const result = await importScanFile({ name: "room.json", buffer: new TextEncoder().encode(JSON.stringify(roomplan)).buffer }, { venueId: "v", venueName: "Scan Venue" });
    expect(result.report.walls).toBe(4);
    expect(result.report.doors).toBe(1);
    expect(result.report.windows).toBe(1);
    expect(result.plan.tables.length).toBe(2);
    expect(result.plan.widthM).toBeCloseTo(9.2, 1);
    expect(result.plan.heightM).toBeCloseTo(7.2, 1);
    expect(result.plan.source).toBe("lidar");
    expect(result.plan.tables[1].seats).toBeGreaterThanOrEqual(6);
  });

  test("OBJ with named wall and table objects", async () => {
    const obj = [
      "o Wall_North", "v 0 0 0", "v 10 0 0", "v 10 3 0", "v 0 3 0", "f 1 2 3", "f 1 3 4",
      "o Wall_West", "v 0 0 0", "v 0 0 7", "v 0 3 7", "v 0 3 0", "f 5 6 7", "f 5 7 8",
      "o Table_01", "v 2 0 2", "v 3 0 2", "v 3 0.75 3", "v 2 0.75 3", "f 9 10 11", "f 9 11 12",
      "o Chair_01", "v 5 0 5", "v 5.5 0 5", "v 5.5 0.9 5.5", "v 5 0.9 5.5", "f 13 14 15",
    ].join("\n");
    const r = parseObj(obj);
    expect(r.segs.filter((s) => s.kind === "wall").length).toBe(2);
    const result = await importScanFile({ name: "scan.obj", buffer: new ArrayBuffer(0), text: obj }, { venueId: "v", venueName: "OBJ" });
    expect(result.plan.walls.length).toBe(2);
    expect(result.plan.tables.length).toBe(1);
  });

  test("GLB mesh nodes are classified by name and bounds", async () => {
    // Build a minimal GLB: one wall quad and one table quad
    const positions = new Float32Array([
      0, 0, 0, 6, 0, 0, 6, 2.5, 0.1, 0, 2.5, 0.1, // wall
      1, 0, 2, 2.2, 0, 2, 2.2, 0.75, 3, 1, 0.75, 3, // table
    ]);
    const bin = positions.buffer;
    const json = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { name: "Wall_1", mesh: 0 },
        { name: "Table_1", mesh: 1, translation: [0, 0, 0] },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }, { primitives: [{ attributes: { POSITION: 1 } }] }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 4, type: "VEC3" },
        { bufferView: 1, componentType: 5126, count: 4, type: "VEC3" },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 48 },
        { buffer: 0, byteOffset: 48, byteLength: 48 },
      ],
      buffers: [{ byteLength: bin.byteLength }],
    };
    let jsonStr = JSON.stringify(json);
    while (jsonStr.length % 4) jsonStr += " ";
    const jsonBytes = new TextEncoder().encode(jsonStr);
    const total = 12 + 8 + jsonBytes.length + 8 + bin.byteLength;
    const buf = new ArrayBuffer(total);
    const dv = new DataView(buf);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.length, true);
    dv.setUint32(16, 0x4e4f534a, true);
    new Uint8Array(buf, 20, jsonBytes.length).set(jsonBytes);
    const binHeader = 20 + jsonBytes.length;
    dv.setUint32(binHeader, bin.byteLength, true);
    dv.setUint32(binHeader + 4, 0x004e4942, true);
    new Uint8Array(buf, binHeader + 8).set(new Uint8Array(bin));
    const r = parseGlb(buf);
    expect(r.segs.length).toBe(1);
    expect(Math.hypot(r.segs[0].x2 - r.segs[0].x1, r.segs[0].y2 - r.segs[0].y1)).toBeCloseTo(6, 3);
    expect(r.objs.length).toBe(1);
    const imported = await importScanFile({ name: "scan.glb", buffer: buf }, { venueId: "v", venueName: "GLB" });
    expect(imported.plan.tables.length).toBe(1);
  });

  test("USDZ containing RoomPlan JSON or USDA is read; binary USDC degrades with guidance", async () => {
    const zip = makeStoredZip({ "room.json": JSON.stringify(roomplan) });
    const files = await unzip(zip);
    expect(Object.keys(files)).toContain("room.json");
    const r = await importScanFile({ name: "room.usdz", buffer: zip }, { venueId: "v", venueName: "USDZ" });
    expect(r.plan.walls.length).toBe(6);
    expect(r.plan.tables.length).toBe(2);

    const usda = '#usda 1.0\n(\n    metersPerUnit = 1\n    upAxis = "Y"\n)\ndef Xform "Wall0" {\n    float3 xformOp:translate = (3, 1.5, 0)\n    float3 xformOp:scale = (6, 3, 0.1)\n}\ndef Xform "Table0" {\n    float3 xformOp:translate = (2, 0.4, 2)\n    float3 xformOp:scale = (1.2, 0.75, 0.8)\n}\n';
    const u = parseUsda(usda);
    expect(u.segs.length).toBe(1);
    expect(u.objs.length).toBe(1);
    const z2 = makeStoredZip({ "model.usda": usda });
    const r2 = await importScanFile({ name: "scan.usdz", buffer: z2 }, { venueId: "v", venueName: "USDZ" });
    expect(r2.plan.walls.length).toBe(1);
    expect(r2.plan.tables.length).toBe(1);

    const z3 = makeStoredZip({ "model.usdc": "PXR-USDC binary" });
    const r3 = await importScanFile({ name: "scan.usdz", buffer: z3 }, { venueId: "v", venueName: "USDZ" });
    expect(r3.report.warnings.join(" ")).toContain("USDC");
  });

  test("unsupported formats are rejected clearly", async () => {
    await expect(importScanFile({ name: "scan.fbx", buffer: new ArrayBuffer(0) }, { venueId: "v", venueName: "x" })).rejects.toThrow();
    const empty = assemblePlan([], [], { venueId: "v", venueName: "x", format: "none" });
    expect(empty.report.warnings.length).toBeGreaterThan(0);
  });
});

describe("assisted layout detection", () => {
  test("local CV finds walls and tables on a synthetic plan", () => {
    const W = 400, H = 300;
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    const px = (x: number, y: number) => {
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    };
    for (let x = 20; x < 380; x++) for (let y = 20; y < 24; y++) px(x, y);
    for (let x = 20; x < 380; x++) for (let y = 276; y < 280; y++) px(x, y);
    for (let y = 20; y < 280; y++) for (let x = 20; x < 24; x++) px(x, y);
    for (let y = 20; y < 280; y++) for (let x = 376; x < 380; x++) px(x, y);
    for (let y = 100; y < 130; y++) for (let x = 100; x < 130; x++) px(x, y);
    for (let y = 180; y < 210; y++) for (let x = 250; x < 300; x++) px(x, y);
    const d = detectLayoutLocally({ data, width: W, height: H });
    expect(d.walls.length).toBeGreaterThanOrEqual(4);
    expect(d.tables.length).toBeGreaterThanOrEqual(2);
    expect(d.method).toBe("local-cv");
  });

  test("blank image falls back to manual tracing", () => {
    const W = 200, H = 150;
    const d = detectLayoutLocally({ data: new Uint8ClampedArray(W * H * 4).fill(255), width: W, height: H });
    expect(d.method).toBe("none");
  });

  test("model drafts are sanitized", () => {
    const d = sanitizeModelDraft({ walls: [{ x1: -1, y1: 0.2, x2: 1.4, y2: 0.2 }, { x1: "a" }], tables: [{ x: 0.5, y: 0.5, w: 0.1, h: 0.1, shape: "round", seats: 4 }] });
    expect(d!.walls[0].x1).toBe(0);
    expect(d!.walls[0].x2).toBe(1);
    expect(d!.tables[0].shape).toBe("round");
    expect(sanitizeModelDraft({ walls: [], tables: [] })).toBeNull();
  });
});

function makeStoredZip(entries: Record<string, string>): ArrayBuffer {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const n = enc.encode(name);
    const c = enc.encode(content);
    const local = new Uint8Array(30 + n.length + c.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, c.length, true);
    lv.setUint32(22, c.length, true);
    lv.setUint16(26, n.length, true);
    local.set(n, 30);
    local.set(c, 30 + n.length);
    parts.push(local);
    const cd = new Uint8Array(46 + n.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, c.length, true);
    cv.setUint32(24, c.length, true);
    cv.setUint16(28, n.length, true);
    cv.setUint32(42, offset, true);
    cd.set(n, 46);
    central.push(cd);
    offset += local.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, central.length, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, eocd];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let o = 0;
  for (const p of all) {
    out.set(p, o);
    o += p.length;
  }
  return out.buffer;
}
