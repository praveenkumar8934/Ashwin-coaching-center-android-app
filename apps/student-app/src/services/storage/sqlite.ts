import * as SQLite from "expo-sqlite";
import type { AttendanceStatus } from "@coachingos/shared-types";

let dbInstance: SQLite.SQLiteDatabase | null = null;

export interface PendingAttendanceDraft {
  id: string;
  client_mutation_id: string;
  batch_id: string;
  batch_name: string;
  attendance_date: string;
  records: Array<{ student_id: string; status: AttendanceStatus }>;
  base_version: number;
  status: "pending" | "conflict" | "error";
  attempts: number;
  last_error: string | null;
  created_at: string;
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync("coachingos_offline.db");
  await dbInstance.execAsync(`
    CREATE TABLE IF NOT EXISTS cache_entries (
      cache_key TEXT PRIMARY KEY NOT NULL,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pending_attendance_sync (
      id TEXT PRIMARY KEY NOT NULL,
      client_mutation_id TEXT UNIQUE NOT NULL,
      batch_id TEXT NOT NULL,
      batch_name TEXT NOT NULL DEFAULT '',
      attendance_date TEXT NOT NULL,
      records_json TEXT NOT NULL,
      base_version INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL
    );
  `);
  return dbInstance;
}

export async function writeCache<T>(key: string, payload: T): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO cache_entries (cache_key, payload_json, updated_at) VALUES (?, ?, ?)",
    key,
    JSON.stringify(payload),
    new Date().toISOString()
  );
}

export async function readCache<T>(key: string): Promise<{ data: T; updatedAt: string } | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ payload_json: string; updated_at: string }>(
    "SELECT payload_json, updated_at FROM cache_entries WHERE cache_key = ?",
    key
  );
  if (!row) return null;
  try {
    return { data: JSON.parse(row.payload_json) as T, updatedAt: row.updated_at };
  } catch {
    return null;
  }
}

export async function savePendingAttendanceDraft(params: {
  client_mutation_id: string;
  batch_id: string;
  batch_name: string;
  attendance_date: string;
  records: Array<{ student_id: string; status: AttendanceStatus }>;
  base_version: number;
}): Promise<void> {
  const db = await getDb();
  const draftKey = `${params.batch_id}_${params.attendance_date}`;
  await db.runAsync(
    `INSERT OR REPLACE INTO pending_attendance_sync
     (id, client_mutation_id, batch_id, batch_name, attendance_date, records_json, base_version, status, attempts, last_error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?)`,
    draftKey,
    params.client_mutation_id,
    params.batch_id,
    params.batch_name,
    params.attendance_date,
    JSON.stringify(params.records),
    params.base_version,
    new Date().toISOString()
  );
}

export async function listPendingAttendanceDrafts(): Promise<PendingAttendanceDraft[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    client_mutation_id: string;
    batch_id: string;
    batch_name: string;
    attendance_date: string;
    records_json: string;
    base_version: number;
    status: "pending" | "conflict" | "error";
    attempts: number;
    last_error: string | null;
    created_at: string;
  }>("SELECT * FROM pending_attendance_sync ORDER BY created_at DESC");

  return rows.map((r) => {
    let records: Array<{ student_id: string; status: AttendanceStatus }> = [];
    try {
      const parsed = JSON.parse(r.records_json);
      if (Array.isArray(parsed)) records = parsed as Array<{ student_id: string; status: AttendanceStatus }>;
    } catch {
      records = [];
    }
    return {
      id: r.id,
      client_mutation_id: r.client_mutation_id,
      batch_id: r.batch_id,
      batch_name: r.batch_name,
      attendance_date: r.attendance_date,
      records,
      base_version: r.base_version,
      status: r.status,
      attempts: r.attempts,
      last_error: r.last_error,
      created_at: r.created_at,
    };
  });
}

export async function removePendingAttendanceDraft(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("DELETE FROM pending_attendance_sync WHERE id = ?", id);
}

export async function updatePendingAttendanceDraftStatus(
  id: string,
  status: "pending" | "conflict" | "error",
  lastError: string | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "UPDATE pending_attendance_sync SET status = ?, attempts = attempts + 1, last_error = ? WHERE id = ?",
    status,
    lastError,
    id
  );
}

export async function clearOfflineCache(): Promise<void> {
  const db = await getDb();
  await db.execAsync("DELETE FROM cache_entries; DELETE FROM pending_attendance_sync;");
}
