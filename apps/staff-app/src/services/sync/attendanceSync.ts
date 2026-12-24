import { CoachingApiError } from "@coachingos/api-client";
import { api } from "@/services/api";
import {
  listPendingAttendanceDrafts,
  removePendingAttendanceDraft,
  updatePendingAttendanceDraftStatus,
} from "@/services/storage/sqlite";

export interface SyncSummary {
  synced: number;
  conflicts: number;
  failed: number;
}

export async function syncPendingAttendanceDrafts(): Promise<SyncSummary> {
  const drafts = await listPendingAttendanceDrafts();
  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  for (const draft of drafts) {
    if (draft.status === "conflict") {
      conflicts += 1;
      continue;
    }
    try {
      await api.markBatchAttendance(draft.batch_id, {
        attendance_date: draft.attendance_date,
        base_version: draft.base_version,
        client_mutation_id: draft.client_mutation_id,
        records: draft.records,
      });
      await removePendingAttendanceDraft(draft.id);
      synced += 1;
    } catch (e) {
      if (e instanceof CoachingApiError && e.status === 409) {
        await updatePendingAttendanceDraftStatus(draft.id, "conflict", e.message);
        conflicts += 1;
      } else {
        await updatePendingAttendanceDraftStatus(
          draft.id,
          "error",
          e instanceof Error ? e.message : "Network error"
        );
        failed += 1;
      }
    }
  }

  return { synced, conflicts, failed };
}
