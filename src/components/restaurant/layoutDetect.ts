// Assisted layout drafting from floor-plan images / photos.
// 1) If a vision model is configured on the server, /api/floor-detect returns a structured draft.
// 2) Otherwise a local computer-vision pass finds dark line segments (walls) and compact blobs (tables).
// 3) If nothing confident is found, the caller falls back to manual tracing over the image.

export interface DraftWall {
  x1: number; // normalized 0..1 of image width
  y1: number;
  x2: number;
  y2: number;
}
export interface DraftTable {
  x: number; // normalized centre
  y: number;
  w: number;
  h: number;
  shape: "round" | "square" | "rect";
  seats?: number;
}
export interface LayoutDraft {
  walls: DraftWall[];
  tables: DraftTable[];
  method: "vision-model" | "local-cv" | "none";
  note: string;
}

interface Raster {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

function gray(img: Raster): Float32Array {
  const g = new Float32Array(img.width * img.height);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    g[i] = 0.299 * img.data[p] + 0.587 * img.data[p + 1] + 0.114 * img.data[p + 2];
  }
  return g;
}

/** Otsu threshold. */
export function otsu(g: Float32Array): number {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < g.length; i++) hist[Math.max(0, Math.min(255, Math.round(g[i])))]++;
  const total = g.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = i;
    }
  }
  return thr;
}

/**
 * Detect axis-aligned wall segments by scanning rows/columns for long dark runs,
 * and tables as compact dark-outline blobs. Works best on clean architectural plans.
 */
export function detectLayoutLocally(img: Raster): LayoutDraft {
  const { width: W, height: H } = img;
  const g = gray(img);
  const thr = Math.min(otsu(g), 150);
  const dark = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) dark[i] = g[i] <= Math.max(thr, 1) && g[i] < 200 ? 1 : 0;

  const minWall = Math.max(12, Math.round(Math.min(W, H) * 0.12));
  const walls: DraftWall[] = [];

  // Horizontal runs
  const hLines: Array<{ y: number; x1: number; x2: number }> = [];
  for (let y = 0; y < H; y++) {
    let start = -1;
    for (let x = 0; x <= W; x++) {
      const on = x < W && (dark[y * W + x] || (y + 1 < H && dark[(y + 1) * W + x]));
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= minWall) hLines.push({ y, x1: start, x2: x });
        start = -1;
      }
    }
  }
  // merge adjacent rows
  const mergedH: Array<{ y: number; x1: number; x2: number; rows: number }> = [];
  for (const l of hLines) {
    const m = mergedH.find((k) => Math.abs(k.y + k.rows - l.y) <= 1 && Math.min(k.x2, l.x2) - Math.max(k.x1, l.x1) > 0.7 * Math.min(k.x2 - k.x1, l.x2 - l.x1));
    if (m) {
      m.rows = l.y - m.y + 1;
      m.x1 = Math.min(m.x1, l.x1);
      m.x2 = Math.max(m.x2, l.x2);
    } else mergedH.push({ ...l, rows: 1 });
  }
  for (const m of mergedH) {
    if (m.rows > Math.max(14, H * 0.05)) continue; // filled blocks are not walls
    const y = m.y + m.rows / 2;
    walls.push({ x1: m.x1 / W, y1: y / H, x2: m.x2 / W, y2: y / H });
  }

  const vLines: Array<{ x: number; y1: number; y2: number }> = [];
  for (let x = 0; x < W; x++) {
    let start = -1;
    for (let y = 0; y <= H; y++) {
      const on = y < H && (dark[y * W + x] || (x + 1 < W && dark[y * W + x + 1]));
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= minWall) vLines.push({ x, y1: start, y2: y });
        start = -1;
      }
    }
  }
  const mergedV: Array<{ x: number; y1: number; y2: number; cols: number }> = [];
  for (const l of vLines) {
    const m = mergedV.find((k) => Math.abs(k.x + k.cols - l.x) <= 1 && Math.min(k.y2, l.y2) - Math.max(k.y1, l.y1) > 0.7 * Math.min(k.y2 - k.y1, l.y2 - l.y1));
    if (m) {
      m.cols = l.x - m.x + 1;
      m.y1 = Math.min(m.y1, l.y1);
      m.y2 = Math.max(m.y2, l.y2);
    } else mergedV.push({ ...l, cols: 1 });
  }
  for (const m of mergedV) {
    if (m.cols > Math.max(14, W * 0.05)) continue;
    const x = m.x + m.cols / 2;
    walls.push({ x1: x / W, y1: m.y1 / H, x2: x / W, y2: m.y2 / H });
  }

  // Tables: connected components of dark pixels that are compact (not lines), within plausible size.
  const seen = new Uint8Array(W * H);
  const tables: DraftTable[] = [];
  const stack: number[] = [];
  const minSide = Math.max(6, Math.min(W, H) * 0.025);
  const maxSide = Math.min(W, H) * 0.25;
  for (let i = 0; i < dark.length; i++) {
    if (!dark[i] || seen[i]) continue;
    let minX = W, maxX = 0, minY = H, maxY = 0, count = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % W;
      const py = (p - px) / W;
      count++;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      const nb = [p - 1, p + 1, p - W, p + W];
      for (const q of nb) {
        if (q < 0 || q >= dark.length || seen[q] || !dark[q]) continue;
        if ((q === p - 1 && px === 0) || (q === p + 1 && px === W - 1)) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (bw < minSide || bh < minSide || bw > maxSide || bh > maxSide) continue;
    const aspect = Math.max(bw, bh) / Math.min(bw, bh);
    if (aspect > 3) continue;
    const fill = count / (bw * bh);
    // outlined shapes have low fill; solid icons medium-high. Exclude noise.
    if (fill < 0.08) continue;
    const round = aspect < 1.2 && fill < 0.85 && fill > 0.5 ? true : aspect < 1.2 && fill < 0.8;
    tables.push({ x: (minX + maxX + 1) / 2 / W, y: (minY + maxY + 1) / 2 / H, w: bw / W, h: bh / H, shape: aspect < 1.2 ? (round ? "round" : "square") : "rect" });
  }

  const confident = walls.length >= 2 || tables.length >= 2;
  return {
    walls: walls.slice(0, 80),
    tables: tables.slice(0, 120),
    method: confident ? "local-cv" : "none",
    note: confident
      ? "Local detection drafted " + walls.length + " wall segments and " + tables.length + " table candidates. Review and adjust in the editor."
      : "Automatic detection was not confident on this image. Use it as a trace background and draw walls and tables manually.",
  };
}

export function sanitizeModelDraft(raw: unknown): LayoutDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { walls?: unknown; tables?: unknown };
  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(1, v)) : null);
  const walls: DraftWall[] = [];
  for (const w of Array.isArray(r.walls) ? r.walls : []) {
    const o = w as Record<string, unknown>;
    const x1 = num(o.x1), y1 = num(o.y1), x2 = num(o.x2), y2 = num(o.y2);
    if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
    walls.push({ x1, y1, x2, y2 });
  }
  const tables: DraftTable[] = [];
  for (const t of Array.isArray(r.tables) ? r.tables : []) {
    const o = t as Record<string, unknown>;
    const x = num(o.x), y = num(o.y), w = num(o.w), h = num(o.h);
    if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) continue;
    const shape = o.shape === "round" || o.shape === "rect" ? o.shape : "square";
    const seats = typeof o.seats === "number" && o.seats > 0 ? Math.min(20, Math.round(o.seats)) : undefined;
    tables.push({ x, y, w, h, shape, seats });
  }
  if (!walls.length && !tables.length) return null;
  return { walls, tables, method: "vision-model", note: "AI vision drafted " + walls.length + " walls and " + tables.length + " tables. Review and adjust in the editor." };
}
