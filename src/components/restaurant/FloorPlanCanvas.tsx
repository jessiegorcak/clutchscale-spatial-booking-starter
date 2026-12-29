"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AREA_COLORS,
  STATUS_COLORS,
  type FloorPlan,
  type TableAvailability,
  type TableStatus,
} from "./floorPlan";

export type ViewMode = "iso" | "top";
export type EditorTool = "select" | "wall" | "area" | "table";

export interface EditorApi {
  tool: EditorTool;
  selected: { type: "table" | "area" | "wall"; id: string } | null;
  onSelect: (sel: { type: "table" | "area" | "wall"; id: string } | null) => void;
  onMoveTable: (id: string, x: number, y: number, done: boolean) => void;
  onMoveArea: (id: string, x: number, y: number, done: boolean) => void;
  onMoveWall: (id: string, dx: number, dy: number, done: boolean) => void;
  onDrawWall: (x1: number, y1: number, x2: number, y2: number) => void;
  onDrawArea: (x: number, y: number, w: number, h: number) => void;
  onPlaceTable: (x: number, y: number) => void;
  areaKindColor?: string;
}

interface Props {
  plan: FloorPlan;
  mode: ViewMode;
  availability?: TableAvailability[];
  selectedTableIds?: string[];
  joinHighlightIds?: string[];
  onTableClick?: (id: string) => void;
  editor?: EditorApi | null;
  showLabels?: boolean;
  backgroundOverrideOpacity?: number;
  className?: string;
  /** called with image pixel coords when calibrating scale */
  calibration?: { points: Array<{ x: number; y: number }>; onPoint: (px: number, py: number) => void } | null;
  ariaLabel?: string;
}

const PX = 56; // px per metre

export function FloorPlanCanvas({
  plan,
  mode,
  availability,
  selectedTableIds = [],
  joinHighlightIds = [],
  onTableClick,
  editor,
  showLabels = true,
  calibration,
  className,
  ariaLabel,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const W = plan.widthM * PX;
  const H = plan.heightM * PX;
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const dragRef = useRef<null | { type: "table" | "area" | "wall" | "draw"; id?: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }>(null);
  const [zoom, setZoom] = useState(1);

  const statusOf = useMemo(() => {
    const m = new Map<string, TableAvailability>();
    for (const a of availability || []) m.set(a.tableId, a);
    return m;
  }, [availability]);

  const toMeters = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const ctm = svg.getScreenCTM();
      if (!ctm) return { x: 0, y: 0 };
      const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
      return { x: pt.x / PX, y: pt.y / PX };
    },
    []
  );

  const bg = plan.background;

  const onPointerDownBg = (e: React.PointerEvent) => {
    const p = toMeters(e.clientX, e.clientY);
    if (calibration) {
      if (!bg) return;
      const px = ((p.x - bg.x) / bg.metersPerPixel);
      const py = ((p.y - bg.y) / bg.metersPerPixel);
      calibration.onPoint(px, py);
      return;
    }
    if (!editor) return;
    if (editor.tool === "wall" || editor.tool === "area") {
      dragRef.current = { type: "draw", startX: p.x, startY: p.y, origX: p.x, origY: p.y, moved: false };
      setDraft({ x1: p.x, y1: p.y, x2: p.x, y2: p.y });
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } else if (editor.tool === "table") {
      editor.onPlaceTable(p.x, p.y);
    } else {
      editor.onSelect(null);
    }
  };

  const startDrag = (e: React.PointerEvent, type: "table" | "area" | "wall", id: string, origX: number, origY: number) => {
    if (!editor || editor.tool !== "select") return;
    e.stopPropagation();
    const p = toMeters(e.clientX, e.clientY);
    dragRef.current = { type, id, startX: p.x, startY: p.y, origX, origY, moved: false };
    editor.onSelect({ type, id });
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toMeters(e.clientX, e.clientY);
    const dx = p.x - d.startX;
    const dy = p.y - d.startY;
    if (Math.abs(dx) + Math.abs(dy) > 0.03) d.moved = true;
    if (d.type === "draw") {
      setDraft({ x1: d.startX, y1: d.startY, x2: p.x, y2: p.y });
    } else if (d.type === "table" && d.id) {
      editor?.onMoveTable(d.id, d.origX + dx, d.origY + dy, false);
    } else if (d.type === "area" && d.id) {
      editor?.onMoveArea(d.id, d.origX + dx, d.origY + dy, false);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    const p = toMeters(e.clientX, e.clientY);
    if (d.type === "draw" && editor) {
      const x1 = d.startX, y1 = d.startY, x2 = p.x, y2 = p.y;
      if (editor.tool === "wall" && Math.hypot(x2 - x1, y2 - y1) > 0.3) editor.onDrawWall(x1, y1, x2, y2);
      if (editor.tool === "area" && Math.abs(x2 - x1) > 0.4 && Math.abs(y2 - y1) > 0.4) editor.onDrawArea(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      setDraft(null);
    } else if (d.type === "table" && d.id) {
      editor?.onMoveTable(d.id, d.origX + (p.x - d.startX), d.origY + (p.y - d.startY), true);
    } else if (d.type === "area" && d.id) {
      editor?.onMoveArea(d.id, d.origX + (p.x - d.startX), d.origY + (p.y - d.startY), true);
    } else if (d.type === "wall" && d.id && d.moved) {
      editor?.onMoveWall(d.id, p.x - d.startX, p.y - d.startY, true);
    }
  };

  const iso = mode === "iso";
  const lift = iso ? 10 : 0;

  return (
    <div className={"relative h-full w-full overflow-hidden " + (className || "")} data-view-mode={mode}>
      <div
        className="flex h-full w-full items-center justify-center"
        style={{
          perspective: iso ? "1800px" : undefined,
          transition: "transform 600ms cubic-bezier(.2,.8,.2,1)",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            transform: iso ? "rotateX(52deg) rotateZ(-24deg) scale(" + 0.78 * zoom + ")" : "scale(" + zoom + ")",
            transformStyle: "preserve-3d",
            transition: "transform 700ms cubic-bezier(.2,.8,.2,1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg
            ref={svgRef}
            viewBox={"-20 -20 " + (W + 40) + " " + (H + 40)}
            preserveAspectRatio="xMidYMid meet"
            className="h-full w-full touch-none select-none"
            role="img"
            aria-label={ariaLabel || plan.venueName + " floor plan"}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              dragRef.current = null;
              setDraft(null);
            }}
          >
            <defs>
              <pattern id="fp-grid" width={PX} height={PX} patternUnits="userSpaceOnUse">
                <path d={"M " + PX + " 0 L 0 0 0 " + PX} fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
              </pattern>
              <pattern id="fp-wood" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(0)">
                <rect width="28" height="28" fill="#0d1219" />
                <path d="M0 14 H28" stroke="rgba(255,255,255,0.025)" strokeWidth="1" />
              </pattern>
              <filter id="fp-shadow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx={iso ? 6 : 0} dy={iso ? 10 : 4} stdDeviation="5" floodColor="#000" floodOpacity="0.55" />
              </filter>
              <filter id="fp-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <linearGradient id="fp-slab" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#141b26" />
                <stop offset="1" stopColor="#0a0e14" />
              </linearGradient>
            </defs>

            {/* slab with thickness for 2.5D */}
            {iso && <rect x={10} y={14} width={W} height={H} rx={10} fill="#05070b" />}
            <rect x={0} y={0} width={W} height={H} rx={10} fill="url(#fp-slab)" stroke="rgba(255,255,255,0.08)" filter="url(#fp-shadow)" onPointerDown={onPointerDownBg} style={{ cursor: editor || calibration ? "crosshair" : "default" }} />
            <rect x={0} y={0} width={W} height={H} rx={10} fill="url(#fp-wood)" pointerEvents="none" opacity={0.6} />

            {bg && (
              <image
                href={bg.dataUrl}
                x={bg.x * PX}
                y={bg.y * PX}
                width={bg.pxW * bg.metersPerPixel * PX}
                height={bg.pxH * bg.metersPerPixel * PX}
                opacity={bg.opacity}
                preserveAspectRatio="none"
                pointerEvents="none"
                data-testid="trace-background"
              />
            )}
            <rect x={0} y={0} width={W} height={H} fill="url(#fp-grid)" pointerEvents="none" />

            {/* areas */}
            {plan.areas.map((a) => {
              const sel = editor?.selected?.type === "area" && editor.selected.id === a.id;
              return (
                <g
                  key={a.id}
                  onPointerDown={(e) => startDrag(e, "area", a.id, a.x, a.y)}
                  style={{ cursor: editor?.tool === "select" ? "move" : undefined }}
                  data-area={a.id}
                >
                  <rect x={a.x * PX} y={a.y * PX} width={a.w * PX} height={a.h * PX} rx={8} fill={AREA_COLORS[a.kind] || AREA_COLORS.dining} opacity={0.82} stroke={sel ? "#c8ff3d" : "rgba(255,255,255,0.08)"} strokeWidth={sel ? 2.5 : 1} pointerEvents={editor ? "auto" : "none"} />
                  <text x={a.x * PX + 10} y={a.y * PX + 18} fill="rgba(226,232,240,0.55)" fontSize={11} fontFamily="ui-monospace, monospace" letterSpacing="1.5" pointerEvents="none">
                    {a.name.toUpperCase()}
                  </text>
                </g>
              );
            })}

            {/* walls */}
            {plan.walls.map((w) => {
              const sel = editor?.selected?.type === "wall" && editor.selected.id === w.id;
              const stroke = w.kind === "window" ? "#7dd3fc" : w.kind === "door" ? "#fcd34d" : w.kind === "opening" ? "#64748b" : "#cbd5e1";
              return (
                <g key={w.id} onPointerDown={(e) => startDrag(e, "wall", w.id, 0, 0)} style={{ cursor: editor?.tool === "select" ? "move" : undefined }} data-wall={w.id}>
                  <line x1={w.x1 * PX} y1={w.y1 * PX} x2={w.x2 * PX} y2={w.y2 * PX} stroke="transparent" strokeWidth={16} pointerEvents={editor ? "stroke" : "none"} />
                  {iso && <line x1={w.x1 * PX + 4} y1={w.y1 * PX + 6} x2={w.x2 * PX + 4} y2={w.y2 * PX + 6} stroke="#000" strokeOpacity={0.45} strokeWidth={Math.max(3, w.thickness * PX)} strokeLinecap="square" pointerEvents="none" />}
                  <line
                    x1={w.x1 * PX}
                    y1={w.y1 * PX}
                    x2={w.x2 * PX}
                    y2={w.y2 * PX}
                    stroke={sel ? "#c8ff3d" : stroke}
                    strokeOpacity={w.kind === "opening" ? 0.5 : 0.85}
                    strokeWidth={Math.max(3, w.thickness * PX)}
                    strokeDasharray={w.kind === "opening" ? "6 6" : w.kind === "door" ? "10 4" : undefined}
                    strokeLinecap="square"
                    pointerEvents="none"
                  />
                </g>
              );
            })}

            {draft && editor?.tool === "wall" && <line x1={draft.x1 * PX} y1={draft.y1 * PX} x2={draft.x2 * PX} y2={draft.y2 * PX} stroke="#c8ff3d" strokeWidth={4} strokeDasharray="6 4" pointerEvents="none" />}
            {draft && editor?.tool === "area" && (
              <rect x={Math.min(draft.x1, draft.x2) * PX} y={Math.min(draft.y1, draft.y2) * PX} width={Math.abs(draft.x2 - draft.x1) * PX} height={Math.abs(draft.y2 - draft.y1) * PX} fill="rgba(200,255,61,0.12)" stroke="#c8ff3d" strokeDasharray="6 4" pointerEvents="none" />
            )}

            {/* tables */}
            {plan.tables.map((t) => {
              const av = statusOf.get(t.id);
              const status: TableStatus = editor ? (t.active ? "available" : "inactive") : av?.status ?? (t.active ? "available" : "inactive");
              const color = editor ? "#e2e8f0" : STATUS_COLORS[status];
              const selected = selectedTableIds.includes(t.id) || (editor?.selected?.type === "table" && editor.selected.id === t.id);
              const joinHi = joinHighlightIds.includes(t.id);
              const clickable = !editor && (status === "available" || status === "joinable" || status === "too_small" || status === "too_large" || status === "held" || status === "booked");
              const dim = !editor && (status === "too_small" || status === "too_large" || status === "inactive");
              const cx = t.x * PX;
              const cy = t.y * PX - (iso ? lift * 0.6 : 0);
              const w = t.w * PX;
              const h = t.h * PX;
              const hovered = hoverId === t.id;
              return (
                <g
                  key={t.id}
                  transform={"translate(" + cx + " " + cy + ") rotate(" + t.rotation + ")"}
                  opacity={dim ? 0.55 : 1}
                  onPointerEnter={() => setHoverId(t.id)}
                  onPointerLeave={() => setHoverId(null)}
                  onPointerDown={(e) => {
                    if (editor) startDrag(e, "table", t.id, t.x, t.y);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!editor && onTableClick && clickable) onTableClick(t.id);
                  }}
                  style={{ cursor: editor ? (editor.tool === "select" ? "move" : "default") : "pointer", transition: "opacity 200ms" }}
                  role="button"
                  tabIndex={0}
                  aria-label={"Table " + t.label + ", " + t.seats + " seats, " + status.replace("_", " ")}
                  data-table-id={t.id}
                  data-table-label={t.label}
                  data-status={status}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && !editor && onTableClick) {
                      e.preventDefault();
                      onTableClick(t.id);
                    }
                  }}
                >
                  {/* chairs */}
                  <Chairs shape={t.shape} seats={t.seats} w={w} h={h} color={color} />
                  {/* extrusion */}
                  {iso &&
                    (t.shape === "round" ? (
                      <ellipse cx={3} cy={7} rx={w / 2} ry={h / 2} fill="#05070a" opacity={0.8} />
                    ) : (
                      <rect x={-w / 2 + 3} y={-h / 2 + 7} width={w} height={h} rx={t.shape === "booth" ? 10 : 5} fill="#05070a" opacity={0.8} />
                    ))}
                  {selected && (
                    <circle cx={0} cy={0} r={Math.max(w, h) / 2 + 16} fill="none" stroke="#c8ff3d" strokeWidth={2.5} strokeDasharray="5 4" filter="url(#fp-glow)" />
                  )}
                  {joinHi && !selected && <circle cx={0} cy={0} r={Math.max(w, h) / 2 + 14} fill="none" stroke="#38bdf8" strokeWidth={2} strokeDasharray="3 4" />}
                  {t.shape === "round" ? (
                    <ellipse cx={0} cy={0} rx={w / 2} ry={h / 2} fill={hovered ? "#1f2937" : "#161d28"} stroke={color} strokeWidth={selected ? 4 : 2.5} />
                  ) : (
                    <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={t.shape === "booth" ? 10 : t.shape === "bar" ? w / 2 : 6} fill={t.shape === "booth" ? "#1d1a24" : hovered ? "#1f2937" : "#161d28"} stroke={color} strokeWidth={selected ? 4 : 2.5} />
                  )}
                  {/* status fill tint */}
                  {t.shape === "round" ? (
                    <ellipse cx={0} cy={0} rx={w / 2 - 3} ry={h / 2 - 3} fill={color} opacity={selected ? 0.42 : 0.2} pointerEvents="none" />
                  ) : (
                    <rect x={-w / 2 + 3} y={-h / 2 + 3} width={Math.max(0, w - 6)} height={Math.max(0, h - 6)} rx={4} fill={color} opacity={selected ? 0.42 : 0.2} pointerEvents="none" />
                  )}
                  {showLabels && (
                    <g transform={"rotate(" + -t.rotation + ")"} pointerEvents="none">
                      <text x={0} y={t.shape === "bar" ? 3 : -1} textAnchor="middle" fill="#f8fafc" fontSize={t.shape === "bar" ? 9 : 13} fontWeight={700}>
                        {t.label}
                      </text>
                      {t.shape !== "bar" && (
                        <text x={0} y={12} textAnchor="middle" fill={color} fontSize={9.5} fontWeight={600}>
                          {t.seats} {t.seats === 1 ? "seat" : "seats"}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}

            {/* calibration markers */}
            {calibration &&
              bg &&
              calibration.points.map((p, i) => (
                <g key={i} pointerEvents="none">
                  <circle cx={(bg.x + p.x * bg.metersPerPixel) * PX} cy={(bg.y + p.y * bg.metersPerPixel) * PX} r={7} fill="#c8ff3d" stroke="#000" strokeWidth={2} />
                  <text x={(bg.x + p.x * bg.metersPerPixel) * PX + 10} y={(bg.y + p.y * bg.metersPerPixel) * PX - 8} fill="#c8ff3d" fontSize={12} fontWeight={700}>
                    {i === 0 ? "A" : "B"}
                  </text>
                </g>
              ))}
            {calibration && bg && calibration.points.length === 2 && (
              <line
                x1={(bg.x + calibration.points[0].x * bg.metersPerPixel) * PX}
                y1={(bg.y + calibration.points[0].y * bg.metersPerPixel) * PX}
                x2={(bg.x + calibration.points[1].x * bg.metersPerPixel) * PX}
                y2={(bg.y + calibration.points[1].y * bg.metersPerPixel) * PX}
                stroke="#c8ff3d"
                strokeWidth={2}
                strokeDasharray="5 4"
                pointerEvents="none"
              />
            )}

            {/* scale bar */}
            <g transform={"translate(8 " + (H + 14) + ")"} pointerEvents="none">
              <line x1={0} y1={0} x2={PX * 2} y2={0} stroke="#94a3b8" strokeWidth={2} />
              <line x1={0} y1={-4} x2={0} y2={4} stroke="#94a3b8" strokeWidth={2} />
              <line x1={PX * 2} y1={-4} x2={PX * 2} y2={4} stroke="#94a3b8" strokeWidth={2} />
              <text x={PX * 2 + 6} y={4} fill="#94a3b8" fontSize={10}>
                2 m
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* zoom controls */}
      <div className="absolute right-3 top-3 z-10 flex flex-col gap-1">
        <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2.4, z + 0.2))} className="h-8 w-8 rounded-lg border border-white/15 bg-[#0b0f16]/85 text-sm text-white hover:bg-white/10">
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))} className="h-8 w-8 rounded-lg border border-white/15 bg-[#0b0f16]/85 text-sm text-white hover:bg-white/10">
          −
        </button>
        <button type="button" aria-label="Reset zoom" onClick={() => setZoom(1)} className="h-8 w-8 rounded-lg border border-white/15 bg-[#0b0f16]/85 text-[10px] text-white hover:bg-white/10">
          1:1
        </button>
      </div>
    </div>
  );
}

function Chairs({ shape, seats, w, h, color }: { shape: string; seats: number; w: number; h: number; color: string }) {
  const chairs: Array<{ x: number; y: number; r: number }> = [];
  const gap = 9;
  if (shape === "round" || shape === "bar") {
    const r = Math.max(w, h) / 2 + gap;
    for (let i = 0; i < seats; i++) {
      const a = (i / seats) * Math.PI * 2 - Math.PI / 2;
      chairs.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, r: shape === "bar" ? 5 : 6.5 });
    }
  } else {
    const top = Math.ceil(seats / 2);
    const bottom = seats - top;
    for (let i = 0; i < top; i++) chairs.push({ x: -w / 2 + ((i + 0.5) * w) / top, y: -h / 2 - gap, r: 6.5 });
    for (let i = 0; i < bottom; i++) chairs.push({ x: -w / 2 + ((i + 0.5) * w) / Math.max(1, bottom), y: h / 2 + gap, r: 6.5 });
  }
  return (
    <g pointerEvents="none">
      {chairs.map((c, i) => (
        <rect key={i} x={c.x - c.r} y={c.y - c.r} width={c.r * 2} height={c.r * 2} rx={c.r * 0.6} fill="#0f1620" stroke={color} strokeOpacity={0.55} strokeWidth={1.2} />
      ))}
    </g>
  );
}

export function useIsMobile(breakpoint = 768) {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: " + (breakpoint - 1) + "px)");
    const f = () => setM(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [breakpoint]);
  return m;
}
