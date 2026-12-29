"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, Calendar, Check, Clock, Download, ExternalLink, Settings, Sparkles, Users, X } from "lucide-react";
import {
  VENUE_PRESETS,
  type VenuePresetKey,
  type SpatialZone,
  type SpatialBooking,
  generateTimeSlots,
  buildIcsContent,
  buildGoogleCalendarUrl,
} from "./spatialData";
import { SpatialFloorPlan3D } from "./SpatialFloorPlan3D";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function SpatialBookingExperience() {
  const [presetKey, setPresetKey] = useState<VenuePresetKey>("restaurant");
  const [zones, setZones] = useState<SpatialZone[]>(() => VENUE_PRESETS.restaurant.zones);
  const [hoveredZoneId, setHoveredZoneId] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [webglOk, setWebglOk] = useState(true);

  const [bookings, setBookings] = useState<SpatialBooking[]>(() => [
    {
      id: "bk_seed_1",
      code: "SKY-8421",
      zoneId: "sunset-terrace",
      zoneName: "Sunset Terrace",
      venueName: "Skyline Rooftop Miami",
      date: todayIso(),
      time: "19:30",
      guests: 4,
      guestName: "Elena Vance",
      guestEmail: "elena@example.com",
      notes: "Anniversary sunset table",
      createdAt: new Date().toISOString(),
    },
  ]);

  // Booking modal state
  const [date, setDate] = useState<string>(todayIso);
  const [guests, setGuests] = useState<number>(2);
  const [time, setTime] = useState<string>("");
  const [guestName, setGuestName] = useState<string>("");
  const [guestEmail, setGuestEmail] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [confirmed, setConfirmed] = useState<SpatialBooking | null>(null);

  const preset = VENUE_PRESETS[presetKey];
  const selectedZone = useMemo(() => zones.find((z) => z.id === selectedZoneId) || null, [zones, selectedZoneId]);
  const hoveredZone = useMemo(() => zones.find((z) => z.id === hoveredZoneId) || null, [zones, hoveredZoneId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (!gl) setWebglOk(false);
    } catch {
      setWebglOk(false);
    }
  }, []);

  const switchPreset = (key: VenuePresetKey) => {
    setPresetKey(key);
    setZones(VENUE_PRESETS[key].zones);
    setSelectedZoneId(null);
    setHoveredZoneId(null);
    setBookingModalOpen(false);
    setConfirmed(null);
  };

  const slots = useMemo(() => {
    if (!selectedZone) return [];
    return generateTimeSlots(selectedZone, date, bookings);
  }, [selectedZone, date, bookings]);

  const openBooking = () => {
    if (!selectedZone) return;
    setGuests(Math.max(selectedZone.capacityMin, Math.min(2, selectedZone.capacityMax)));
    const firstAvail = generateTimeSlots(selectedZone, date, bookings).find((s) => s.available);
    setTime(firstAvail?.time || `${String(selectedZone.openHour).padStart(2, "0")}:00`);
    setConfirmed(null);
    setBookingModalOpen(true);
  };

  const submitBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone || !guestName.trim() || !guestEmail.trim() || !time) return;
    const code = `${preset.venueName.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newBooking: SpatialBooking = {
      id: `bk_${Date.now()}`,
      code,
      zoneId: selectedZone.id,
      zoneName: selectedZone.name,
      venueName: preset.venueName,
      date,
      time,
      guests,
      guestName: guestName.trim(),
      guestEmail: guestEmail.trim(),
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    };
    setBookings((prev) => [newBooking, ...prev]);
    setConfirmed(newBooking);
  };

  const downloadIcs = (b: SpatialBooking) => {
    const blob = new Blob([buildIcsContent(b)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${b.code.toLowerCase()}-reservation.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateZoneField = (id: string, patch: Partial<SpatialZone>) => {
    setZones((prev) => prev.map((z) => (z.id === id ? { ...z, ...patch } : z)));
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#06080c] text-slate-100">
      {/* Top Floating Architectural Header */}
      <header className="fixed top-0 left-0 right-0 z-30 border-b border-white/10 bg-[#06080c]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10">
              ← Demos
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white sm:text-base">{preset.venueName}</span>
                <span className="hidden rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 sm:inline-block">
                  3D Spatial Booking
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{preset.location}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto">
            {(Object.keys(VENUE_PRESETS) as VenuePresetKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => switchPreset(k)}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  presetKey === k
                    ? "bg-[#c8ff3d] text-black font-semibold"
                    : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                {VENUE_PRESETS[k].label.split(" · ")[0]}
              </button>
            ))}
            <Link
              href="/demo/restaurant"
              className="whitespace-nowrap rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20"
            >
              Restaurant · Table Map
            </Link>
            <button
              type="button"
              onClick={() => setAdminOpen((v) => !v)}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              <Settings className="h-3.5 w-3.5" />
              Admin ({bookings.length})
            </button>
          </div>
        </div>
      </header>

      {/* Main Interactive 3D Stage (or Accessible 2D/Isometric Fallback) */}
      <main className="relative h-screen w-full pt-16">
        {webglOk && !reducedMotion ? (
          <div className="h-full w-full">
            <SpatialFloorPlan3D
              zones={zones}
              hoveredZoneId={hoveredZoneId}
              selectedZone={selectedZone}
              onHoverZone={setHoveredZoneId}
              onSelectZone={(z) => setSelectedZoneId(z.id)}
              reducedMotion={reducedMotion}
            />
          </div>
        ) : (
          /* Reduced-motion / No-WebGL Accessible Interactive Floor Plan */
          <div className="mx-auto flex h-full max-w-5xl flex-col justify-center px-4 py-8">
            <div className="mb-4 text-xs font-mono uppercase tracking-widest text-amber-300">
              Accessible Floor Plan Mode (Reduced Motion / 2D)
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {zones
                .filter((z) => z.active)
                .map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => setSelectedZoneId(z.id)}
                    className={`rounded-2xl border p-5 text-left transition ${
                      selectedZone?.id === z.id
                        ? "border-[#c8ff3d] bg-white/10"
                        : "border-white/10 bg-[#10151f] hover:border-white/30"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: z.accent }} />
                      <span className="text-xs text-slate-400">{z.minSpendLabel}</span>
                    </div>
                    <h3 className="mt-3 text-lg font-bold text-white">{z.name}</h3>
                    <p className="mt-1 text-xs text-slate-400">{z.subtitle}</p>
                    <div className="mt-3 text-xs text-emerald-300">
                      {z.capacityMin}–{z.capacityMax} guests · {z.openHour}:00–{z.closeHour}:00
                    </div>
                  </button>
                ))}
            </div>
          </div>
        )}

        {/* Overview Bottom Zone Selector Bar */}
        {!selectedZone && (
          <div className="pointer-events-none fixed bottom-4 left-0 right-0 z-20 px-4">
            <div className="pointer-events-auto mx-auto max-w-5xl rounded-2xl border border-white/12 bg-[#0b0f16]/90 p-4 backdrop-blur-xl shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-widest text-[#c8ff3d]">
                    <Sparkles className="h-3.5 w-3.5" /> Interactive 3D Floor Plan
                  </div>
                  <p className="mt-0.5 text-xs text-slate-300 sm:text-sm">
                    {hoveredZone ? `${hoveredZone.name} — ${hoveredZone.subtitle}` : preset.tagline}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-400">Click any zone to fly in</span>
              </div>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {zones
                  .filter((z) => z.active)
                  .map((z) => (
                    <button
                      key={z.id}
                      type="button"
                      onMouseEnter={() => setHoveredZoneId(z.id)}
                      onMouseLeave={() => setHoveredZoneId(null)}
                      onClick={() => setSelectedZoneId(z.id)}
                      className="flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-xs transition hover:border-white/30 hover:bg-white/10"
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: z.accent }} />
                      <div>
                        <div className="font-semibold text-white">{z.name}</div>
                        <div className="text-[10px] text-slate-400">{z.capacityMin}–{z.capacityMax} guests · {z.minSpendLabel}</div>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* Eye-Level Zone View HUD ("< Back to the layout" + "Book this room") */}
        {selectedZone && (
          <>
            <div className="fixed top-20 left-4 z-20 sm:left-6">
              <button
                type="button"
                onClick={() => {
                  setSelectedZoneId(null);
                  setBookingModalOpen(false);
                }}
                className="flex items-center gap-2 rounded-full border border-white/20 bg-[#090c12]/85 px-4 py-2 text-xs font-semibold text-white backdrop-blur-xl hover:bg-white/15"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to the layout
              </button>
            </div>

            <div className="fixed bottom-4 left-4 right-4 z-20 mx-auto max-w-2xl rounded-2xl border border-white/15 bg-[#090c12]/90 p-5 backdrop-blur-xl shadow-2xl">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-md">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: selectedZone.accent }} />
                    <span className="text-[11px] font-mono uppercase tracking-widest text-amber-300">{selectedZone.vibeTag}</span>
                  </div>
                  <h2 className="mt-1 text-xl font-bold text-white sm:text-2xl">{selectedZone.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">{selectedZone.description}</p>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-400">
                    <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 text-[#14f1c9]" /> {selectedZone.capacityMin}–{selectedZone.capacityMax} guests</span>
                    <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-[#14f1c9]" /> {selectedZone.openHour}:00 – {selectedZone.closeHour}:00</span>
                    <span className="font-semibold text-white">{selectedZone.minSpendLabel}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={openBooking}
                  className="w-full rounded-xl bg-[#c8ff3d] px-5 py-3 text-sm font-bold text-black shadow-lg shadow-[#c8ff3d]/20 transition hover:brightness-110 sm:w-auto"
                >
                  Book this room →
                </button>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Dark-Mode Luxury Reservation Modal */}
      {bookingModalOpen && selectedZone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-lg rounded-3xl border border-white/15 bg-[#0b0f16] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setBookingModalOpen(false)}
              className="absolute top-4 right-4 rounded-full border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>

            {!confirmed ? (
              <form onSubmit={submitBooking} className="space-y-4">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-widest text-[#14f1c9]">{preset.venueName}</span>
                  <h3 className="mt-1 text-xl font-bold text-white">Reserve {selectedZone.name}</h3>
                  <p className="text-xs text-slate-400">{selectedZone.subtitle} · {selectedZone.minSpendLabel}</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs">
                    <span className="text-slate-400">Guests ({selectedZone.capacityMin}–{selectedZone.capacityMax})</span>
                    <input
                      type="number"
                      min={selectedZone.capacityMin}
                      max={selectedZone.capacityMax}
                      value={guests}
                      onChange={(e) => setGuests(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white"
                      required
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="text-slate-400">Date</span>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white"
                      required
                    />
                  </label>
                </div>

                <div>
                  <span className="text-xs text-slate-400">Live Available Time Slots</span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2 max-h-36 overflow-y-auto pr-1">
                    {slots.map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={!slot.available || slot.seatsLeft < guests}
                        onClick={() => setTime(slot.time)}
                        className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                          time === slot.time
                            ? "border-[#c8ff3d] bg-[#c8ff3d] text-black"
                            : slot.available && slot.seatsLeft >= guests
                            ? "border-white/10 bg-white/5 text-white hover:border-white/30"
                            : "border-white/5 bg-white/[0.02] text-slate-600 line-through cursor-not-allowed"
                        }`}
                      >
                        {slot.time}
                        <span className="block text-[9px] font-normal opacity-75">{slot.seatsLeft} left</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Your full name"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
                    required
                  />
                  <input
                    type="email"
                    placeholder="Email for confirmation"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
                    required
                  />
                </div>
                <input
                  type="text"
                  placeholder="Occasion or special requests (optional)"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
                />

                <button
                  type="submit"
                  className="w-full rounded-xl bg-[#c8ff3d] py-3 text-sm font-bold text-black transition hover:brightness-110"
                >
                  Confirm Reservation · {time || "Select time"}
                </button>
              </form>
            ) : (
              <div className="space-y-4 text-center py-2">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                  <Check className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-mono uppercase tracking-widest text-emerald-400">Reservation Confirmed</div>
                  <h3 className="mt-1 text-2xl font-bold text-white">{confirmed.zoneName}</h3>
                  <p className="mt-1 text-sm text-slate-300">
                    {confirmed.date} at {confirmed.time} · {confirmed.guests} guests
                  </p>
                  <div className="mt-2 inline-block rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-xs text-[#c8ff3d]">
                    Confirmation #{confirmed.code}
                  </div>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => downloadIcs(confirmed)}
                    className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
                  >
                    <Download className="h-3.5 w-3.5" /> Add to Calendar (.ics)
                  </button>
                  <a
                    href={buildGoogleCalendarUrl(confirmed)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 rounded-xl bg-[#c8ff3d] px-4 py-2.5 text-xs font-bold text-black"
                  >
                    <Calendar className="h-3.5 w-3.5" /> Google Calendar <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Drawer: Edit Zones, Capacity, Hours + Live Bookings List */}
      {adminOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-white/15 bg-[#090d14]/95 p-5 backdrop-blur-xl shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h3 className="text-base font-bold text-white">Spatial Admin Console</h3>
              <p className="text-xs text-slate-400">Edit live zones, capacities, hours & reservations</p>
            </div>
            <button type="button" onClick={() => setAdminOpen(false)} className="rounded-full bg-white/5 p-2 text-slate-300">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 space-y-3">
            <h4 className="text-xs font-mono uppercase tracking-wider text-[#c8ff3d]">Zones ({zones.length})</h4>
            {zones.map((z) => (
              <div key={z.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <input
                    value={z.name}
                    onChange={(e) => updateZoneField(z.id, { name: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs font-semibold text-white"
                  />
                  <label className="flex items-center gap-1 text-[11px] text-slate-300 shrink-0">
                    <input
                      type="checkbox"
                      checked={z.active}
                      onChange={(e) => updateZoneField(z.id, { active: e.target.checked })}
                    />
                    Live
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <label>
                    <span className="text-slate-400">Max Cap</span>
                    <input
                      type="number"
                      min={1}
                      value={z.capacityMax}
                      onChange={(e) => updateZoneField(z.id, { capacityMax: Number(e.target.value) })}
                      className="mt-0.5 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-white"
                    />
                  </label>
                  <label>
                    <span className="text-slate-400">Open Hr</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={z.openHour}
                      onChange={(e) => updateZoneField(z.id, { openHour: Number(e.target.value) })}
                      className="mt-0.5 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-white"
                    />
                  </label>
                  <label>
                    <span className="text-slate-400">Close Hr</span>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={z.closeHour}
                      onChange={(e) => updateZoneField(z.id, { closeHour: Number(e.target.value) })}
                      className="mt-0.5 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-white"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 space-y-2">
            <h4 className="text-xs font-mono uppercase tracking-wider text-[#14f1c9]">Bookings ({bookings.length})</h4>
            {bookings.map((b) => (
              <div key={b.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-white">{b.zoneName}</strong>
                  <span className="font-mono text-[#c8ff3d]">{b.code}</span>
                </div>
                <div className="mt-1 text-slate-300">
                  {b.guestName} · {b.guests} guests · {b.date} {b.time}
                </div>
                <div className="text-[11px] text-slate-500">{b.guestEmail}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
