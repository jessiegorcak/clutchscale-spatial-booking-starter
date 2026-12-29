import { Pool } from "pg";
import type { FloorPlan, TableHold, TableReservation } from "@/components/restaurant/floorPlan";

const g = globalThis as unknown as { __csPgPool?: Pool | null };

export function getPgPool(): Pool | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!g.__csPgPool) {
    g.__csPgPool = new Pool({ connectionString: url, max: 5 });
  }
  return g.__csPgPool;
}

export async function persistPlanToDb(venueId: string, plan: FloorPlan, source = "editor"): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;
  await pool
    .query(
      `INSERT INTO floor_plans (venue_id, venue_name, plan_json, source, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, now())
       ON CONFLICT (venue_id) DO UPDATE
       SET venue_name = EXCLUDED.venue_name, plan_json = EXCLUDED.plan_json, source = EXCLUDED.source, updated_at = now()`,
      [venueId, plan.venueName, JSON.stringify(plan), source]
    )
    .catch(() => {});
}

export async function persistReservationToDb(r: TableReservation): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;
  await pool
    .query(
      `INSERT INTO floor_table_reservations
        (id, code, venue_id, table_ids, table_label, reservation_date, reservation_time, duration_min, guests, guest_name, guest_email, notes, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        r.id,
        r.code,
        r.venueId,
        r.tableIds,
        r.tableLabel,
        r.date,
        r.time,
        r.durationMin,
        r.guests,
        r.guestName,
        r.guestEmail,
        r.notes || "",
        r.status,
      ]
    )
    .catch(() => {});
}

export async function cancelReservationInDb(venueId: string, id: string): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;
  await pool
    .query(
      `UPDATE floor_table_reservations SET status = 'cancelled' WHERE venue_id = $1 AND id = $2`,
      [venueId, id]
    )
    .catch(() => {});
}

export async function persistHoldToDb(h: TableHold): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;
  await pool
    .query(
      `INSERT INTO floor_table_holds (id, venue_id, table_ids, hold_date, hold_time, duration_min, session_id, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7, to_timestamp($8 / 1000.0))
       ON CONFLICT (id) DO NOTHING`,
      [h.id, h.venueId, h.tableIds, h.date, h.time, h.durationMin, h.sessionId, h.expiresAt]
    )
    .catch(() => {});
}

export async function releaseHoldInDb(venueId: string, sessionId: string): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;
  await pool
    .query(`DELETE FROM floor_table_holds WHERE venue_id = $1 AND session_id = $2`, [venueId, sessionId])
    .catch(() => {});
}
