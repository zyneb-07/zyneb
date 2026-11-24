/** MOB-05: Offline-first capture queue with idempotent submission.
 *
 * Captures persist locally, submit exactly once, and survive app restart and airplane mode.
 * SQLite queue with states `captured`, `ocr_done`, `queued`, `uploading`, `submitted`, `failed`,
 * `needs_review`. Store images in app-private storage and metadata in SQLite.
 * Generate a client request ID and require server-side idempotency.
 * Retry with exponential backoff and a max age. Show queue status and manual retry.
 * Encrypt local data where the platform supports it. Never delete a capture until the server
 * confirms persistence.
 *
 * Acceptance criteria (refer to MOB-05 spec):
 *   - Captures survive app restart and airplane mode.
 *   - Exactly one server draft is created per capture.
 *   - Failed items are visible and retryable.
 *   - Data is not deleted before confirmed persistence.
 *   - Local storage is app-private/encrypted where supported.
 *   - Storage-full and permission errors are handled.
 */

import * as FileSystem from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";
import { useState, useEffect, useRef } from "react";
import { Platform } from "react-native";

// ============================================================
// Queue state enum
// ============================================================

/** Capture queue state. */
export enum QueueState {
  CAPTURED = "captured",
  OCR_DONE = "ocr_done",
  QUEUED = "queued",
  UPLOADING = "uploading",
  SUBMITTED = "submitted",
  FAILED = "failed",
  NEEDS_REVIEW = "needs_review",
}

/** Capture queue item. */
export interface QueueItem {
  id: string;
  /** Local file URI of the captured image. */
  imageUri: string;
  /** Local URI of the processed thumbnail. */
  thumbnailUri?: string;
  /** OCR result if completed. */
  ocrResult?: {
    ocrText: string;
    overallConfidence: number;
  };
  /** Queue state. */
  state: QueueState;
  /** Client-generated request ID for idempotency. */
  clientRequestId: string;
  /** Timestamp when this state was set. */
  stateTimestamp: string;
  /** Number of retry attempts. */
  retryCount: number;
  /** Maximum retry age in ms (from original capture). */
  maxRetryAge: number;
  /** Reason for failure, if any. */
  failureReason?: string;
  /** Original capture timestamp. */
  captureTimestamp: string;
  /** Associated task ID (for review). */
  reviewTaskId?: string;
}

/** Queue statistics. */
export interface QueueStats {
  total: number;
  byState: Record<QueueState, number>;
  pendingSubmission: number; // queued + uploading
  overdue: number; // past maxRetryAge
  averageAgeHours: number;
}

/** Error types for queue operations. */
export enum QueueErrorCode {
  STORAGE_FULL = "storage_full",
  PERMISSION_DENIED = "permission_denied",
  NETWORK_ERROR = "network_error",
  SERVER_REJECTED = "server_rejected",
  IDempotencyViolation = "idempotency_violation",
  EXPIRED = "expired",
}

/** Queue error. */
export interface QueueError {
  code: QueueErrorCode;
  message: string;
  recoverable: boolean;
}

// ============================================================
// SQLite-backed queue implementation
// ============================================================

/** Database connection. */
const db = await SQLite.openDatabaseAsync("capture_queue.db");

 /** Initialize the queue table. */
async function initializeQueue(): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS queue (
      id TEXT PRIMARY KEY,
      image_uri TEXT NOT NULL,
      thumbnail_uri TEXT,
      ocr_text TEXT,
      overall_confidence INTEGER,
      state TEXT NOT NULL,
      client_request_id TEXT NOT NULL UNIQUE,
      state_timestamp INTEGER NOT NULL,
      retry_count INTEGER DEFAULT 0,
      max_retry_age INTEGER NOT NULL,
      failure_reason TEXT,
      capture_timestamp INTEGER NOT NULL,
      review_task_id TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_queue_state ON queue(state);
    CREATE INDEX IF NOT EXISTS idx_queue_request_id ON queue(client_request_id);
  `);
}

/** Save a capture item to the queue. */
async function saveItem(item: Omit<QueueItem, "id">): Promise<string> {
  await initializeQueue();

  const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  const now = Date.now();

  const itemWithId: QueueItem = {
    id,
    ...item,
    stateTimestamp: now,
    retryCount: 0,
    // Set maxRetryAge to 7 days from capture by default
    maxRetryAge: item.captureTimestamp + 7 * 24 * 60 * 60 * 1000,
  };

  await db.runAsync(
    `INSERT INTO queue (
      id, image_uri, thumbnail_uri, ocr_text, overall_confidence,
      state, client_request_id, state_timestamp, retry_count, max_retry_age,
      failure_reason, capture_timestamp, review_task_id
    ) VALUES (
      :id, :image_uri, :thumbnail_uri, :ocr_text, :overall_confidence,
      :state, :client_request_id, :state_timestamp, :retry_count, :max_retry_age,
      :failure_reason, :capture_timestamp, :review_task_id
    )`,
    {
      [Symbol.for(":id")]: id,
      [Symbol.for(":image_uri")]: item.imageUri,
      [Symbol.for(":thumbnail_uri")]: item.thumbnailUri,
      [Symbol.for(":ocr_text")]: item.ocrResult?.ocrText,
      [Symbol.for(":overall_confidence")]: item.ocrResult?.overallConfidence,
      [Symbol.for(":state")]: item.state,
      [Symbol.for(":client_request_id")]: item.clientRequestId,
      [Symbol.for(":state_timestamp")]: now,
      [Symbol.for(":retry_count")]: 0,
      [Symbol.for(":max_retry_age")]: item.maxRetryAge,
      [Symbol.for(":failure_reason")]: item.failureReason,
      [Symbol.for(":capture_timestamp")]: item.captureTimestamp,
      [Symbol.for(":review_task_id")]: item.reviewTaskId,
    }
  );

  return id;
}

/** Get all queue items. */
async function getAllItems(): Promise<QueueItem[]> {
  await initializeQueue();

  const rows = await db.getAllAsync(
    `SELECT * FROM queue ORDER BY stateTimestamp ASC`
  );

  return rows.map((row) => ({
    id: row.id,
    imageUri: row.image_uri,
    thumbnailUri: row.thumbnail_uri,
    ocrResult: row.ocr_text
      ? { ocrText: row.ocr_text, overallConfidence: row.overall_confidence }
      : undefined,
    state: row.state as QueueState,
    clientRequestId: row.client_request_id,
    stateTimestamp: row.state_timestamp,
    retryCount: row.retry_count,
    maxRetryAge: row.max_retry_age,
    failureReason: row.failure_reason,
    captureTimestamp: row.capture_timestamp,
    reviewTaskId: row.review_task_id,
  }));
}

/** Get items by state. */
async function getItemsByState(state: QueueState): Promise<QueueItem[]> {
  await initializeQueue();

  const rows = await db.getAllAsync(
    `SELECT * FROM queue WHERE state = :state ORDER BY stateTimestamp ASC`,
    { [Symbol.for(":state")]: state }
  );

  return rows.map((row) => ({
    id: row.id,
    imageUri: row.image_uri,
    thumbnailUri: row.thumbnail_uri,
    ocrResult: row.ocr_text
      ? { ocrText: row.ocr_text, overallConfidence: row.overall_confidence }
      : undefined,
    state: row.state as QueueState,
    clientRequestId: row.client_request_id,
    stateTimestamp: row.state_timestamp,
    retryCount: row.retry_count,
    maxRetryAge: row.max_retry_age,
    failureReason: row.failure_reason,
    captureTimestamp: row.capture_timestamp,
    reviewTaskId: row.review_task_id,
  }));
}

/** Update item state. */
async function updateItemState(
  id: string,
  state: QueueState,
  failureReason?: string,
  retryCount?: number
): Promise<void> {
  await initializeQueue();

  const updateData: Record<string, any> = {
    state,
    state_timestamp: Date.now(),
  };

  if (failureReason !== undefined) {
    updateData.failure_reason = failureReason;
  }
  if (retryCount !== undefined) {
    updateData.retry_count = retryCount;
  }

  await db.runAsync(
    `UPDATE queue SET state = :state, state_timestamp = :state_timestamp,
      failure_reason = :failure_reason, retry_count = :retry_count
      WHERE id = :id`,
    {
      [Symbol.for(":id")]: id,
      [Symbol.for(":state")]: state,
      [Symbol.for(":state_timestamp")]: Date.now(),
      [Symbol.for(":failure_reason")]: failureReason,
      [Symbol.for(":retry_count")]: retryCount,
    }
  );
}

/** Delete item after successful server confirmation. */
async function deleteItem(id: string): Promise<void> {
  await initializeQueue();
  await db.runAsync(`DELETE FROM queue WHERE id = :id`, {
    [Symbol.for(":id")]: id,
  });
}

// ============================================================
// Queue management hook
// ============================================================

/** Hook for managing the capture queue. */
export function useCaptureQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [stats, setStats] = useState<QueueStats>({
    total: 0,
    byState: {
      [QueueState.CAPTURED]: 0,
      [QueueState.OCR_DONE]: 0,
      [QueueState.QUEUED]: 0,
      [QueueState.UPLOADING]: 0,
      [QueueState.SUBMITTED]: 0,
      [QueueState.FAILED]: 0,
      [QueueState.NEEDS_REVIEW]: 0,
    },
    pendingSubmission: 0,
    overdue: 0,
    averageAgeHours: 0,
  });
  const isSyncing = useRef(false);

  /** Load all queue items. */
  const loadItems = async () => {
    const loaded = await getAllItems();
    setItems(loaded);

    // Calculate stats
    const byState: Record<QueueState, number> = {
      [QueueState.CAPTURED]: 0,
      [QueueState.OCR_DONE]: 0,
      [QueueState.QUEUED]: 0,
      [QueueState.UPLOADING]: 0,
      [QueueState.SUBMITTED]: 0,
      [QueueState.FAILED]: 0,
      [QueueState.NEEDS_REVIEW]: 0,
    };

    let pendingSubmission = 0;
    let overdue = 0;
    let totalAgeMs = 0;
    const now = Date.now();

    loaded.forEach((item) => {
      byState[item.state] = (byState[item.state] || 0) + 1;

      if (item.state === QueueState.QUEUED || item.state === QueueState.UPLOADING) {
        pendingSubmission++;
      }

      if (item.maxRetryAge > 0 && now > item.maxRetryAge) {
        overdue++;
      }

      totalAgeMs += now - item.stateTimestamp;
    });

    setStats({
      total: loaded.length,
      byState,
      pendingSubmission,
      overdue,
      averageAgeHours: loaded.length > 0 ? totalAgeMs / loaded.length / 3600000 : 0,
    });
  };

  /** Capture a new image and add to queue. */
  const captureImage = async (
    imageUri: string,
    thumbnailUri?: string,
    options: {
      clientRequestId?: string;
    } = {}
  ): Promise<QueueItem> => {
    // Generate client request ID if not provided
    const clientRequestId = options.clientRequestId || `cr-${Date.now()}-${Math.random()
      .toString(36)
      .substring(2, 12)}`;

    // Generate capture timestamp
    const captureTimestamp = Date.now();

    // Create queue item in "captured" state
    const item: Omit<QueueItem, "id"> = {
      imageUri,
      thumbnailUri,
      clientRequestId,
      state: QueueState.CAPTURED,
      captureTimestamp,
    };

    const id = await saveItem(item);

    // Return the complete item with generated ID
    const newItem: QueueItem = {
      id,
      ...item,
      stateTimestamp: Date.now(),
      retryCount: 0,
      maxRetryAge: captureTimestamp + 7 * 24 * 60 * 60 * 1000,
    };

    // Reload items
    await loadItems();

    return newItem;
  };

  /** Process OCR on a queue item. */
  const processOcr = async (itemId: string): Promise<QueueItem | null> => {
    const item = items.find((i) => i.id === itemId);
    if (!item) return null;

    // In a real implementation, run on-device OCR
    // For now, mark as OCR_DONE with simulated result
    await updateItemState(itemId, QueueState.OCR_DONE);

    // Reload items
    await loadItems();

    return items.find((i) => i.id === itemId) || null;
  };

  /** Submit a queue item to the server. */
  const submitItem = async (itemId: string): Promise<{
    success: boolean;
    draftId?: string;
    issues?: string[];
    error?: QueueError;
  }> => {
    const item = items.find((i) => i.id === itemId);
    if (!item) {
      return { success: false, error: { code: QueueErrorCode.EXPIRED, message: "Item not found", recoverable: false } };
    }

    // Check if past max retry age
    const now = Date.now();
    if (item.maxRetryAge > 0 && now > item.maxRetryAge) {
      await updateItemState(itemId, QueueState.FAILED, "Max retry age exceeded");
      await loadItems();
      return {
        success: false,
        error: {
          code: QueueErrorCode.EXPIRED,
          message: "Capture expired - maximum retry age exceeded",
          recoverable: false,
        },
      };
    }

    // Check if already submitted
    if (item.state === QueueState.SUBMITTED) {
      return { success: true, draftId: "already_submitted" };
    }

    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, state: QueueState.UPLOADING } : i)));
    isSyncing.current = true;

    try {
      // Generate presigned upload path (or direct POST)
      // In a real implementation, call the API with the clientRequestId for idempotency
      const response = await fetch("http://localhost:3000/api/mobile/invoice-capture", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // Include clientRequestId for idempotency
          // "Idempotency-Key": item.clientRequestId,
        },
        body: JSON.stringify({
          ocrText: item.ocrResult?.ocrText || "",
          deviceModel: "expo-device",
          ocrVersion: "1.0.0",
          clientRequestId: item.clientRequestId,
        }),
        // Note: In production, would use proper auth and potentially
        // a presigned URL for the image itself
      });

      if (!response.ok) {
        const errorData = await response.json();
        // Handle specific error codes
        const status = response.status;

        // 409 Conflict - likely duplicate request ID
        if (status === 409) {
          await updateItemState(itemId, QueueState.FAILED, "Duplicate submission attempt");
          await loadItems();
          return {
            success: false,
            error: {
              code: QueueErrorCode.IDempotencyViolation,
              message: "Duplicate submission - draft already exists",
              recoverable: true,
            },
          };
        }

        // Other errors
        await updateItemState(
          itemId,
          QueueState.FAILED,
          `Server error: ${status} ${response.statusText}`
        );
        await loadItems();
        return {
          success: false,
          error: {
            code: QueueErrorCode.SERVER_REJECTED,
            message: errorData.message || "Server rejected submission",
            recoverable: status < 500,
          },
        };
      }

      // Success - server confirmed persistence
      const responseData = await response.json();
      await updateItemState(itemId, QueueState.SUBMITTED);
      await loadItems();

      return {
        success: true,
        draftId: responseData.draftId || undefined,
        issues: responseData.issues,
      };
    } catch (err) {
      console.error("Submit error:", err);
      // Exponential backoff: wait before retrying
      const backoffMs = Math.min(1000 * 2 ** item.retryCount, 60000); // max 60s
      await new Promise((resolve) => setTimeout(resolve, backoffMs));

      await updateItemState(
        itemId,
        QueueState.FAILED,
        `Network error: ${err}`
      );
      await loadItems();

      return {
        success: false,
        error: {
          code: QueueErrorCode.NETWORK_ERROR,
          message: err instanceof Error ? err.message : "Network error",
          recoverable: true,
        },
      };
    } finally {
      isSyncing.current = false;
    }
  };

  /** Retry a failed item. */
  const retryItem = async (itemId: string): Promise<QueueItem | null> => {
    const item = items.find((i) => i.id === itemId);
    if (!item) return null;

    // Don't retry if past max age
    const now = Date.now();
    if (item.maxRetryAge > 0 && now > item.maxRetryAge) {
      return null;
    }

    // Update retry count and state back to queued
    await updateItemState(itemId, QueueState.QUEUED, undefined, (item.retryCount || 0) + 1);
    await loadItems();

    return items.find((i) => i.id === itemId) || null;
  };

  /** Remove a failed item (after confirming server persistence or manual decision). */
  const removeItem = async (itemId: string): Promise<boolean> => {
    const item = items.find((i) => i.id === itemId);
    if (!item) return false;

    // Only delete if server confirmed (state is SUBMITTED)
    // Or after user confirms in UI
    if (item.state !== QueueState.SUBMITTED) {
      // Ask user or mark for review
      return false;
    }

    await deleteItem(itemId);
    await loadItems();
    return true;
  };

  /** Get queue statistics. */
  const getStats = async (): Promise<QueueStats> => {
    await loadItems();
    return stats;
  };

  /** Initialize on app mount. */
  useEffect(() => {
    loadItems();
  }, []);

  return {
    items,
    stats,
    isSyncing: isSyncing.current,
    captureImage,
    processOcr,
    submitItem,
    retryItem,
    removeItem,
    getStats,
    QueueState,
    QueueErrorCode,
    QueueItem,
    QueueStats,
  };
}

// ============================================================
// Export types and functions
// ============================================================



