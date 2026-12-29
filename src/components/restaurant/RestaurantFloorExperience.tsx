"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  Check,
  Download,
  ExternalLink,
  Layers,
  Map as MapIcon,
  Pencil,
  Plus,
  Save,
  Settings,
  Trash2,
  Upload,
  Users,
  X,
  RotateCcw,
  Copy,
} from "lucide-react";
import { buildGoogleCalendarUrl, buildIcsContent } from "../spatial/spatialData";
import {
  STATUS_COLORS,
  checkSelection,
  clamp,
  createReservation,
  generateSeatingSlots,
  placeHold,
  reservationAsBooking,
  selectionSlots,
  snap,
  tableAvailability,
  totalSeats,
  uid,
  validatePlan,
  type AreaKind,
  type FloorPlan,
  type FloorTable,
  type TableHold,
  type TableReservation,
  type TableShape,
} from "./floorPlan";
import { marloweAndVinePlan } from "./floorTemplates";
import { FloorPlanCanvas, type EditorApi, type EditorTool, type ViewMode } from "./FloorPlanCanvas";
import { ImportWizard } from "./ImportWizard";

function todayIso(): string {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

const VENUE_ID = "marlowe-vine";
const LS_PLAN = "cs.floorplan.";
const LS_RES = "cs.tablereservations.";

function seedReservations(plan: FloorPlan, date: string): TableReservation[] {
  const byLabel = (l: string) => plan.tables.find((t) => t.label === l)?.id || l;
  const mk = (labels: string[], time: string, guests: number, name: string, i: number): TableReservation => ({
    id: "seed_" + labels.join("_") + "_" + time.replace(":", ""),
    code: "MAR-" + (4200 + i * 113),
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
    mk(["W3"], "19:00", 4, "Priya Shah", 1),
    mk(["T2"], "19:30", 3, "Daniel Roy", 2),
    mk(["G4"], "18:30", 7, "Harbour Club", 3),
    mk(["P1"], "19:00", 9, "Chen Family", 4),
    mk(["B1"], "20:00", 4, "Amelia Grant", 5),
    mk(["W6"], "18:00", 5, "Noah Kim", 6),
  ];
}

function seedHolds(plan: FloorPlan, date: string): TableHold[] {
  const id = (l: string) => plan.tables.find((t) => t.label === l)?.id || l;
  return [
    { id: "seed_hold_t5", venueId: plan.venueId, tableIds: [id("T5")], date, time: "19:00", durationMin: plan.turnMinutes, sessionId: "seed-other-guest", expiresAt: Date.now() + 6 * 3600 * 1000 },
    { id: "seed_hold_w1", venueId: plan.venueId, tableIds: [id("W5")], date, time: "19:00", durationMin: plan.turnMinutes, sessionId: "seed-other-guest", expiresAt: Date.now() + 6 * 3600 * 1000 },
  ];
}

function lsGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function lsSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota */
  }
}

export function RestaurantFloorExperience() {
  const [plan, setPlan] = useState<FloorPlan>(() => marloweAndVinePlan());
  const [mode, setMode] = useState<ViewMode>("iso");
  const [date, setDate] = useState<string>(todayIso);
  const [party, setParty] = useState<number>(2);
  const [time, setTime] = useState<string>("19:00");
  const [reservations, setReservations] = useState<TableReservation[]>([]);
  const [holds, setHolds] = useState<TableHold[]>([]);
  const [sessionId, setSessionId] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [confirmed, setConfirmed] = useState<TableReservation | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // admin
  const [adminOpen, setAdminOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<EditorTool>("select");
  const [sel, setSel] = useState<EditorApi["selected"]>(null);
  const [areaKind, setAreaKind] = useState<AreaKind>("patio");
  const [newTableShape, setNewTableShape] = useState<TableShape>("round");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [saveState, setSaveState] = useState<string | null>(null);
  const undoRef = useRef<FloorPlan[]>([]);
  const [dirty, setDirty] = useState(false);

  // Load plan, reservations, session
  useEffect(() => {
    let sid = "";
    try {
      sid = sessionStorage.getItem("cs.floor.session") || "";
      if (!sid) {
        sid = uid("sess");
        sessionStorage.setItem("cs.floor.session", sid);
      }
    } catch {
      sid = uid("sess");
    }
    setSessionId(sid);
    const local = lsGet<FloorPlan>(LS_PLAN + VENUE_ID);
    if (local && validatePlan(local).ok) setPlan(local);
    fetch("/api/floor-plan?venue=" + VENUE_ID)
      .then((r) => r.json())
      .then((d) => {
        // server plan wins only if newer than local
        if (d?.ok && d.plan && (!local || (d.plan.updatedAt && local.updatedAt && d.plan.updatedAt > local.updatedAt && d.plan.source !== "default"))) setPlan(d.plan);
      })
      .catch(() => undefined);
  }, []);

  const refreshReservations = useCallback(async (d: string) => {
    const base = marloweAndVinePlan();
    const localRes = lsGet<TableReservation[]>(LS_RES + VENUE_ID) || [];
    let serverRes: TableReservation[] | null = null;
    let serverHolds: TableHold[] | null = null;
    try {
      const r = await fetch("/api/table-reservations?venue=" + VENUE_ID + "&date=" + d);
      const j = await r.json();
      if (j?.ok) {
        serverRes = j.reservations;
        serverHolds = j.holds;
      }
    } catch {
      /* offline */
    }
    const merged = new Map<string, TableReservation>();
    for (const r of serverRes ?? seedReservations(base, d)) merged.set(r.id, r);
    for (const r of localRes) if (r.date === d) merged.set(r.id, r);
    setReservations([...merged.values()]);
    setHolds(serverHolds ?? seedHolds(base, d));
  }, []);

  useEffect(() => {
    refreshReservations(date);
    const iv = setInterval(() => refreshReservations(date), 20000);
    return () => clearInterval(iv);
  }, [date, refreshReservations]);

  const slots = useMemo(() => generateSeatingSlots(plan), [plan]);
  useEffect(() => {
    if (!slots.includes(time)) setTime(slots.includes("19:00") ? "19:00" : slots[0] || "19:00");
  }, [slots, time]);

  const ctx = useMemo(() => ({ plan, reservations, holds, date, time, party, sessionId }), [plan, reservations, holds, date, time, party, sessionId]);
  const availability = useMemo(() => tableAvailability(ctx), [ctx]);
  const counts = useMemo(() => {
    const c = { available: 0, held: 0, booked: 0, joinable: 0 };
    for (const a of availability) {
      if (a.status === "available") c.available++;
      else if (a.status === "held") c.held++;
      else if (a.status === "booked") c.booked++;
      else if (a.status === "joinable") c.joinable++;
    }
    return c;
  }, [availability]);

  const selectedTables = selectedIds.map((id) => plan.tables.find((t) => t.id === id)).filter(Boolean) as FloorTable[];
  const selectionCheck = selectedIds.length ? checkSelection(ctx, selectedIds) : null;
  const joinHighlight = useMemo(() => {
    const s = new Set<string>();
    for (const a of availability) if (a.joinSuggestion) a.joinSuggestion.forEach((id) => s.add(id));
    return [...s];
  }, [availability]);

  const holdSelection = async (ids: string[], t: string) => {
    const res = placeHold(plan, reservations, holds, { tableIds: ids, date, time: t, party, sessionId });
    if (!res.ok) return res;
    setHolds((prev) => [...prev.filter((h) => h.sessionId !== sessionId), res.hold]);
    fetch("/api/table-holds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ venueId: VENUE_ID, tableIds: ids, date, time: t, party, sessionId }) }).catch(() => undefined);
    return res;
  };

  const onTableClick = (id: string) => {
    if (editing) return;
    const av = availability.find((a) => a.tableId === id);
    const table = plan.tables.find((t) => t.id === id);
    if (!av || !table) return;
    setConfirmed(null);

    // joining: clicking a join partner toggles it into the selection
    if (selectedIds.length && !selectedIds.includes(id) && table.joinGroup && selectedTables[0]?.joinGroup === table.joinGroup) {
      const next = [...selectedIds, id];
      const c = checkSelection(ctx, next);
      setSelectedIds(next);
      setNotice(c.ok ? "Joined " + c.label + " · seats " + c.seats : c.reason);
      setPanelOpen(true);
      if (c.ok) holdSelection(next, time);
      return;
    }
    if (selectedIds.length > 1 && selectedIds.includes(id)) {
      const next = selectedIds.filter((x) => x !== id);
      setSelectedIds(next);
      const c = checkSelection(ctx, next);
      setNotice(c.ok ? null : c.reason);
      return;
    }

    if (av.status === "booked" || av.status === "held") {
      setSelectedIds([id]);
      setNotice(table.label + ": " + av.reason + ". Pick another time below to see when it frees up.");
      setPanelOpen(true);
      return;
    }
    if (av.status === "joinable" && av.joinSuggestion) {
      setSelectedIds(av.joinSuggestion);
      const c = checkSelection(ctx, av.joinSuggestion);
      setNotice("Party of " + party + " needs joined tables: " + c.label + ". Tap a highlighted table to add or remove it.");
      setPanelOpen(true);
      if (c.ok) holdSelection(av.joinSuggestion, time);
      return;
    }
    if (av.status === "too_small" || av.status === "too_large") {
      setSelectedIds([id]);
      const c = checkSelection(ctx, [id]);
      setNotice(c.reason);
      setPanelOpen(true);
      return;
    }
    setSelectedIds([id]);
    setNotice(null);
    setPanelOpen(true);
    holdSelection([id], time);
  };

  const tableSlots = useMemo(() => (selectedIds.length ? selectionSlots({ plan, reservations, holds, date, party, sessionId }, selectedIds) : []), [selectedIds, plan, reservations, holds, date, party, sessionId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let result: { ok: true; reservation: TableReservation } | { ok: false; error: string } | null = null;
      try {
        const r = await fetch("/api/table-reservations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ venueId: VENUE_ID, tableIds: selectedIds, date, time, guests: party, guestName, guestEmail, notes, sessionId }),
        });
        result = await r.json();
      } catch {
        result = null;
      }
      if (!result) result = createReservation(plan, reservations, holds, { tableIds: selectedIds, date, time, guests: party, guestName, guestEmail, notes }, sessionId);
      if (!result.ok) {
        setNotice(result.error);
        refreshReservations(date);
        return;
      }
      const localRes = lsGet<TableReservation[]>(LS_RES + VENUE_ID) || [];
      lsSet(LS_RES + VENUE_ID, [result.reservation, ...localRes].slice(0, 500));
      setReservations((prev) => [result!.ok ? (result as { reservation: TableReservation }).reservation : ({} as TableReservation), ...prev]);
      setHolds((prev) => prev.filter((h) => h.sessionId !== sessionId));
      setConfirmed(result.reservation);
      setNotice(null);
    } finally {
      setSubmitting(false);
    }
  };

  const downloadIcs = (r: TableReservation) => {
    const blob = new Blob([buildIcsContent(reservationAsBooking(plan, r))], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = r.code.toLowerCase() + "-reservation.ics";
    a.click();
    URL.revokeObjectURL(url);
  };

  const closePanel = () => {
    setPanelOpen(false);
    setSelectedIds([]);
    setConfirmed(null);
    setNotice(null);
    setHolds((prev) => prev.filter((h) => h.sessionId !== sessionId));
    fetch("/api/table-holds?venue=" + VENUE_ID + "&session=" + sessionId, { method: "DELETE" }).catch(() => undefined);
  };

  // ---------------- editor ----------------
  const mutate = (fn: (p: FloorPlan) => FloorPlan) => {
    setPlan((prev) => {
      undoRef.current = [...undoRef.current.slice(-40), prev];
      return fn(prev);
    });
    setDirty(true);
  };
  const undo = () => {
    const prev = undoRef.current.pop();
    if (prev) setPlan(prev);
  };

  const editorApi: EditorApi | null = editing
    ? {
        tool,
        selected: sel,
        onSelect: setSel,
        onMoveTable: (id, x, y) => {
          setPlan((p) => ({ ...p, tables: p.tables.map((t) => (t.id === id ? { ...t, x: clamp(snap(x), 0, p.widthM), y: clamp(snap(y), 0, p.heightM) } : t)) }));
          setDirty(true);
        },
        onMoveArea: (id, x, y) => {
          setPlan((p) => ({ ...p, areas: p.areas.map((a) => (a.id === id ? { ...a, x: snap(x), y: snap(y) } : a)) }));
          setDirty(true);
        },
        onMoveWall: (id, dx, dy) => {
          mutate((p) => ({ ...p, walls: p.walls.map((w) => (w.id === id ? { ...w, x1: snap(w.x1 + dx), y1: snap(w.y1 + dy), x2: snap(w.x2 + dx), y2: snap(w.y2 + dy) } : w)) }));
        },
        onDrawWall: (x1, y1, x2, y2) => {
          // snap near-axis lines to axis
          if (Math.abs(x2 - x1) < 0.3) x2 = x1;
          if (Math.abs(y2 - y1) < 0.3) y2 = y1;
          const id = uid("wall");
          mutate((p) => ({ ...p, walls: [...p.walls, { id, x1: snap(x1), y1: snap(y1), x2: snap(x2), y2: snap(y2), thickness: 0.18, kind: "wall" }] }));
          setSel({ type: "wall", id });
        },
        onDrawArea: (x, y, w, h) => {
          const id = uid("area");
          const names: Record<AreaKind, string> = { dining: "Dining", patio: "Patio", bar: "Bar", window: "Window", private: "Private Room", kitchen: "Kitchen", entrance: "Entrance" };
          mutate((p) => ({ ...p, areas: [...p.areas, { id, name: names[areaKind], kind: areaKind, x: snap(x), y: snap(y), w: snap(w), h: snap(h) }] }));
          setSel({ type: "area", id });
        },
        onPlaceTable: (x, y) => {
          const id = uid("tbl");
          mutate((p) => {
            const n = p.tables.length + 1;
            const t: FloorTable = { id, label: "T" + n, shape: newTableShape, seats: newTableShape === "bar" ? 1 : 4, minParty: 1, maxParty: newTableShape === "bar" ? 2 : 4, x: snap(x), y: snap(y), w: newTableShape === "rect" || newTableShape === "booth" ? 1.6 : newTableShape === "bar" ? 0.6 : 0.9, h: newTableShape === "booth" ? 1.1 : newTableShape === "bar" ? 0.6 : 0.9, rotation: 0, areaId: null, joinGroup: null, active: true };
            return { ...p, tables: [...p.tables, t] };
          });
          setSel({ type: "table", id });
          setTool("select");
        },
      }
    : null;

  const selectedTable = sel?.type === "table" ? plan.tables.find((t) => t.id === sel.id) : undefined;
  const selectedArea = sel?.type === "area" ? plan.areas.find((a) => a.id === sel.id) : undefined;
  const selectedWall = sel?.type === "wall" ? plan.walls.find((w) => w.id === sel.id) : undefined;

  const updateTable = (id: string, patch: Partial<FloorTable>) => mutate((p) => ({ ...p, tables: p.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));

  const deleteSelected = () => {
    if (!sel) return;
    mutate((p) => ({
      ...p,
      tables: sel.type === "table" ? p.tables.filter((t) => t.id !== sel.id) : p.tables,
      areas: sel.type === "area" ? p.areas.filter((a) => a.id !== sel.id) : p.areas,
      walls: sel.type === "wall" ? p.walls.filter((w) => w.id !== sel.id) : p.walls,
    }));
    setSel(null);
  };

  const duplicateTable = () => {
    if (!selectedTable) return;
    const id = uid("tbl");
    mutate((p) => ({ ...p, tables: [...p.tables, { ...selectedTable, id, label: selectedTable.label + "b", x: selectedTable.x + 1, y: selectedTable.y + 1 }] }));
    setSel({ type: "table", id });
  };

  const savePlan = async () => {
    const next = { ...plan, updatedAt: new Date().toISOString(), source: plan.source === "default" ? ("editor" as const) : plan.source };
    const v = validatePlan(next);
    if (!v.ok) {
      setSaveState("Cannot save: " + v.error);
      return;
    }
    lsSet(LS_PLAN + VENUE_ID, next);
    setPlan(next);
    try {
      const r = await fetch("/api/floor-plan", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ venueId: VENUE_ID, plan: next }) });
      const j = await r.json();
      setSaveState(j?.ok ? "Saved for " + next.venueName + " · " + new Date().toLocaleTimeString() : "Saved on this device (server: " + (j?.error || "error") + ")");
    } catch {
      setSaveState("Saved on this device");
    }
    setDirty(false);
  };

  const resetPlan = () => {
    const fresh = marloweAndVinePlan();
    mutate(() => fresh);
    try {
      localStorage.removeItem(LS_PLAN + VENUE_ID);
    } catch {
      /* ignore */
    }
    setSaveState("Reset to the demo layout (not yet saved)");
  };

  const exportPlan = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = plan.venueId + "-floor-plan.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importPlanJson = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const v = validatePlan({ ...data, venueId: VENUE_ID });
      if (!v.ok) return setSaveState("Import failed: " + v.error);
      mutate(() => ({ ...v.plan, venueId: VENUE_ID }));
      setSaveState("Imported floor plan JSON");
    } catch {
      setSaveState("Import failed: invalid JSON");
    }
  };

  const uploadTrace = async (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, 1400 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * s);
        c.height = Math.round(img.height * s);
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        const dataUrl = c.toDataURL("image/jpeg", 0.85);
        const mpp = (plan.widthM - 1) / c.width;
        mutate((p) => ({ ...p, background: { dataUrl, opacity: 0.5, metersPerPixel: mpp, pxW: c.width, pxH: c.height, x: 0.5, y: 0.5 } }));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const cancelReservation = async (id: string) => {
    setReservations((prev) => prev.map((r) => (r.id === id ? { ...r, status: "cancelled" } : r)));
    const localRes = lsGet<TableReservation[]>(LS_RES + VENUE_ID) || [];
    lsSet(LS_RES + VENUE_ID, localRes.map((r) => (r.id === id ? { ...r, status: "cancelled" } : r)));
    fetch("/api/table-reservations?venue=" + VENUE_ID + "&id=" + id, { method: "DELETE" }).catch(() => undefined);
  };

  const dayReservations = reservations.filter((r) => r.date === date).sort((a, b) => a.time.localeCompare(b.time));

  return (
    <div className="relative min-h-screen w-full bg-[#06080c] text-slate-100">
      {/* Header */}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-white/10 bg-[#06080c]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10">
              ← Demos
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white sm:text-base">{plan.venueName}</span>
                <span className="hidden rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline-block">Restaurant · Overhead Table Booking</span>
              </div>
              <p className="text-[11px] text-slate-400">{plan.location}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/demo/skyline" className="hidden rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10 sm:inline-block">
              Skyline 3D zones
            </Link>
            <div className="flex rounded-full border border-white/15 bg-white/5 p-0.5" role="group" aria-label="View mode">
              <button type="button" onClick={() => setMode("iso")} aria-pressed={mode === "iso"} className={"flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold " + (mode === "iso" ? "bg-[#c8ff3d] text-black" : "text-slate-300")}>
                <Layers className="h-3.5 w-3.5" /> 2.5D
              </button>
              <button type="button" onClick={() => setMode("top")} aria-pressed={mode === "top"} className={"flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold " + (mode === "top" ? "bg-[#c8ff3d] text-black" : "text-slate-300")}>
                <MapIcon className="h-3.5 w-3.5" /> Top-down
              </button>
            </div>
            <button type="button" onClick={() => setAdminOpen((v) => !v)} className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10">
              <Settings className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Admin</span> ({reservations.filter((r) => r.status !== "cancelled").length})
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1600px] grid-cols-1 gap-3 px-3 pb-4 pt-[76px] lg:grid-cols-[300px_1fr] lg:pt-[72px]">
        {/* Controls */}
        <aside className="order-1 space-y-3 lg:order-none">
          {!editing ? (
            <div className="rounded-2xl border border-white/10 bg-[#0b0f16]/90 p-4">
              <div className="text-[11px] font-mono uppercase tracking-widest text-[#c8ff3d]">Find your table</div>
              <p className="mt-1 text-xs text-slate-400">{plan.tagline}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 lg:grid-cols-1">
                <label className="block text-xs">
                  <span className="text-slate-400">Date</span>
                  <input type="date" value={date} min={todayIso()} onChange={(e) => { setDate(e.target.value); setSelectedIds([]); }} className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-2 py-2 text-sm text-white" aria-label="Reservation date" />
                </label>
                <label className="block text-xs">
                  <span className="text-slate-400">Party</span>
                  <div className="mt-1 flex items-center rounded-xl border border-white/15 bg-white/5">
                    <button type="button" aria-label="Fewer guests" onClick={() => setParty((p) => Math.max(1, p - 1))} className="px-2.5 py-2 text-white">−</button>
                    <span className="flex-1 text-center text-sm font-semibold text-white" data-testid="party-size">{party}</span>
                    <button type="button" aria-label="More guests" onClick={() => setParty((p) => Math.min(20, p + 1))} className="px-2.5 py-2 text-white">+</button>
                  </div>
                </label>
                <label className="block text-xs">
                  <span className="text-slate-400">Time</span>
                  <select value={time} onChange={(e) => { setTime(e.target.value); }} className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-2 py-2 text-sm text-white" aria-label="Seating time">
                    {slots.map((s) => (
                      <option key={s} value={s} className="bg-[#0b0f16]">{s}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mt-4 grid grid-cols-4 gap-1.5 text-center text-[11px] lg:grid-cols-2">
                {(["available", "held", "booked", "joinable"] as const).map((k) => (
                  <div key={k} className="rounded-xl border border-white/10 bg-white/[0.03] px-2 py-1.5">
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLORS[k] }} />
                      <span className="font-bold text-white" data-testid={"count-" + k}>{counts[k]}</span>
                    </div>
                    <div className="capitalize text-slate-400">{k}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Grey tables don&apos;t fit your party size. Blue-ringed tables can be joined for larger parties. Turn time {plan.turnMinutes} min.</p>
            </div>
          ) : (
            <EditorPanel
              plan={plan}
              tool={tool}
              setTool={setTool}
              areaKind={areaKind}
              setAreaKind={setAreaKind}
              newTableShape={newTableShape}
              setNewTableShape={setNewTableShape}
              selectedTable={selectedTable}
              selectedArea={selectedArea}
              selectedWall={selectedWall}
              updateTable={updateTable}
              mutate={mutate}
              deleteSelected={deleteSelected}
              duplicateTable={duplicateTable}
              undo={undo}
              savePlan={savePlan}
              resetPlan={resetPlan}
              exportPlan={exportPlan}
              importPlanJson={importPlanJson}
              uploadTrace={uploadTrace}
              openWizard={() => setWizardOpen(true)}
              saveState={saveState}
              dirty={dirty}
              exit={() => { setEditing(false); setSel(null); }}
            />
          )}

          {/* Accessible table list (also the mobile/keyboard alternative) */}
          {!editing && (
            <div className="hidden rounded-2xl border border-white/10 bg-[#0b0f16]/90 p-3 lg:block">
              <div className="mb-2 text-[11px] font-mono uppercase tracking-widest text-slate-400">Tables · {totalSeats(plan)} seats</div>
              <div className="grid max-h-[38vh] grid-cols-3 gap-1.5 overflow-y-auto pr-1">
                {plan.tables.filter((t) => t.active).map((t) => {
                  const st = availability.find((a) => a.tableId === t.id)?.status || "available";
                  return (
                    <button key={t.id} type="button" onClick={() => onTableClick(t.id)} className={"rounded-lg border px-1.5 py-1.5 text-left text-[11px] " + (selectedIds.includes(t.id) ? "border-[#c8ff3d] bg-white/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]")}>
                      <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[st] }} />
                      <span className="font-semibold text-white">{t.label}</span>
                      <span className="block text-[10px] text-slate-400">{t.seats} seats</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* Floor */}
        <section className="relative order-2 h-[62vh] min-h-[420px] overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(ellipse_at_center,#0e1520_0%,#06080c_70%)] lg:h-[calc(100vh-92px)]" data-testid="floor-stage">
          <FloorPlanCanvas
            plan={plan}
            mode={editing ? "top" : mode}
            availability={availability}
            selectedTableIds={selectedIds}
            joinHighlightIds={party > 2 ? joinHighlight : []}
            onTableClick={onTableClick}
            editor={editorApi}
          />
          <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-2 text-[10px]">
            {(["available", "held", "booked", "joinable"] as const).map((k) => (
              <span key={k} className="flex items-center gap-1 rounded-full border border-white/10 bg-[#0b0f16]/80 px-2 py-1 capitalize text-slate-300">
                <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[k] }} /> {k}
              </span>
            ))}
          </div>
          {editing && <div className="absolute left-3 top-3 rounded-full border border-[#c8ff3d]/40 bg-[#0b0f16]/85 px-3 py-1 text-[11px] font-semibold text-[#c8ff3d]">Editor · top-down · snap 0.25 m</div>}
        </section>
      </main>

      {/* Booking panel */}
      {panelOpen && !editing && (
        <div className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-xl p-3 sm:inset-auto sm:right-6 sm:top-24 sm:w-[420px] sm:p-0" role="dialog" aria-label="Reserve table">
          <div className="max-h-[82vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0b0f16]/97 p-5 shadow-2xl backdrop-blur-xl">
            <button type="button" onClick={closePanel} aria-label="Close reservation" className="absolute right-6 top-3 rounded-full border border-white/10 bg-white/5 p-2 text-slate-300 sm:right-3">
              <X className="h-4 w-4" />
            </button>
            {!confirmed ? (
              <form onSubmit={submit} className="space-y-3">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-widest text-[#14f1c9]">{plan.venueName}</span>
                  <h3 className="mt-1 text-xl font-bold text-white">
                    {selectedTables.length > 1 ? "Joined tables " : "Table "}
                    {selectedTables.map((t) => t.label).join(" + ")}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {selectedTables.reduce((a, t) => a + t.seats, 0)} seats · {selectedTables.map((t) => plan.areas.find((a) => a.id === t.areaId)?.name).filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(", ")}
                  </p>
                </div>
                {notice && <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200" data-testid="booking-notice">{notice}</div>}
                {selectionCheck && !selectionCheck.ok && !notice && <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{selectionCheck.reason}</div>}

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <label>
                    <span className="text-slate-400">Date</span>
                    <input type="date" value={date} min={todayIso()} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-2 py-2 text-white" />
                  </label>
                  <label>
                    <span className="text-slate-400">Guests</span>
                    <input type="number" min={1} max={20} value={party} onChange={(e) => setParty(Math.max(1, Number(e.target.value) || 1))} className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-2 py-2 text-white" />
                  </label>
                  <div>
                    <span className="text-slate-400">Time</span>
                    <div className="mt-1 rounded-xl border border-white/15 bg-white/5 px-2 py-2 text-white">{time}</div>
                  </div>
                </div>

                <div>
                  <span className="text-xs text-slate-400">Live seating times for this table</span>
                  <div className="mt-1.5 grid max-h-36 grid-cols-4 gap-1.5 overflow-y-auto pr-1">
                    {tableSlots.map((s) => (
                      <button
                        key={s.time}
                        type="button"
                        disabled={!s.available}
                        title={s.reason}
                        onClick={() => {
                          setTime(s.time);
                          setNotice(null);
                          holdSelection(selectedIds, s.time).then((r) => {
                            if (!r.ok) setNotice(r.error);
                          });
                        }}
                        className={"rounded-lg border px-1 py-1.5 text-xs font-semibold " + (time === s.time && s.available ? "border-[#c8ff3d] bg-[#c8ff3d] text-black" : s.available ? "border-white/10 bg-white/5 text-white hover:border-white/30" : "cursor-not-allowed border-white/5 bg-white/[0.02] text-slate-600 line-through")}
                      >
                        {s.time}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedTables[0]?.joinGroup && (
                  <div className="text-[11px] text-sky-300">Joinable group “{selectedTables[0].joinGroup}”: tap neighbouring highlighted tables on the plan to combine them.</div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input type="text" placeholder="Your full name" value={guestName} onChange={(e) => setGuestName(e.target.value)} required className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-500" />
                  <input type="email" placeholder="Email for confirmation" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} required className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-500" />
                </div>
                <input type="text" placeholder="Occasion, allergies or requests (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-500" />
                <button type="submit" disabled={submitting || !selectionCheck?.ok || !tableSlots.find((s) => s.time === time)?.available} className="w-full rounded-xl bg-[#c8ff3d] py-3 text-sm font-bold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">
                  {submitting ? "Reserving…" : "Confirm Reservation · " + time}
                </button>
                <p className="text-center text-[10px] text-slate-500">Your table is held for 8 minutes while you complete this form.</p>
              </form>
            ) : (
              <div className="space-y-4 py-2 text-center" data-testid="confirmation">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                  <Check className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-mono uppercase tracking-widest text-emerald-400">Reservation Confirmed</div>
                  <h3 className="mt-1 text-2xl font-bold text-white">{confirmed.tableIds.length > 1 ? "Tables " : "Table "}{confirmed.tableLabel}</h3>
                  <p className="mt-1 text-sm text-slate-300">{confirmed.date} at {confirmed.time} · {confirmed.guests} guests</p>
                  <div className="mt-2 inline-block rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-xs text-[#c8ff3d]">Confirmation #{confirmed.code}</div>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <button type="button" onClick={() => downloadIcs(confirmed)} className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15">
                    <Download className="h-3.5 w-3.5" /> Add to Calendar (.ics)
                  </button>
                  <a href={buildGoogleCalendarUrl(reservationAsBooking(plan, confirmed))} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-xl bg-[#c8ff3d] px-4 py-2.5 text-xs font-bold text-black">
                    <Calendar className="h-3.5 w-3.5" /> Google Calendar <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <button type="button" onClick={closePanel} className="text-xs text-slate-400 underline">Back to the floor plan</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin drawer */}
      {adminOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-white/15 bg-[#090d14]/97 p-5 shadow-2xl backdrop-blur-xl" data-testid="admin-drawer">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h3 className="text-base font-bold text-white">Restaurant Admin</h3>
              <p className="text-xs text-slate-400">Floor plan, tables & reservations</p>
            </div>
            <button type="button" onClick={() => setAdminOpen(false)} aria-label="Close admin" className="rounded-full bg-white/5 p-2 text-slate-300">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { setEditing(true); setAdminOpen(false); setPanelOpen(false); setMode("top"); }} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#c8ff3d] px-3 py-2.5 text-xs font-bold text-black">
              <Pencil className="h-3.5 w-3.5" /> Edit floor plan
            </button>
            <button type="button" onClick={() => { setWizardOpen(true); setAdminOpen(false); }} className="flex items-center justify-center gap-1.5 rounded-xl border border-[#14f1c9]/40 bg-[#14f1c9]/10 px-3 py-2.5 text-xs font-bold text-[#14f1c9]">
              <Upload className="h-3.5 w-3.5" /> Import your space
            </button>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
            <label>
              <span className="text-slate-400">Opens</span>
              <input type="number" min={0} max={23} value={plan.openHour} onChange={(e) => mutate((p) => ({ ...p, openHour: Number(e.target.value) }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-white" />
            </label>
            <label>
              <span className="text-slate-400">Closes</span>
              <input type="number" min={1} max={24} value={plan.closeHour} onChange={(e) => mutate((p) => ({ ...p, closeHour: Number(e.target.value) }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-white" />
            </label>
            <label>
              <span className="text-slate-400">Turn (min)</span>
              <input type="number" min={30} max={300} step={15} value={plan.turnMinutes} onChange={(e) => mutate((p) => ({ ...p, turnMinutes: Number(e.target.value) }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-white" />
            </label>
          </div>
          <button type="button" onClick={savePlan} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2 text-xs font-semibold text-white">
            <Save className="h-3.5 w-3.5" /> Save venue settings
          </button>
          {saveState && <p className="mt-1 text-[11px] text-slate-400">{saveState}</p>}

          <div className="mt-5">
            <h4 className="text-xs font-mono uppercase tracking-wider text-[#14f1c9]">Reservations on {date} ({dayReservations.length})</h4>
            <div className="mt-2 space-y-2">
              {dayReservations.map((b) => (
                <div key={b.id} className={"rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs " + (b.status === "cancelled" ? "opacity-50" : "")}>
                  <div className="flex items-center justify-between">
                    <strong className="text-white">Table {b.tableLabel}</strong>
                    <span className="font-mono text-[#c8ff3d]">{b.code}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-slate-300">
                    <Users className="h-3 w-3" /> {b.guestName} · {b.guests} guests · {b.time}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{b.guestEmail}</span>
                    {b.status !== "cancelled" ? (
                      <button type="button" onClick={() => cancelReservation(b.id)} className="text-rose-300 hover:underline">Cancel</button>
                    ) : (
                      <span>Cancelled</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          {plan.references.length > 0 && (
            <div className="mt-5">
              <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400">Reference media ({plan.references.length})</h4>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {plan.references.map((r) => (r.dataUrl ? <img key={r.id} src={r.dataUrl} alt={r.name} className="h-16 w-full rounded-lg object-cover" /> : <div key={r.id} className="flex h-16 items-center justify-center rounded-lg bg-white/5 p-1 text-center text-[10px] text-slate-400">{r.name}</div>))}
              </div>
            </div>
          )}
        </div>
      )}

      {wizardOpen && (
        <ImportWizard
          venueId={VENUE_ID}
          venueName={plan.venueName}
          currentPlan={plan}
          onClose={() => setWizardOpen(false)}
          onApply={(p, summary) => {
            mutate(() => ({ ...p, venueId: VENUE_ID }));
            setWizardOpen(false);
            setEditing(true);
            setAdminOpen(false);
            setMode("top");
            setSaveState("Imported: " + summary + ". Fine-tune, then Save.");
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function EditorPanel(props: {
  plan: FloorPlan;
  tool: EditorTool;
  setTool: (t: EditorTool) => void;
  areaKind: AreaKind;
  setAreaKind: (k: AreaKind) => void;
  newTableShape: TableShape;
  setNewTableShape: (s: TableShape) => void;
  selectedTable?: FloorTable;
  selectedArea?: FloorPlan["areas"][number];
  selectedWall?: FloorPlan["walls"][number];
  updateTable: (id: string, patch: Partial<FloorTable>) => void;
  mutate: (fn: (p: FloorPlan) => FloorPlan) => void;
  deleteSelected: () => void;
  duplicateTable: () => void;
  undo: () => void;
  savePlan: () => void;
  resetPlan: () => void;
  exportPlan: () => void;
  importPlanJson: (f: File) => void;
  uploadTrace: (f: File) => void;
  openWizard: () => void;
  saveState: string | null;
  dirty: boolean;
  exit: () => void;
}) {
  const { plan, tool, setTool, selectedTable, selectedArea, selectedWall } = props;
  const tools: Array<{ k: EditorTool; label: string }> = [
    { k: "select", label: "Select / move" },
    { k: "table", label: "+ Table" },
    { k: "wall", label: "+ Wall" },
    { k: "area", label: "+ Area" },
  ];
  const input = "mt-0.5 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-white";
  return (
    <div className="space-y-3 rounded-2xl border border-[#c8ff3d]/25 bg-[#0b0f16]/95 p-4" data-testid="editor-panel">
      <div className="flex items-center justify-between">
        <div className="text-[11px] font-mono uppercase tracking-widest text-[#c8ff3d]">Floor-plan editor</div>
        <button type="button" onClick={props.exit} className="text-xs text-slate-400 underline">Done</button>
      </div>
      <div className="grid grid-cols-4 gap-1 lg:grid-cols-2">
        {tools.map((t) => (
          <button key={t.k} type="button" onClick={() => setTool(t.k)} aria-pressed={tool === t.k} className={"rounded-lg px-2 py-1.5 text-[11px] font-semibold " + (tool === t.k ? "bg-[#c8ff3d] text-black" : "border border-white/10 bg-white/5 text-slate-300")}>
            {t.label}
          </button>
        ))}
      </div>
      {tool === "table" && (
        <label className="block text-xs text-slate-400">
          New table shape
          <select value={props.newTableShape} onChange={(e) => props.setNewTableShape(e.target.value as TableShape)} className={input}>
            {(["round", "square", "rect", "booth", "bar"] as TableShape[]).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <span className="mt-1 block text-[10px]">Tap the plan to place it.</span>
        </label>
      )}
      {tool === "area" && (
        <label className="block text-xs text-slate-400">
          Area type
          <select value={props.areaKind} onChange={(e) => props.setAreaKind(e.target.value as AreaKind)} className={input}>
            {(["dining", "patio", "bar", "window", "private", "kitchen", "entrance"] as AreaKind[]).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <span className="mt-1 block text-[10px]">Drag on the plan to draw the area.</span>
        </label>
      )}
      {tool === "wall" && <p className="text-[10px] text-slate-400">Drag on the plan to draw a wall.</p>}

      {selectedTable && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs" data-testid="table-props">
          <div className="font-semibold text-white">Table {selectedTable.label}</div>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-slate-400">Label<input value={selectedTable.label} onChange={(e) => props.updateTable(selectedTable.id, { label: e.target.value })} className={input} /></label>
            <label className="text-slate-400">Seats<input type="number" min={1} max={30} value={selectedTable.seats} onChange={(e) => props.updateTable(selectedTable.id, { seats: Math.max(1, Number(e.target.value)) })} className={input} /></label>
            <label className="text-slate-400">Shape
              <select value={selectedTable.shape} onChange={(e) => props.updateTable(selectedTable.id, { shape: e.target.value as TableShape })} className={input}>
                {(["round", "square", "rect", "booth", "bar"] as TableShape[]).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="text-slate-400">Min party<input type="number" min={1} value={selectedTable.minParty} onChange={(e) => props.updateTable(selectedTable.id, { minParty: Math.max(1, Number(e.target.value)) })} className={input} /></label>
            <label className="text-slate-400">Max party<input type="number" min={1} value={selectedTable.maxParty} onChange={(e) => props.updateTable(selectedTable.id, { maxParty: Math.max(1, Number(e.target.value)) })} className={input} /></label>
            <label className="text-slate-400">Rotate°<input type="number" step={15} value={selectedTable.rotation} onChange={(e) => props.updateTable(selectedTable.id, { rotation: Number(e.target.value) })} className={input} /></label>
            <label className="text-slate-400">Width m<input type="number" step={0.1} min={0.3} value={selectedTable.w} onChange={(e) => props.updateTable(selectedTable.id, { w: Number(e.target.value) })} className={input} /></label>
            <label className="text-slate-400">Depth m<input type="number" step={0.1} min={0.3} value={selectedTable.h} onChange={(e) => props.updateTable(selectedTable.id, { h: Number(e.target.value) })} className={input} /></label>
            <label className="text-slate-400">Join group<input value={selectedTable.joinGroup || ""} placeholder="none" onChange={(e) => props.updateTable(selectedTable.id, { joinGroup: e.target.value.trim() || null })} className={input} /></label>
          </div>
          <label className="flex items-center gap-2 text-slate-300">
            <input type="checkbox" checked={selectedTable.active} onChange={(e) => props.updateTable(selectedTable.id, { active: e.target.checked })} /> Bookable
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={props.duplicateTable} className="flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-slate-200"><Copy className="h-3 w-3" /> Duplicate</button>
            <button type="button" onClick={props.deleteSelected} className="flex items-center gap-1 rounded-lg border border-rose-400/30 px-2 py-1 text-rose-300"><Trash2 className="h-3 w-3" /> Delete</button>
          </div>
        </div>
      )}
      {selectedArea && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
          <div className="font-semibold text-white">Area</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-slate-400">Name<input value={selectedArea.name} onChange={(e) => props.mutate((p) => ({ ...p, areas: p.areas.map((a) => (a.id === selectedArea.id ? { ...a, name: e.target.value } : a)) }))} className={input} /></label>
            <label className="text-slate-400">Type
              <select value={selectedArea.kind} onChange={(e) => props.mutate((p) => ({ ...p, areas: p.areas.map((a) => (a.id === selectedArea.id ? { ...a, kind: e.target.value as AreaKind } : a)) }))} className={input}>
                {(["dining", "patio", "bar", "window", "private", "kitchen", "entrance"] as AreaKind[]).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="text-slate-400">Width m<input type="number" step={0.25} value={selectedArea.w} onChange={(e) => props.mutate((p) => ({ ...p, areas: p.areas.map((a) => (a.id === selectedArea.id ? { ...a, w: Number(e.target.value) } : a)) }))} className={input} /></label>
            <label className="text-slate-400">Depth m<input type="number" step={0.25} value={selectedArea.h} onChange={(e) => props.mutate((p) => ({ ...p, areas: p.areas.map((a) => (a.id === selectedArea.id ? { ...a, h: Number(e.target.value) } : a)) }))} className={input} /></label>
          </div>
          <button type="button" onClick={props.deleteSelected} className="flex items-center gap-1 rounded-lg border border-rose-400/30 px-2 py-1 text-rose-300"><Trash2 className="h-3 w-3" /> Delete area</button>
        </div>
      )}
      {selectedWall && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
          <div className="font-semibold text-white">Wall · {Math.hypot(selectedWall.x2 - selectedWall.x1, selectedWall.y2 - selectedWall.y1).toFixed(2)} m</div>
          <label className="block text-slate-400">Kind
            <select value={selectedWall.kind || "wall"} onChange={(e) => props.mutate((p) => ({ ...p, walls: p.walls.map((w) => (w.id === selectedWall.id ? { ...w, kind: e.target.value as "wall" } : w)) }))} className={input}>
              {["wall", "window", "door", "opening"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <button type="button" onClick={props.deleteSelected} className="flex items-center gap-1 rounded-lg border border-rose-400/30 px-2 py-1 text-rose-300"><Trash2 className="h-3 w-3" /> Delete wall</button>
        </div>
      )}

      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
        <div className="font-semibold text-white">Trace background</div>
        {plan.background ? (
          <>
            <label className="block text-slate-400">Opacity {Math.round(plan.background.opacity * 100)}%
              <input type="range" min={0} max={1} step={0.05} value={plan.background.opacity} onChange={(e) => { const v = Number(e.target.value); props.mutate((p) => ({ ...p, background: p.background ? { ...p.background, opacity: v } : null })); }} className="w-full" />
            </label>
            <label className="block text-slate-400">Scale (m per px) {plan.background.metersPerPixel.toFixed(4)}
              <input type="range" min={0.002} max={0.1} step={0.0005} value={plan.background.metersPerPixel} onChange={(e) => { const v = Number(e.target.value); props.mutate((p) => ({ ...p, background: p.background ? { ...p.background, metersPerPixel: v } : null })); }} className="w-full" />
            </label>
            <button type="button" onClick={() => props.mutate((p) => ({ ...p, background: null }))} className="text-rose-300 hover:underline">Remove background</button>
          </>
        ) : (
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 px-2 py-1.5 text-slate-200">
            <Upload className="h-3 w-3" /> Upload floor-plan image
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && props.uploadTrace(e.target.files[0])} />
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="text-slate-400">Floor width m<input type="number" step={0.5} value={plan.widthM} onChange={(e) => props.mutate((p) => ({ ...p, widthM: Math.max(3, Number(e.target.value)) }))} className={input} /></label>
        <label className="text-slate-400">Floor depth m<input type="number" step={0.5} value={plan.heightM} onChange={(e) => props.mutate((p) => ({ ...p, heightM: Math.max(3, Number(e.target.value)) }))} className={input} /></label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={props.savePlan} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#c8ff3d] py-2 text-xs font-bold text-black"><Save className="h-3.5 w-3.5" /> Save venue{props.dirty ? " *" : ""}</button>
        <button type="button" onClick={props.openWizard} className="flex items-center justify-center gap-1.5 rounded-xl border border-[#14f1c9]/40 bg-[#14f1c9]/10 py-2 text-xs font-bold text-[#14f1c9]"><Plus className="h-3.5 w-3.5" /> Import your space</button>
        <button type="button" onClick={props.undo} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 py-2 text-xs text-slate-200"><RotateCcw className="h-3.5 w-3.5" /> Undo</button>
        <button type="button" onClick={props.resetPlan} className="rounded-xl border border-white/15 py-2 text-xs text-slate-200">Reset demo layout</button>
        <button type="button" onClick={props.exportPlan} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 py-2 text-xs text-slate-200"><Download className="h-3.5 w-3.5" /> Export JSON</button>
        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 py-2 text-xs text-slate-200">
          <Upload className="h-3.5 w-3.5" /> Import JSON
          <input type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && props.importPlanJson(e.target.files[0])} />
        </label>
      </div>
      {props.saveState && <p className="text-[11px] text-slate-400" data-testid="save-state">{props.saveState}</p>}
      <p className="text-[10px] text-slate-500">{plan.tables.length} tables · {totalSeats(plan)} seats · {plan.walls.length} walls · {plan.areas.length} areas</p>
    </div>
  );
}
