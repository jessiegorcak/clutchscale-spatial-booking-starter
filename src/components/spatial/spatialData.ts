export type VenuePresetKey = "restaurant" | "venue" | "gym" | "office" | "real_estate";

export interface SpatialZone {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  capacityMin: number;
  capacityMax: number;
  minSpendLabel: string;
  openHour: number; // 24h
  closeHour: number; // 24h
  accent: string;
  position: [number, number, number];
  size: [number, number, number];
  cameraEye: [number, number, number];
  cameraTarget: [number, number, number];
  vibeTag: string;
  active: boolean;
}

export interface SpatialBooking {
  id: string;
  code: string;
  zoneId: string;
  zoneName: string;
  venueName: string;
  date: string;
  time: string;
  guests: number;
  guestName: string;
  guestEmail: string;
  notes: string;
  createdAt: string;
}

export interface VenuePreset {
  key: VenuePresetKey;
  label: string;
  venueName: string;
  location: string;
  tagline: string;
  zones: SpatialZone[];
}

export const VENUE_PRESETS: Record<VenuePresetKey, VenuePreset> = {
  restaurant: {
    key: "restaurant",
    label: "Restaurant · Skyline Rooftop",
    venueName: "Skyline Rooftop Miami",
    location: "Brickell Key · 42nd Floor",
    tagline: "Select any architectural zone on the 3D floor plan to step inside at eye level and reserve your exact table.",
    zones: [
      {
        id: "sunset-terrace",
        name: "Sunset Terrace",
        subtitle: "Open-air Biscayne Bay edge tables",
        description: "Unobstructed 270° skyline panorama with glass windbreaks, warm brass lanterns, and dedicated sommelier service.",
        capacityMin: 2,
        capacityMax: 6,
        minSpendLabel: "$95 / guest",
        openHour: 17,
        closeHour: 23,
        accent: "#f59e0b",
        position: [-4.2, 0.35, -2.4],
        size: [3.6, 0.7, 2.8],
        cameraEye: [-4.2, 1.55, -0.3],
        cameraTarget: [-4.2, 0.9, -2.8],
        vibeTag: "Golden Hour Favorite",
        active: true,
      },
      {
        id: "chefs-counter",
        name: "Chef's Counter",
        subtitle: "10-seat open-flame marble tasting bar",
        description: "Front-row seating overlooking the wood-fired hearth with an 8-course seasonal omakase & coastal grill progression.",
        capacityMin: 1,
        capacityMax: 4,
        minSpendLabel: "$145 / guest",
        openHour: 18,
        closeHour: 22,
        accent: "#fb7185",
        position: [0.4, 0.45, -2.6],
        size: [3.4, 0.9, 2.2],
        cameraEye: [0.4, 1.5, -0.6],
        cameraTarget: [0.4, 0.95, -2.8],
        vibeTag: "Tasting Menu",
        active: true,
      },
      {
        id: "vip-sky-cabana",
        name: "VIP Sky Cabana",
        subtitle: "Private elevated corner lounge",
        description: "Sunken velvet banquettes, bespoke sound zoning, private terrace access, and curated bottle & caviar service.",
        capacityMin: 4,
        capacityMax: 14,
        minSpendLabel: "$220 / guest",
        openHour: 18,
        closeHour: 23,
        accent: "#c8ff3d",
        position: [4.5, 0.55, -1.8],
        size: [3.2, 1.1, 3.4],
        cameraEye: [4.1, 1.6, 0.7],
        cameraTarget: [4.5, 1.0, -2.0],
        vibeTag: "Private VIP",
        active: true,
      },
      {
        id: "glass-atrium",
        name: "The Glass Atrium",
        subtitle: "Skylight dining room & botanical bar",
        description: "Climate-controlled architectural glass pavilion framed by olive trees, acoustic limestone walls, and starlight views.",
        capacityMin: 2,
        capacityMax: 10,
        minSpendLabel: "$110 / guest",
        openHour: 17,
        closeHour: 23,
        accent: "#14f1c9",
        position: [-2.4, 0.45, 2.1],
        size: [4.4, 0.9, 3.0],
        cameraEye: [-2.4, 1.55, 4.4],
        cameraTarget: [-2.4, 0.95, 1.8],
        vibeTag: "All-Weather Luxury",
        active: true,
      },
      {
        id: "main-dining",
        name: "Main Dining Hall",
        subtitle: "Candlelit architectural core",
        description: "Plush walnut booths surrounding the sculptural marble cocktail island with live vinyl DJ curation after 9 PM.",
        capacityMin: 2,
        capacityMax: 8,
        minSpendLabel: "$75 / guest",
        openHour: 17,
        closeHour: 23,
        accent: "#38bdf8",
        position: [2.8, 0.4, 2.2],
        size: [4.0, 0.8, 2.8],
        cameraEye: [2.8, 1.55, 4.3],
        cameraTarget: [2.8, 0.9, 2.0],
        vibeTag: "Signature Vibe",
        active: true,
      },
    ],
  },
  venue: {
    key: "venue",
    label: "Event Venue · Glass Pavilion",
    venueName: "Aurelia Glass Pavilion",
    location: "West Vancouver Waterfront",
    tagline: "Walk the 3D event floor plan, inspect sightlines at eye level, and reserve rooms for weddings, galas, or offsites.",
    zones: [
      { id: "grand-ballroom", name: "Grand Waterfront Hall", subtitle: "Up to 180 seated guests", description: "Floor-to-ceiling ocean glass with rigged truss lighting and concert-grade acoustics.", capacityMin: 40, capacityMax: 180, minSpendLabel: "$4,500 / block", openHour: 9, closeHour: 23, accent: "#14f1c9", position: [-2.6, 0.5, -1.6], size: [5.0, 1.0, 3.4], cameraEye: [-2.6, 1.7, 1.2], cameraTarget: [-2.6, 1.0, -2.0], vibeTag: "Flagship Hall", active: true },
      { id: "garden-courtyard", name: "Sculpture Courtyard", subtitle: "Outdoor cocktail & ceremony lawn", description: "Heated stone terrace with water reflection basin and retractable glass pergola.", capacityMin: 20, capacityMax: 120, minSpendLabel: "$2,800 / block", openHour: 10, closeHour: 22, accent: "#c8ff3d", position: [3.4, 0.35, -1.4], size: [3.8, 0.7, 3.6], cameraEye: [3.4, 1.6, 1.4], cameraTarget: [3.4, 0.9, -1.8], vibeTag: "Ceremony Ready", active: true },
      { id: "boardroom-suite", name: "Executive Salon", subtitle: "Private VIP greenroom & bridal suite", description: "Soundproof lounge with espresso bar, 4K presentation wall, and private terrace.", capacityMin: 6, capacityMax: 24, minSpendLabel: "$950 / block", openHour: 8, closeHour: 22, accent: "#f59e0b", position: [0.4, 0.45, 2.5], size: [4.6, 0.9, 2.4], cameraEye: [0.4, 1.5, 4.6], cameraTarget: [0.4, 0.9, 2.2], vibeTag: "VIP Suite", active: true },
    ],
  },
  gym: {
    key: "gym",
    label: "Performance Gym · Apex Lab",
    venueName: "Apex Performance & Recovery Club",
    location: "North Shore · Vancouver",
    tagline: "Book private lifting bays, infrared sauna suites, cold-plunge circuits, and Zone 2 cardio studios in 3D.",
    zones: [
      { id: "strength-bay", name: "Private Strength Bay", subtitle: "Eleiko rack + calibrated plates", description: "Dedicated 400 sq ft training bay with force-plate telemetry and custom lighting.", capacityMin: 1, capacityMax: 4, minSpendLabel: "$65 / session", openHour: 6, closeHour: 21, accent: "#c8ff3d", position: [-3.2, 0.45, -1.2], size: [4.0, 0.9, 3.4], cameraEye: [-3.2, 1.55, 1.5], cameraTarget: [-3.2, 0.9, -1.6], vibeTag: "Pro Equipment", active: true },
      { id: "sauna-plunge", name: "Thermal Contrast Suite", subtitle: "Finnish sauna + 4°C cold plunge", description: "Private cedar sauna, dual cold plunge tubs, rain shower, and electrolyte bar.", capacityMin: 1, capacityMax: 4, minSpendLabel: "$85 / session", openHour: 6, closeHour: 22, accent: "#f59e0b", position: [2.6, 0.45, -1.2], size: [3.8, 0.9, 3.4], cameraEye: [2.6, 1.55, 1.5], cameraTarget: [2.6, 0.9, -1.6], vibeTag: "Recovery", active: true },
      { id: "zone2-studio", name: "Zone 2 Cardio Lab", subtitle: "Metabolic & VO2 testing bay", description: "Wattbike Atom, Woodway curve treadmill, and live HR zone projection screen.", capacityMin: 1, capacityMax: 6, minSpendLabel: "$45 / session", openHour: 6, closeHour: 21, accent: "#14f1c9", position: [-0.2, 0.4, 2.4], size: [5.2, 0.8, 2.4], cameraEye: [-0.2, 1.5, 4.6], cameraTarget: [-0.2, 0.9, 2.2], vibeTag: "Endurance", active: true },
    ],
  },
  office: {
    key: "office",
    label: "Executive Office · Park Royal",
    venueName: "Park Royal Executive Suites",
    location: "Suite 200 – 100 Park Royal South, West Vancouver",
    tagline: "Reserve boardrooms, podcast studios, and private day offices straight from the 3D floor plate.",
    zones: [
      { id: "boardroom-a", name: "North Shore Boardroom", subtitle: "16-seat 4K hybrid conference room", description: "Acoustic glass walls, dual 85-inch displays, cinema mic array, and espresso catering.", capacityMin: 2, capacityMax: 16, minSpendLabel: "$120 / hr", openHour: 8, closeHour: 20, accent: "#38bdf8", position: [-2.8, 0.45, -1.4], size: [4.4, 0.9, 3.2], cameraEye: [-2.8, 1.55, 1.4], cameraTarget: [-2.8, 0.9, -1.8], vibeTag: "Enterprise AV", active: true },
      { id: "podcast-studio", name: "Media & Podcast Suite", subtitle: "4-mic broadcast studio", description: "Acoustically treated recording room with Shure SM7B mics, Sony FX3 cameras, and RGB key lights.", capacityMin: 1, capacityMax: 6, minSpendLabel: "$150 / hr", openHour: 8, closeHour: 21, accent: "#c8ff3d", position: [2.8, 0.45, -1.4], size: [3.6, 0.9, 3.2], cameraEye: [2.8, 1.55, 1.4], cameraTarget: [2.8, 0.9, -1.8], vibeTag: "Creator Ready", active: true },
      { id: "focus-pods", name: "Private Day Offices", subtitle: "Quiet solo & duo executive offices", description: "Ergonomic standing desks, gigabit fiber, and mountain views.", capacityMin: 1, capacityMax: 3, minSpendLabel: "$55 / hr", openHour: 8, closeHour: 19, accent: "#14f1c9", position: [0.0, 0.4, 2.3], size: [5.4, 0.8, 2.4], cameraEye: [0.0, 1.5, 4.5], cameraTarget: [0.0, 0.9, 2.1], vibeTag: "Instant Access", active: true },
    ],
  },
  real_estate: {
    key: "real_estate",
    label: "Real Estate · Penthouse Tour",
    venueName: "The Meridian Penthouse Collection",
    location: "Coal Harbour · Private Viewing",
    tagline: "Explore each residence wing in 3D and schedule a private showing or architectural walkthrough.",
    zones: [
      { id: "great-room", name: "Panoramic Great Room", subtitle: "2,400 sq ft double-height living", description: "20-foot acoustic glass curtain walls overlooking Burrard Inlet and the North Shore peaks.", capacityMin: 1, capacityMax: 6, minSpendLabel: "Private Tour", openHour: 10, closeHour: 19, accent: "#f59e0b", position: [-2.6, 0.5, -1.4], size: [4.8, 1.0, 3.4], cameraEye: [-2.6, 1.65, 1.5], cameraTarget: [-2.6, 1.0, -1.8], vibeTag: "Harbour View", active: true },
      { id: "sky-terrace", name: "Private Rooftop Deck", subtitle: "1,800 sq ft wraparound terrace", description: "Outdoor travertine kitchen, sunken firepit lounge, and private lap spa.", capacityMin: 1, capacityMax: 8, minSpendLabel: "Private Tour", openHour: 10, closeHour: 19, accent: "#14f1c9", position: [3.2, 0.35, -1.2], size: [3.8, 0.7, 3.6], cameraEye: [3.2, 1.6, 1.6], cameraTarget: [3.2, 0.9, -1.6], vibeTag: "Outdoor Living", active: true },
      { id: "primary-wing", name: "Primary Residence Wing", subtitle: "Spa ensuite & walk-in gallery", description: "Book-matched Calacatta marble bath, steam shower, and bespoke walnut dressing room.", capacityMin: 1, capacityMax: 4, minSpendLabel: "Private Tour", openHour: 10, closeHour: 19, accent: "#c8ff3d", position: [0.2, 0.45, 2.5], size: [4.6, 0.9, 2.4], cameraEye: [0.2, 1.5, 4.7], cameraTarget: [0.2, 0.9, 2.2], vibeTag: "Primary Suite", active: true },
    ],
  },
};

export function generateTimeSlots(zone: SpatialZone, date: string, bookings: SpatialBooking[]): Array<{ time: string; seatsLeft: number; available: boolean }> {
  const slots: Array<{ time: string; seatsLeft: number; available: boolean }> = [];
  for (let h = zone.openHour; h < zone.closeHour; h++) {
    for (const m of [0, 30]) {
      const label = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      const bookedGuests = bookings
        .filter((b) => b.zoneId === zone.id && b.date === date && b.time === label)
        .reduce((acc, b) => acc + b.guests, 0);
      const seatsLeft = Math.max(0, zone.capacityMax - bookedGuests);
      slots.push({ time: label, seatsLeft, available: seatsLeft >= zone.capacityMin });
    }
  }
  return slots;
}

export function buildIcsContent(booking: SpatialBooking): string {
  const cleanDate = booking.date.replace(/-/g, "");
  const [hh, mm] = booking.time.split(":").map((n) => parseInt(n, 10) || 0);
  const start = `${cleanDate}T${String(hh).padStart(2, "0")}${String(mm).padStart(2, "0")}00`;
  const endH = Math.min(23, hh + 2);
  const end = `${cleanDate}T${String(endH).padStart(2, "0")}${String(mm).padStart(2, "0")}00`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ClutchScale//3D Spatial Booking//EN",
    "BEGIN:VEVENT",
    `UID:${booking.id}@clutchscale.com`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${booking.venueName} — ${booking.zoneName} (${booking.guests} guests)`,
    `DESCRIPTION:Reservation confirmed (${booking.code}). Guest: ${booking.guestName}. ${booking.notes || ""}`,
    `LOCATION:${booking.venueName}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export function buildGoogleCalendarUrl(booking: SpatialBooking): string {
  const cleanDate = booking.date.replace(/-/g, "");
  const [hh, mm] = booking.time.split(":").map((n) => parseInt(n, 10) || 0);
  const start = `${cleanDate}T${String(hh).padStart(2, "0")}${String(mm).padStart(2, "0")}00`;
  const end = `${cleanDate}T${String(Math.min(23, hh + 2)).padStart(2, "0")}${String(mm).padStart(2, "0")}00`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${booking.venueName} — ${booking.zoneName}`,
    dates: `${start}/${end}`,
    details: `Confirmation Code: ${booking.code} | Guests: ${booking.guests} | ${booking.notes || ""}`,
    location: booking.venueName,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
