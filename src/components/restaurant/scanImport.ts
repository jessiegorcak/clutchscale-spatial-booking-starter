// "Import your space" parsers: phone LiDAR scans (RoomPlan JSON, USDZ, GLB, OBJ) -> editor floor plan.
import { type FloorPlan, type FloorTable, type FloorWall, type FloorArea, emptyPlan, tableDefaultsForSeats, uid } from "./floorPlan";

export interface ImportReport {
  format: string;
  walls: number;
  tables: number;
  objects: number;
  doors: number;
  windows: number;
  scaleNote: string;
  warnings: string[];
}

export interface ImportResult {
  plan: FloorPlan;
  report: ImportReport;
}

interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: "wall" | "window" | "door" | "opening";
  thickness: number;
}

interface Obj {
  cx: number;
  cy: number;
  w: number;
  d: number;
  rotation: number;
  category: string;
}

// ---------------------------------------------------------------------------
// RoomPlan JSON (CapturedRoom encoded with JSONEncoder)
// ---------------------------------------------------------------------------

type Mat4 = number[]; // column-major 16

function col(m: Mat4, c: number): [number, number, number] {
  return [m[c * 4] ?? 0, m[c * 4 + 1] ?? 0, m[c * 4 + 2] ?? 0];
}

function categoryName(cat: unknown): string {
  if (!cat) return "unknown";
  if (typeof cat === "string") return cat.toLowerCase();
  if (typeof cat === "object") {
    const k = Object.keys(cat as Record<string, unknown>)[0];
    return (k || "unknown").toLowerCase();
  }
  return "unknown";
}

export function isRoomPlanJson(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return Array.isArray(d.walls) || Array.isArray(d.objects) || (typeof d.capturedRoom === "object" && d.capturedRoom !== null);
}

export function parseRoomPlanJson(input: unknown): { segs: Seg[]; objs: Obj[]; warnings: string[] } {
  const warnings: string[] = [];
  let d = input as Record<string, unknown>;
  if (d && typeof d.capturedRoom === "object" && d.capturedRoom) d = d.capturedRoom as Record<string, unknown>;
  // Multi-room structures
  const rooms: Record<string, unknown>[] = Array.isArray((d as { rooms?: unknown }).rooms) ? ((d as { rooms: Record<string, unknown>[] }).rooms) : [d];
  const segs: Seg[] = [];
  const objs: Obj[] = [];
  const pushSurface = (s: Record<string, unknown>, kind: Seg["kind"]) => {
    const dims = (s.dimensions as number[]) || [];
    const m = (s.transform as Mat4) || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const len = Number(dims[0] ?? 0);
    if (!(len > 0)) return;
    const [ax, , az] = col(m, 0);
    const [cx, , cz] = col(m, 3);
    const hx = (ax * len) / 2;
    const hz = (az * len) / 2;
    segs.push({ x1: cx - hx, y1: cz - hz, x2: cx + hx, y2: cz + hz, kind, thickness: Math.max(0.08, Number(dims[2] ?? 0.12) || 0.12) });
  };
  for (const room of rooms) {
    for (const w of (room.walls as Record<string, unknown>[]) || []) pushSurface(w, "wall");
    for (const w of (room.windows as Record<string, unknown>[]) || []) pushSurface(w, "window");
    for (const w of (room.doors as Record<string, unknown>[]) || []) pushSurface(w, "door");
    for (const w of (room.openings as Record<string, unknown>[]) || []) pushSurface(w, "opening");
    for (const o of (room.objects as Record<string, unknown>[]) || []) {
      const dims = (o.dimensions as number[]) || [];
      const m = (o.transform as Mat4) || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const [ax, , az] = col(m, 0);
      const [cx, , cz] = col(m, 3);
      objs.push({ cx, cy: cz, w: Number(dims[0] ?? 0.8), d: Number(dims[2] ?? 0.8), rotation: (Math.atan2(az, ax) * 180) / Math.PI, category: categoryName(o.category) });
    }
  }
  if (!segs.length) warnings.push("No walls found in the RoomPlan JSON.");
  return { segs, objs, warnings };
}

// ---------------------------------------------------------------------------
// OBJ
// ---------------------------------------------------------------------------

export function parseObj(text: string): { segs: Seg[]; objs: Obj[]; warnings: string[] } {
  const verts: Array<[number, number, number]> = [];
  const groups = new Map<string, Set<number>>();
  let current = "default";
  groups.set(current, new Set());
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === "v") {
      verts.push([parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3])]);
    } else if (parts[0] === "o" || parts[0] === "g") {
      current = parts.slice(1).join(" ") || "default";
      if (!groups.has(current)) groups.set(current, new Set());
    } else if (parts[0] === "f") {
      const set = groups.get(current)!;
      for (const p of parts.slice(1)) {
        let idx = parseInt(p.split("/")[0], 10);
        if (idx < 0) idx = verts.length + idx + 1;
        if (idx >= 1) set.add(idx - 1);
      }
    }
  }
  const warnings: string[] = [];
  const segs: Seg[] = [];
  const objs: Obj[] = [];
  const named = [...groups.entries()].filter(([, s]) => s.size > 0);
  if (!named.length && verts.length) {
    groups.set("default", new Set(verts.map((_, i) => i)));
  }
  for (const [name, set] of groups) {
    if (!set.size) continue;
    const pts = [...set].map((i) => verts[i]).filter(Boolean);
    if (pts.length < 2) continue;
    const box = bboxXZ(pts.map((p) => [p[0], p[2]] as [number, number]));
    classifyBox(name.toLowerCase(), box, segs, objs);
  }
  if (named.length <= 1) warnings.push("OBJ has no named objects; geometry was grouped by bounding box. Trace or adjust walls in the editor.");
  return { segs, objs, warnings };
}

interface Box2 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  angle: number;
  length: number;
  width: number;
  cx: number;
  cy: number;
}

/** Oriented bounding box via PCA on the XZ footprint. */
export function bboxXZ(points: Array<[number, number]>): Box2 {
  const n = points.length;
  let cx = 0;
  let cy = 0;
  for (const [x, y] of points) {
    cx += x;
    cy += y;
  }
  cx /= n;
  cy /= n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of points) {
    sxx += (x - cx) ** 2;
    syy += (y - cy) ** 2;
    sxy += (x - cx) * (y - cy);
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const [x, y] of points) {
    const u = (x - cx) * c + (y - cy) * s;
    const v = -(x - cx) * s + (y - cy) * c;
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
    angle,
    length: maxU - minU,
    width: maxV - minV,
    cx: cx + ((minU + maxU) / 2) * c - ((minV + maxV) / 2) * s,
    cy: cy + ((minU + maxU) / 2) * s + ((minV + maxV) / 2) * c,
  };
}

function classifyBox(name: string, box: Box2, segs: Seg[], objs: Obj[]) {
  const thin = box.width < 0.45 && box.length > 0.6;
  const isWall = /wall/.test(name) || (!/table|chair|sofa|storage|door|window|counter|cabinet|refrigerator|stove|oven|sink|toilet|bed|television|fireplace|stair/.test(name) && thin && box.length > 1.2);
  const c = Math.cos(box.angle);
  const s = Math.sin(box.angle);
  if (/door/.test(name) || /window/.test(name) || /opening/.test(name)) {
    const kind = /door/.test(name) ? "door" : /window/.test(name) ? "window" : "opening";
    segs.push({ x1: box.cx - (c * box.length) / 2, y1: box.cy - (s * box.length) / 2, x2: box.cx + (c * box.length) / 2, y2: box.cy + (s * box.length) / 2, kind, thickness: Math.max(0.08, box.width) });
    return;
  }
  if (isWall) {
    segs.push({ x1: box.cx - (c * box.length) / 2, y1: box.cy - (s * box.length) / 2, x2: box.cx + (c * box.length) / 2, y2: box.cy + (s * box.length) / 2, kind: "wall", thickness: Math.max(0.1, Math.min(0.4, box.width)) });
    return;
  }
  if (/floor|ceiling/.test(name)) return;
  objs.push({ cx: box.cx, cy: box.cy, w: Math.max(0.3, box.length), d: Math.max(0.3, box.width), rotation: (box.angle * 180) / Math.PI, category: name });
}

// ---------------------------------------------------------------------------
// GLB (binary glTF 2.0)
// ---------------------------------------------------------------------------

type Vec3 = [number, number, number];
type M4 = number[];

function identity(): M4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mul(a: M4, b: M4): M4 {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

function trs(t?: number[], q?: number[], s?: number[]): M4 {
  const [x, y, z, w] = q || [0, 0, 0, 1];
  const [sx, sy, sz] = s || [1, 1, 1];
  const m = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
  for (let r = 0; r < 3; r++) {
    m[0 * 4 + r] *= sx;
    m[1 * 4 + r] *= sy;
    m[2 * 4 + r] *= sz;
  }
  const tt = t || [0, 0, 0];
  m[12] = tt[0];
  m[13] = tt[1];
  m[14] = tt[2];
  return m;
}

function apply(m: M4, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

export function parseGlb(buffer: ArrayBuffer): { segs: Seg[]; objs: Obj[]; warnings: string[] } {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("Not a GLB file.");
  let offset = 12;
  let json: any = null;
  let bin: ArrayBuffer | null = null;
  while (offset + 8 <= buffer.byteLength) {
    const len = dv.getUint32(offset, true);
    const type = dv.getUint32(offset + 4, true);
    const start = offset + 8;
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, start, len)));
    else if (type === 0x004e4942) bin = buffer.slice(start, start + len);
    offset = start + len;
  }
  if (!json) throw new Error("GLB has no JSON chunk.");
  const warnings: string[] = [];
  const segs: Seg[] = [];
  const objs: Obj[] = [];

  const readPositions = (accIdx: number): Vec3[] => {
    const acc = json.accessors[accIdx];
    if (!acc || acc.type !== "VEC3") return [];
    if (acc.componentType !== 5126) {
      warnings.push("Skipped non-float vertex data.");
      return [];
    }
    const bv = json.bufferViews[acc.bufferView];
    if (!bv || !bin) return [];
    const stride = bv.byteStride || 12;
    const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const view = new DataView(bin);
    const out: Vec3[] = [];
    for (let i = 0; i < acc.count; i++) {
      const o = base + i * stride;
      out.push([view.getFloat32(o, true), view.getFloat32(o + 4, true), view.getFloat32(o + 8, true)]);
    }
    return out;
  };

  const nodes: any[] = json.nodes || [];
  const sceneIdx = json.scene ?? 0;
  const roots: number[] = json.scenes?.[sceneIdx]?.nodes ?? nodes.map((_: unknown, i: number) => i);
  let visited = 0;
  const walk = (idx: number, parent: M4, inheritedName: string) => {
    if (visited++ > 5000) return;
    const node = nodes[idx];
    if (!node) return;
    const local = node.matrix ? (node.matrix as M4) : trs(node.translation, node.rotation, node.scale);
    const world = mul(parent, local);
    const name = String(node.name || inheritedName || "");
    if (node.mesh !== undefined && json.meshes?.[node.mesh]) {
      const pts: Array<[number, number]> = [];
      for (const prim of json.meshes[node.mesh].primitives || []) {
        if (prim.attributes?.POSITION === undefined) continue;
        for (const p of readPositions(prim.attributes.POSITION)) {
          const w = apply(world, p);
          pts.push([w[0], w[2]]);
        }
      }
      if (pts.length >= 2) classifyBox((name + " " + (json.meshes[node.mesh].name || "")).toLowerCase(), bboxXZ(pts), segs, objs);
    }
    for (const c of node.children || []) walk(c, world, name);
  };
  for (const r of roots) walk(r, identity(), "");
  if (!segs.length && !objs.length) warnings.push("No mesh geometry found in the GLB.");
  return { segs, objs, warnings };
}

// ---------------------------------------------------------------------------
// USDZ (zip) -> USDA text / RoomPlan JSON inside
// ---------------------------------------------------------------------------

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot decompress USDZ archives.");
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buffer: ArrayBuffer): Promise<Record<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  // find end of central directory
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a valid USDZ/zip archive.");
  const count = dv.getUint16(eocd + 10, true);
  let cd = dv.getUint32(eocd + 16, true);
  const out: Record<string, Uint8Array> = {};
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(cd, true) !== 0x02014b50) break;
    const method = dv.getUint16(cd + 10, true);
    const csize = dv.getUint32(cd + 20, true);
    const nameLen = dv.getUint16(cd + 28, true);
    const extraLen = dv.getUint16(cd + 30, true);
    const commentLen = dv.getUint16(cd + 32, true);
    const local = dv.getUint32(cd + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(cd + 46, cd + 46 + nameLen));
    const lNameLen = dv.getUint16(local + 26, true);
    const lExtraLen = dv.getUint16(local + 28, true);
    const dataStart = local + 30 + lNameLen + lExtraLen;
    const comp = bytes.subarray(dataStart, dataStart + csize);
    if (method === 0) out[name] = comp;
    else if (method === 8) out[name] = await inflateRaw(comp);
    cd += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Parse ASCII USDA: Xform/Cube prims with translate, rotateY, scale and RoomPlan-style names. */
export function parseUsda(text: string): { segs: Seg[]; objs: Obj[]; warnings: string[] } {
  const warnings: string[] = [];
  const segs: Seg[] = [];
  const objs: Obj[] = [];
  const meters = /metersPerUnit\s*=\s*([0-9.]+)/.exec(text);
  const unit = meters ? parseFloat(meters[1]) : 1;
  const upZ = /upAxis\s*=\s*"Z"/.test(text);
  const re = /def\s+(?:Xform|Cube|Mesh)\s+"([^"]+)"[^{]*\{([\s\S]*?)\n\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const name = m[1].toLowerCase();
    const body = m[2];
    const tr = /xformOp:translate\s*=\s*\(([-0-9.eE]+),\s*([-0-9.eE]+),\s*([-0-9.eE]+)\)/.exec(body);
    const sc = /xformOp:scale\s*=\s*\(([-0-9.eE]+),\s*([-0-9.eE]+),\s*([-0-9.eE]+)\)/.exec(body);
    const rot = /xformOp:rotate[YZ]\s*=\s*([-0-9.eE]+)/.exec(body);
    if (!tr) continue;
    const tx = parseFloat(tr[1]) * unit;
    const ty = parseFloat(tr[2]) * unit;
    const tz = parseFloat(tr[3]) * unit;
    const cx = tx;
    const cy = upZ ? ty : tz;
    const sx = sc ? Math.abs(parseFloat(sc[1])) * unit : 1;
    const sy = sc ? Math.abs(parseFloat(sc[2])) * unit : 1;
    const sz = sc ? Math.abs(parseFloat(sc[3])) * unit : 1;
    const length = sx * (/cube/.test(m[0].slice(0, 12).toLowerCase()) || sc ? 1 : 1) * (sc ? 1 : 1);
    const depth = upZ ? sy : sz;
    const angle = rot ? parseFloat(rot[1]) : 0;
    const rad = (angle * Math.PI) / 180;
    const horiz = sc ? length : 1;
    const thick = sc ? Math.max(0.05, Math.min(depth, horiz)) : 0.5;
    if (/wall|door|window|opening/.test(name)) {
      const kind = /door/.test(name) ? "door" : /window/.test(name) ? "window" : /opening/.test(name) ? "opening" : "wall";
      const L = sc ? Math.max(sx, depth) : 1;
      segs.push({ x1: cx - (Math.cos(rad) * L) / 2, y1: cy - (Math.sin(rad) * L) / 2, x2: cx + (Math.cos(rad) * L) / 2, y2: cy + (Math.sin(rad) * L) / 2, kind, thickness: thick < 0.5 ? thick : 0.15 });
    } else if (!/floor|ceiling/.test(name)) {
      objs.push({ cx, cy, w: sc ? sx : 0.8, d: sc ? depth : 0.8, rotation: angle, category: name });
    }
  }
  if (!segs.length && !objs.length) warnings.push("No named geometry found in the USDA layer.");
  return { segs, objs, warnings };
}

export async function parseUsdz(buffer: ArrayBuffer): Promise<{ segs: Seg[]; objs: Obj[]; warnings: string[]; inner: string }> {
  const files = await unzip(buffer);
  const names = Object.keys(files);
  const jsonName = names.find((n) => n.toLowerCase().endsWith(".json"));
  if (jsonName) {
    const data = JSON.parse(new TextDecoder().decode(files[jsonName]));
    if (isRoomPlanJson(data)) return { ...parseRoomPlanJson(data), inner: jsonName };
  }
  const usda = names.find((n) => /\.(usda|usd)$/i.test(n) && new TextDecoder().decode(files[n].subarray(0, 8)).startsWith("#usda"));
  if (usda) return { ...parseUsda(new TextDecoder().decode(files[usda])), inner: usda };
  const usdc = names.find((n) => /\.(usdc|usd)$/i.test(n));
  if (usdc) {
    // Binary crate: recover prim names is unreliable; fall back to extracting readable transform-free hints.
    return { segs: [], objs: [], warnings: ["This USDZ stores binary USD (USDC), which browsers cannot decode reliably. Export RoomPlan JSON, GLB or OBJ from your scanning app (Polycam: Export → GLB/OBJ), or trace over a floor-plan image."], inner: usdc };
  }
  return { segs: [], objs: [], warnings: ["No USD or JSON layer found inside the USDZ archive."], inner: "" };
}

// ---------------------------------------------------------------------------
// Assemble into a FloorPlan
// ---------------------------------------------------------------------------

function seatsFromSize(w: number, d: number): number {
  const a = Math.max(w, d);
  const b = Math.min(w, d);
  if (a < 0.85) return 2;
  if (a < 1.3 && b < 1.3) return 4;
  if (a < 2.0) return 6;
  if (a < 2.8) return 8;
  return 10;
}

export function assemblePlan(
  segs: Seg[],
  objs: Obj[],
  opts: { venueId: string; venueName: string; format: string; warnings?: string[]; unitScale?: number }
): ImportResult {
  const warnings = [...(opts.warnings || [])];
  const scale = opts.unitScale ?? 1;
  const plan = emptyPlan(opts.venueId, opts.venueName);
  plan.source = "lidar";
  const S = (v: number) => v * scale;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const s of segs) {
    xs.push(S(s.x1), S(s.x2));
    ys.push(S(s.y1), S(s.y2));
  }
  for (const o of objs) {
    xs.push(S(o.cx) - S(o.w) / 2, S(o.cx) + S(o.w) / 2);
    ys.push(S(o.cy) - S(o.d) / 2, S(o.cy) + S(o.d) / 2);
  }
  if (!xs.length) {
    warnings.push("Nothing usable was detected. Start from a template or trace a floor plan instead.");
    return { plan, report: { format: opts.format, walls: 0, tables: 0, objects: 0, doors: 0, windows: 0, scaleNote: "No geometry", warnings } };
  }
  const margin = 0.6;
  const minX = Math.min(...xs) - margin;
  const minY = Math.min(...ys) - margin;
  const maxX = Math.max(...xs) + margin;
  const maxY = Math.max(...ys) + margin;
  plan.widthM = Math.max(4, Math.ceil((maxX - minX) * 10) / 10);
  plan.heightM = Math.max(4, Math.ceil((maxY - minY) * 10) / 10);
  const walls: FloorWall[] = segs.map((s, i) => ({
    id: "scan_w" + i,
    x1: round2(S(s.x1) - minX),
    y1: round2(S(s.y1) - minY),
    x2: round2(S(s.x2) - minX),
    y2: round2(S(s.y2) - minY),
    thickness: Math.max(0.08, S(s.thickness)),
    kind: s.kind,
  }));
  plan.walls = walls;
  const areas: FloorArea[] = [];
  const tables: FloorTable[] = [];
  let tableN = 0;
  let ignored = 0;
  for (const o of objs) {
    const cat = o.category.toLowerCase();
    const w = S(o.w);
    const d = S(o.d);
    const cx = S(o.cx) - minX;
    const cy = S(o.cy) - minY;
    if (/table|dining/.test(cat) || (/unknown|default|mesh|object/.test(cat) && w >= 0.5 && w <= 3.5 && d >= 0.45 && d <= 2.2)) {
      tableN++;
      const seats = seatsFromSize(w, d);
      const def = tableDefaultsForSeats(seats);
      tables.push({
        id: uid("scan_t"),
        label: "T" + tableN,
        shape: Math.abs(w - d) < 0.15 ? (seats <= 2 ? "round" : "square") : "rect",
        seats,
        minParty: def.minParty,
        maxParty: seats,
        x: round2(cx),
        y: round2(cy),
        w: round2(Math.max(0.5, w)),
        h: round2(Math.max(0.5, d)),
        rotation: Math.round(o.rotation),
        areaId: null,
        joinGroup: null,
        active: true,
      });
    } else if (/counter|bar|storage|cabinet/.test(cat) && Math.max(w, d) > 1.2) {
      areas.push({ id: uid("scan_a"), name: /bar/.test(cat) ? "Bar" : "Counter", kind: "bar", x: round2(cx - w / 2), y: round2(cy - d / 2), w: round2(w), h: round2(d) });
    } else {
      ignored++;
    }
  }
  if (!tables.length) warnings.push("No tables were recognised in the scan. Add tables in the editor, or keep scanned objects as reference.");
  plan.tables = tables;
  if (areas.length) plan.areas = areas;
  const doors = walls.filter((w) => w.kind === "door").length;
  const windows = walls.filter((w) => w.kind === "window").length;
  return {
    plan,
    report: {
      format: opts.format,
      walls: walls.filter((w) => !w.kind || w.kind === "wall").length,
      tables: tables.length,
      objects: ignored,
      doors,
      windows,
      scaleNote: scale === 1 ? "Metric scan units used directly (1 unit = 1 m)." : "Scaled by " + scale,
      warnings,
    },
  };
}

function round2(v: number) {
  return Math.round(v * 100) / 100;
}

export async function importScanFile(file: { name: string; buffer: ArrayBuffer; text?: string }, venue: { venueId: string; venueName: string }): Promise<ImportResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".json")) {
    const data = JSON.parse(file.text ?? new TextDecoder().decode(file.buffer));
    if (!isRoomPlanJson(data)) throw new Error("This JSON is not a RoomPlan capture (no walls/objects).");
    const r = parseRoomPlanJson(data);
    return assemblePlan(r.segs, r.objs, { ...venue, format: "RoomPlan JSON", warnings: r.warnings });
  }
  if (lower.endsWith(".obj")) {
    const r = parseObj(file.text ?? new TextDecoder().decode(file.buffer));
    return assemblePlan(r.segs, r.objs, { ...venue, format: "OBJ mesh", warnings: r.warnings });
  }
  if (lower.endsWith(".glb")) {
    const r = parseGlb(file.buffer);
    return assemblePlan(r.segs, r.objs, { ...venue, format: "GLB mesh", warnings: r.warnings });
  }
  if (lower.endsWith(".gltf")) {
    throw new Error("Please export a binary .glb (glTF embedded) rather than .gltf.");
  }
  if (lower.endsWith(".usdz") || lower.endsWith(".zip")) {
    const r = await parseUsdz(file.buffer);
    return assemblePlan(r.segs, r.objs, { ...venue, format: "USDZ (" + (r.inner || "archive") + ")", warnings: r.warnings });
  }
  throw new Error("Unsupported scan format. Use USDZ, GLB, OBJ or RoomPlan JSON.");
}
