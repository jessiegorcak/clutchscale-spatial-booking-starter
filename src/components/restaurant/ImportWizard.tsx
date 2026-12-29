"use client";

import { useEffect, useRef, useState } from "react";
import { Box, FileImage, Images, LayoutTemplate, Smartphone, Upload, X, Check, Wand2, Ruler } from "lucide-react";
import { calibrateScale, tableDefaultsForSeats, uid, type FloorPlan, type ReferenceMedia } from "./floorPlan";
import { FLOOR_TEMPLATES } from "./floorTemplates";
import { importScanFile, type ImportReport } from "./scanImport";
import { detectLayoutLocally, type LayoutDraft } from "./layoutDetect";
import { FloorPlanCanvas } from "./FloorPlanCanvas";

type Path = "lidar" | "floorplan" | "media" | "template";

interface Props {
  venueId: string;
  venueName: string;
  currentPlan: FloorPlan;
  onApply: (plan: FloorPlan, summary: string) => void;
  onClose: () => void;
}

const PATHS: Array<{ key: Path; title: string; desc: string; icon: React.ReactNode }> = [
  { key: "lidar", title: "Phone LiDAR scan", desc: "RoomPlan or Polycam export (USDZ, GLB, OBJ, RoomPlan JSON). Walls, scale and objects are derived automatically.", icon: <Smartphone className="h-5 w-5" /> },
  { key: "floorplan", title: "Floor-plan upload", desc: "PDF or image. Set the scale by marking two points with a known distance, then auto-draft walls and tables or trace.", icon: <FileImage className="h-5 w-5" /> },
  { key: "media", title: "Photos or video", desc: "Keep reference photos and walkthrough video; AI drafts a layout where possible, otherwise they stay as reference.", icon: <Images className="h-5 w-5" /> },
  { key: "template", title: "Start from a template", desc: "40-seat bistro, bar & patio, café, fine dining or event hall — then fine-tune.", icon: <LayoutTemplate className="h-5 w-5" /> },
];

async function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

/** Downscale to maxDim and return data URL + raster. */
async function normalizeImage(dataUrl: string, maxDim = 1400): Promise<{ dataUrl: string; raster: ImageData; w: number; h: number }> {
  const img = await loadImage(dataUrl);
  const s = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s));
  const h = Math.max(1, Math.round(img.height * s));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: c.toDataURL("image/jpeg", 0.86), raster: ctx.getImageData(0, 0, w, h), w, h };
}

async function pdfFirstPageToImage(file: File): Promise<string> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, 1600 / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale });
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const ctx = c.getContext("2d")!;
  await page.render({ canvasContext: ctx, viewport: vp, canvas: c }).promise;
  return c.toDataURL("image/png");
}

async function videoPoster(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    const fail = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    v.onerror = fail;
    v.onloadeddata = () => {
      try {
        v.currentTime = Math.min(1, (v.duration || 2) / 3);
      } catch {
        fail();
      }
    };
    v.onseeked = () => {
      try {
        const c = document.createElement("canvas");
        const s = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
        c.width = Math.round(v.videoWidth * s);
        c.height = Math.round(v.videoHeight * s);
        c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.85));
      } catch {
        fail();
      }
    };
    setTimeout(fail, 8000);
  });
}

export function applyDraftToPlan(plan: FloorPlan, draft: LayoutDraft): FloorPlan {
  const bg = plan.background;
  if (!bg) return plan;
  const imgW = bg.pxW * bg.metersPerPixel;
  const imgH = bg.pxH * bg.metersPerPixel;
  const X = (n: number) => bg.x + n * imgW;
  const Y = (n: number) => bg.y + n * imgH;
  const walls = draft.walls.map((w, i) => ({ id: "draft_w" + i + "_" + Math.random().toString(36).slice(2, 5), x1: X(w.x1), y1: Y(w.y1), x2: X(w.x2), y2: Y(w.y2), thickness: 0.18, kind: "wall" as const }));
  let n = plan.tables.length;
  const tables = draft.tables.map((t) => {
    n++;
    const wM = Math.max(0.5, t.w * imgW);
    const hM = Math.max(0.5, t.h * imgH);
    const seats = t.seats ?? (Math.max(wM, hM) < 0.85 ? 2 : Math.max(wM, hM) < 1.3 ? 4 : Math.max(wM, hM) < 2 ? 6 : 8);
    const def = tableDefaultsForSeats(seats);
    return {
      id: uid("draft_t"),
      label: "T" + n,
      shape: t.shape,
      seats,
      minParty: def.minParty,
      maxParty: seats,
      x: X(t.x),
      y: Y(t.y),
      w: wM,
      h: hM,
      rotation: 0,
      areaId: null,
      joinGroup: null,
      active: true,
    };
  });
  return { ...plan, walls: [...plan.walls, ...walls], tables: [...plan.tables, ...tables] };
}

export function ImportWizard({ venueId, venueName, currentPlan, onApply, onClose }: Props) {
  const [path, setPath] = useState<Path | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draftPlan, setDraftPlan] = useState<FloorPlan | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [visionConfigured, setVisionConfigured] = useState<boolean | null>(null);

  // floor-plan path
  const [img, setImg] = useState<{ dataUrl: string; raster: ImageData; w: number; h: number } | null>(null);
  const [points, setPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [known, setKnown] = useState<number>(5);
  const [unit, setUnit] = useState<"m" | "ft">("m");
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [refs, setRefs] = useState<ReferenceMedia[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/floor-detect")
      .then((r) => r.json())
      .then((d) => setVisionConfigured(Boolean(d.visionConfigured)))
      .catch(() => setVisionConfigured(false));
  }, []);

  const keepIdentity = (p: FloorPlan): FloorPlan => ({
    ...p,
    venueId,
    venueName: currentPlan.venueName || venueName,
    location: currentPlan.location || p.location,
    references: [...(currentPlan.references || []), ...(p.references || [])],
  });

  // ---------------- LiDAR ----------------
  const onScanFile = async (file: File) => {
    setError(null);
    setBusy("Reading " + file.name + "…");
    try {
      const buffer = await file.arrayBuffer();
      const res = await importScanFile({ name: file.name, buffer }, { venueId, venueName });
      const ref: ReferenceMedia = { id: uid("ref"), name: file.name, kind: "scan", mime: file.type || "application/octet-stream", size: file.size, note: res.report.format, createdAt: new Date().toISOString() };
      setDraftPlan(keepIdentity({ ...res.plan, references: [ref] }));
      setReport(res.report);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read this scan.");
    } finally {
      setBusy(null);
    }
  };

  // ---------------- Floor plan ----------------
  const onPlanFile = async (file: File) => {
    setError(null);
    setBusy(file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf") ? "Rendering PDF page 1…" : "Loading image…");
    try {
      let dataUrl: string;
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) dataUrl = await pdfFirstPageToImage(file);
      else dataUrl = await fileToDataUrl(file);
      const norm = await normalizeImage(dataUrl);
      setImg(norm);
      setPoints([]);
      setDraftNote(null);
    } catch (e) {
      setError("Could not open this file. " + (e instanceof Error ? e.message : ""));
    } finally {
      setBusy(null);
    }
  };

  const planWithBackground = (metersPerPixel: number): FloorPlan => {
    if (!img) throw new Error("no image");
    const widthM = Math.max(4, img.w * metersPerPixel + 1);
    const heightM = Math.max(4, img.h * metersPerPixel + 1);
    return keepIdentity({
      ...currentPlan,
      widthM: Math.round(widthM * 10) / 10,
      heightM: Math.round(heightM * 10) / 10,
      areas: [],
      walls: [],
      tables: [],
      background: { dataUrl: img.dataUrl, opacity: 0.55, metersPerPixel, pxW: img.w, pxH: img.h, x: 0.5, y: 0.5 },
      source: "floorplan",
      references: [],
    });
  };

  const confirmScale = () => {
    if (points.length < 2) return;
    try {
      const meters = unit === "ft" ? known * 0.3048 : known;
      const mpp = calibrateScale(points[0], points[1], meters);
      setDraftPlan(planWithBackground(mpp));
      setReport({ format: "Floor-plan image", walls: 0, tables: 0, objects: 0, doors: 0, windows: 0, scaleNote: "Scale set: " + mpp.toFixed(4) + " m per pixel (" + known + " " + unit + " between A and B).", warnings: [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scale failed");
    }
  };

  const runDetection = async (target: FloorPlan, raster: ImageData | null) => {
    setBusy("Drafting walls and tables…");
    try {
      if (target.background) {
        const r = await fetch("/api/floor-detect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: target.background.dataUrl }) });
        const d = await r.json().catch(() => null);
        if (d?.ok && d.draft) {
          const next = applyDraftToPlan(target, d.draft);
          setDraftPlan(next);
          setDraftNote(d.draft.note);
          return;
        }
      }
      if (raster) {
        const local = detectLayoutLocally(raster);
        setDraftPlan(local.method === "none" ? target : applyDraftToPlan(target, local));
        setDraftNote((visionConfigured ? "AI vision was unavailable, so " : "No vision model is configured, so ") + local.note.charAt(0).toLowerCase() + local.note.slice(1));
      } else {
        setDraftNote("Automatic detection unavailable; trace manually in the editor.");
      }
    } finally {
      setBusy(null);
    }
  };

  // ---------------- Media ----------------
  const onMediaFiles = async (files: FileList) => {
    setError(null);
    setBusy("Storing reference media…");
    try {
      const added: ReferenceMedia[] = [];
      let firstImageRaster: { dataUrl: string; raster: ImageData; w: number; h: number } | null = null;
      for (const f of Array.from(files).slice(0, 8)) {
        const isVideo = f.type.startsWith("video/");
        const isImage = f.type.startsWith("image/");
        let dataUrl: string | undefined;
        if (isImage) {
          const norm = await normalizeImage(await fileToDataUrl(f), 1280);
          dataUrl = norm.dataUrl;
          if (!firstImageRaster) firstImageRaster = norm;
        } else if (isVideo) {
          const poster = await videoPoster(f);
          if (poster) {
            const norm = await normalizeImage(poster, 1280);
            dataUrl = norm.dataUrl;
            if (!firstImageRaster) firstImageRaster = norm;
          }
        }
        added.push({ id: uid("ref"), name: f.name, kind: isVideo ? "video" : isImage ? "image" : "other", mime: f.type, size: f.size, dataUrl, note: isVideo ? "Poster frame captured from video" : undefined, createdAt: new Date().toISOString() });
      }
      setRefs((prev) => [...prev, ...added]);
      if (firstImageRaster) {
        setImg(firstImageRaster);
        const base: FloorPlan = keepIdentity({ ...currentPlan, references: added, source: "media" });
        // Photos are perspective views; draft is approximate. Use image as reference, not a scaled trace.
        setDraftPlan(base);
        const local = detectLayoutLocally(firstImageRaster.raster);
        setDraftNote("Reference media saved. " + (local.method === "none" ? "No reliable layout could be drafted from this photo, so it is attached as reference only." : "A rough draft is possible from photos but perspective distorts scale; review carefully in the editor."));
      } else {
        setDraftPlan(keepIdentity({ ...currentPlan, references: added, source: "media" }));
        setDraftNote("Reference media saved and attached to this venue.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read media");
    } finally {
      setBusy(null);
    }
  };

  const calibrationPlan: FloorPlan | null = img
    ? {
        ...currentPlan,
        widthM: img.w / 50 + 1,
        heightM: img.h / 50 + 1,
        areas: [],
        walls: [],
        tables: [],
        background: { dataUrl: img.dataUrl, opacity: 0.9, metersPerPixel: 1 / 50, pxW: img.w, pxH: img.h, x: 0.5, y: 0.5 },
      }
    : null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-md" role="dialog" aria-label="Import your space">
      <div className="relative flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0b0f16] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-[#c8ff3d]">Import your space</div>
            <h3 className="text-lg font-bold text-white">{path ? PATHS.find((p) => p.key === path)?.title : "How would you like to bring in your venue?"}</h3>
          </div>
          <div className="flex items-center gap-2">
            {path && (
              <button type="button" onClick={() => { setPath(null); setDraftPlan(null); setReport(null); setImg(null); setError(null); setDraftNote(null); }} className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200">
                ← All options
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Close import wizard" className="rounded-full border border-white/10 bg-white/5 p-2 text-slate-300">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error && <div className="mb-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
          {busy && <div className="mb-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200">{busy}</div>}

          {!path && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="import-paths">
              {PATHS.map((p) => (
                <button key={p.key} type="button" onClick={() => setPath(p.key)} data-import-path={p.key} className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-left transition hover:border-[#c8ff3d]/60 hover:bg-white/[0.06]">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#c8ff3d]/10 text-[#c8ff3d]">{p.icon}</div>
                  <div className="mt-3 text-base font-bold text-white">{p.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{p.desc}</p>
                </button>
              ))}
              <p className="text-xs text-slate-500 sm:col-span-2">Every path ends in the drag-and-drop editor, and the finished floor plan is saved per venue.</p>
            </div>
          )}

          {path === "lidar" && !draftPlan && (
            <div className="grid gap-4 md:grid-cols-[1.1fr_1fr]">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-8 text-center hover:border-[#c8ff3d]/60">
                <Upload className="h-7 w-7 text-[#c8ff3d]" />
                <div className="mt-3 text-sm font-semibold text-white">Upload scan export</div>
                <div className="mt-1 text-xs text-slate-400">.usdz · .glb · .obj · RoomPlan .json</div>
                <input type="file" accept=".usdz,.glb,.obj,.json,.gltf" className="hidden" data-testid="scan-input" onChange={(e) => e.target.files?.[0] && onScanFile(e.target.files[0])} />
              </label>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs leading-relaxed text-slate-300">
                <div className="mb-2 flex items-center gap-2 text-sm font-bold text-white"><Box className="h-4 w-4 text-[#14f1c9]" /> How to scan with an iPhone Pro</div>
                <ol className="list-decimal space-y-1.5 pl-4">
                  <li>Use an iPhone Pro / Pro Max or iPad Pro with LiDAR (12 Pro or newer).</li>
                  <li>Open a RoomPlan-based scanner (e.g. Polycam → LiDAR → Room) and slowly pan across every wall, doorway and table.</li>
                  <li>Finish the scan, then Export. Choose <b>RoomPlan JSON</b> or <b>GLB</b>/<b>OBJ</b> for best results; USDZ also works when it contains a text USD layer.</li>
                  <li>Upload the file here. Scale comes straight from the scan (metres), walls become editable walls, and detected tables become bookable tables.</li>
                </ol>
                <p className="mt-2 text-slate-500">Large venues: scan room by room and merge in the editor.</p>
              </div>
            </div>
          )}

          {path === "floorplan" && !img && (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-10 text-center hover:border-[#c8ff3d]/60">
              <FileImage className="h-7 w-7 text-[#c8ff3d]" />
              <div className="mt-3 text-sm font-semibold text-white">Upload a floor plan (PDF, PNG, JPG, WebP)</div>
              <div className="mt-1 text-xs text-slate-400">Architectural drawings, fire-safety plans or a sketched plan all work.</div>
              <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" data-testid="floorplan-input" onChange={(e) => e.target.files?.[0] && onPlanFile(e.target.files[0])} />
            </label>
          )}

          {path === "floorplan" && img && !draftPlan && calibrationPlan && (
            <div className="grid gap-4 md:grid-cols-[1fr_280px]">
              <div className="h-[52vh] min-h-[320px] rounded-2xl border border-white/10 bg-[#06080c]" data-testid="calibration-canvas">
                <FloorPlanCanvas
                  plan={calibrationPlan}
                  mode="top"
                  showLabels={false}
                  calibration={{
                    points,
                    onPoint: (px, py) => setPoints((prev) => (prev.length >= 2 ? [{ x: px, y: py }] : [...prev, { x: px, y: py }])),
                  }}
                />
              </div>
              <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-300">
                <div className="flex items-center gap-2 text-sm font-bold text-white"><Ruler className="h-4 w-4 text-[#c8ff3d]" /> Set the scale</div>
                <p>Click two points on the plan whose real distance you know (for example the length of a wall or a scale bar).</p>
                <div className="text-slate-400">Points marked: {points.length} / 2</div>
                <div className="flex gap-2">
                  <input type="number" min={0.1} step={0.1} value={known} onChange={(e) => setKnown(Number(e.target.value))} className="w-24 rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-white" aria-label="Known distance" />
                  <select value={unit} onChange={(e) => setUnit(e.target.value as "m" | "ft")} className="rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-white" aria-label="Unit">
                    <option value="m">metres</option>
                    <option value="ft">feet</option>
                  </select>
                </div>
                <button type="button" disabled={points.length < 2 || !(known > 0)} onClick={confirmScale} className="w-full rounded-xl bg-[#c8ff3d] py-2.5 text-xs font-bold text-black disabled:opacity-40">
                  Use this scale →
                </button>
                <button type="button" onClick={() => setPoints([])} className="w-full rounded-xl border border-white/15 py-2 text-xs text-slate-300">
                  Reset points
                </button>
              </div>
            </div>
          )}

          {path === "media" && !draftPlan && (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-10 text-center hover:border-[#c8ff3d]/60">
              <Images className="h-7 w-7 text-[#c8ff3d]" />
              <div className="mt-3 text-sm font-semibold text-white">Upload photos or a walkthrough video</div>
              <div className="mt-1 text-xs text-slate-400">Up to 8 files. Stored with the venue as reference media.</div>
              <input type="file" accept="image/*,video/*" multiple className="hidden" data-testid="media-input" onChange={(e) => e.target.files?.length && onMediaFiles(e.target.files)} />
            </label>
          )}

          {path === "template" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="template-grid">
              {FLOOR_TEMPLATES.map((tpl) => {
                const p = tpl.build();
                return (
                  <button
                    key={tpl.key}
                    type="button"
                    data-template={tpl.key}
                    onClick={() => {
                      setDraftPlan(keepIdentity({ ...p, source: "template" }));
                      setReport({ format: "Template · " + tpl.name, walls: p.walls.length, tables: p.tables.length, objects: 0, doors: 0, windows: 0, scaleNote: p.widthM + " × " + p.heightM + " m", warnings: [] });
                    }}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left hover:border-[#c8ff3d]/60"
                  >
                    <div className="pointer-events-none h-36 overflow-hidden rounded-xl bg-[#06080c]">
                      <FloorPlanCanvas plan={p} mode="top" showLabels={false} />
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-sm font-bold text-white">{tpl.name}</span>
                      <span className="text-[11px] text-[#c8ff3d]">{tpl.seats} seats</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{tpl.description}</p>
                  </button>
                );
              })}
            </div>
          )}

          {draftPlan && path !== "floorplan" && path !== null && (
            <ReviewStep plan={draftPlan} report={report} note={draftNote} refs={refs} />
          )}

          {draftPlan && path === "floorplan" && (
            <div className="space-y-3">
              <ReviewStep plan={draftPlan} report={report} note={draftNote} refs={[]} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => img && runDetection(draftPlan, img.raster)} className="flex items-center gap-1.5 rounded-xl border border-[#14f1c9]/40 bg-[#14f1c9]/10 px-4 py-2 text-xs font-semibold text-[#14f1c9]">
                  <Wand2 className="h-3.5 w-3.5" /> Auto-detect walls & tables {visionConfigured ? "(AI vision)" : "(assisted)"}
                </button>
                <span className="self-center text-[11px] text-slate-500">Or skip and trace over the background in the editor.</span>
              </div>
            </div>
          )}
        </div>

        {draftPlan && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-3">
            <span className="text-xs text-slate-400">Next: fine-tune in the drag-and-drop editor, then save for this venue.</span>
            <button
              type="button"
              data-testid="open-in-editor"
              onClick={() => onApply(draftPlan, report?.format || "Imported space")}
              className="flex items-center gap-1.5 rounded-xl bg-[#c8ff3d] px-5 py-2.5 text-xs font-bold text-black"
            >
              <Check className="h-4 w-4" /> Open in editor
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReviewStep({ plan, report, note, refs }: { plan: FloorPlan; report: ImportReport | null; note: string | null; refs: ReferenceMedia[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_280px]" data-testid="import-review">
      <div className="h-[46vh] min-h-[300px] rounded-2xl border border-white/10 bg-[#06080c]">
        <FloorPlanCanvas plan={plan} mode="top" />
      </div>
      <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-300">
        <div className="text-sm font-bold text-white">Draft ready</div>
        {report && (
          <ul className="space-y-1">
            <li>Source: {report.format}</li>
            <li>Walls: {plan.walls.length}</li>
            <li>Tables: {plan.tables.length} ({plan.tables.reduce((a, t) => a + t.seats, 0)} seats)</li>
            {(report.doors > 0 || report.windows > 0) && <li>Doors: {report.doors} · Windows: {report.windows}</li>}
            <li>Scale: {report.scaleNote}</li>
            {report.warnings.map((w, i) => (
              <li key={i} className="text-amber-300">{w}</li>
            ))}
          </ul>
        )}
        {note && <p className="text-slate-400" data-testid="draft-note">{note}</p>}
        {(refs.length > 0 || plan.references.length > 0) && (
          <div>
            <div className="mt-2 font-semibold text-white">Reference media</div>
            <div className="mt-1 grid grid-cols-3 gap-1">
              {[...refs, ...plan.references].slice(0, 6).map((r) =>
                r.dataUrl ? <img key={r.id} src={r.dataUrl} alt={r.name} className="h-14 w-full rounded-md object-cover" /> : <div key={r.id} className="flex h-14 items-center justify-center rounded-md bg-white/5 text-[9px]">{r.name}</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
