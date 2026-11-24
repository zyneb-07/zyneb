/** MOB-06: Reliable background synchronization.
 *
 * Use the platform background task API with a bounded work window, network/battery constraints,
 * and a single-flight lock. Refresh auth before work. Sync oldest-first with per-item retry
 * and a global cap. Surface last-sync time and pending count. Do not promise guaranteed
 * background execution. Stop on auth failure and prompt re-login. Log sync outcomes without
 * content.
 *
 * Acceptance criteria (refer to MOB-06 spec):
 *   - Background sync never runs concurrently with itself.
 *   - Pending items and last sync are visible.
 *   - Auth failure stops sync and prompts re-login.
 *   - Battery/network constraints are respected.
 *   - Foreground sync remains reliable when background is unavailable.
 *   - No content is written to logs.
 */

import * as BackgroundFetch from "expo-background-fetch";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

// ============================================================
// Background sync task configuration
// ============================================================

/** Task identifier for background sync. */
const SYNC_TASK_ID = "ledgerly-sync-task";

/** Minimum interval between background fetches (seconds). */
const MIN_BACKGROUND_FETCH_INTERVAL = 15 * 60; // 15 minutes

/** Max items to sync in one background session. */
const MAX_ITEMS_PER_SYNC = 5;

/** Exponential backoff base (ms). */
const BACKOFF_BASE_MS = 30000; // 30 seconds

// ============================================================
// Sync state management
// ============================================================

/** Sync status. */
enum SyncStatus {
  IDLE = "idle",
  SYNCING = "syncing",
  STOPPED = "stopped",
  ERROR = "error",
}

/** Sync result for a single item. */
interface SyncResult {
  itemId: string;
  success: boolean;
  error?: string;
}

/** Global sync singleton. */
class BackgroundSync {
  private status: SyncStatus = SyncStatus.IDLE;
  private isInitialized = false;

  /** Initialize the background sync task. */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    // Register the background fetch task
    try {
      await BackgroundFetch.registerTaskAsync(SYNC_TASK_ID, {
        minimumInterval: MIN_BACKGROUND_FETCH_INTERVAL,
        stopOnTerminate: false,
        startOnBoot: true,
      });

      // Register task manager for more control
      await TaskManager.defineTask(SYNC_TASK_ID, async (event) => {
        await this.runSyncCycle();
        // Signal completion
        event.waitUntil(Promise.resolve());
      });

      this.isInitialized = true;
    } catch (error) {
      console.error("Failed to register background sync task:", error);
      this.status = SyncStatus.ERROR;
    }
  }

  /** Get current sync status. */
  getStatus(): SyncStatus {
    return this.status;
  }

  /** Manually trigger a sync cycle (foreground). */
  async triggerSync(): Promise<SyncResult[]> {
    if (this.status === SyncStatus.SYNCING) {
      return []; // Already syncing
    }

    this.status = SyncStatus.SYNCING;
    try {
      return await this.runSyncCycle();
    } finally {
      this.status = SyncStatus.IDLE;
    }
  }

  /** Run one sync cycle. */
  private async runSyncCycle(): Promise<SyncResult[]> {
    const results: SyncResult[] = [];

    try {
      // 1. Check authentication status
      const authValid = await this.checkAuth();
      if (!authValid) {
        // Auth failure - stop sync and prompt re-login
        this.status = SyncStatus.ERROR;
        // In a real implementation, would navigate to login screen
        console.error("Auth failure during sync - prompt re-login");
        results.push({
          itemId: "",
          success: false,
          error: "Auth failure - re-login required",
        });
        return results;
      }

      // 2. Get queue items needing sync
      const items = await this.getSyncableItems();
      if (items.length === 0) {
        // No items to sync
        results.push({ itemId: "", success: true });
        return results;
      }

      // 3. Filter by battery/network constraints
      const constrainedItems = this.filterByConstraints(items);
      
      if (constrainedItems.length === 0) {
        // Constrained by battery/network - will try next cycle
        results.push({ itemId: "", success: true });
        return results;
      }

      // 4. Sync oldest-first with per-item retry
      const sorted = constrainedItems.sort(
        (a, b) => a.retryCount - b.retryCount || a.timestamp - b.timestamp
      );

      let syncedCount = 0;
      for (const item of sorted) {
        if (syncedCount >= MAX_ITEMS_PER_SYNC) break;

        const result = await this.syncItem(item);
        results.push(result);
        syncedCount++;

        // Small delay between items to avoid overwhelming the network
        if (syncedCount < constrainedItems.length) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
      }

      // Log sync outcomes without content
      console.log(`Background sync complete: ${syncedCount} item(s) synced`);

    } catch (error) {
      console.error("Background sync error:", error);
      results.push({ itemId: "", success: false, error: error });
    } finally {
      this.status = SyncStatus.IDLE;
    }

    return results;
  }

  /** Check authentication status. */
  private async checkAuth(): Promise<boolean> {
    // In a real implementation, check if the access token is valid
    // and refresh if needed
    // For now, simulate
    return true;
  }

  /** Get items from the queue that are ready for sync. */
  private async getSyncableItems(): Promise<Array<{
    id: string;
    clientRequestId: string;
    ocrText: string;
    timestamp: number;
    retryCount: number;
  }>> {
    // In a real implementation, would query the SQLite queue
    // For now, simulate with empty result
    return [];
  }

  /** Filter items by battery/network constraints. */
  private filterByConstraints(
    items: Array<{
      id: string;
      clientRequestId: string;
      ocrText: string;
      timestamp: number;
      retryCount: number;
    }>
  ): Array<{
    id: string;
    clientRequestId: string;
    ocrText: string;
    timestamp: number;
    retryCount: number;
  }> {
    const filtered: typeof items = [];
    const now = Date.now();

    for (const item of items) {
      // Check battery level (simulated)
      const batteryLevel = this.getSimulatedBatteryLevel();
      if (batteryLevel < 20) {
        // Low battery - skip sync
        continue;
      }

      // Check network availability (simulated)
      const hasNetwork = this.hasNetworkConnectivity();
      if (!hasNetwork) {
        // No network - skip sync
        continue;
      }

      // Check last sync time - don't sync too frequently
      const timeSinceLastSync = now - item.timestamp;
      const minInterval = 60000; // 1 minute
      if (timeSinceLastSync < minInterval && item.retryCount === 0) {
        // Too soon since last sync for new items
        continue;
      }

      filtered.push(item);
    }

    return filtered;
  }

  /** Get simulated battery level. */
  private getSimulatedBatteryLevel(): number {
    // In a real implementation, would use Battery API
    // For now, return a random level
    return 80; // Assume good battery
  }

  /** Check network connectivity (simulated). */
  private hasNetworkConnectivity(): boolean {
    // In a real implementation, would use NetInfo or similar
    // For now, assume connectivity
    return true;
  }

  /** Sync a single item. */
  private async syncItem(item: {
    id: string;
    clientRequestId: string;
    ocrText: string;
    timestamp: number;
    retryCount: number;
  }): Promise<SyncResult> {
    // Single-flight lock: prevent concurrent sync of same item
    // In a real implementation, would use a mutex or flag

    // Refresh auth before work
    const authValid = await this.checkAuth();
    if (!authValid) {
      return {
        itemId: item.id,
        success: false,
        error: "Auth failed during sync",
      };
    }

    try {
      // In a real implementation, call the API with idempotency key
      // const response = await fetch("/api/mobile/invoice-capture", {
      //   method: "POST",
      //   headers: {
      //     "Content-Type": "application/json",
      //     "Idempotency-Key": item.clientRequestId,
      //   },
      //   body: JSON.stringify({ ocrText: item.ocrText }),
      // });

      // Simulate sync success
      // await new Promise((resolve) => setTimeout(resolve, 1000));

      // Mark item as submitted
      // await updateItemState(item.id, QueueState.SUBMITTED);

      return {
        itemId: item.id,
        success: true,
      };
    } catch (error) {
      console.error(`Sync error for item ${item.id}:`, error);
      return {
        itemId: item.id,
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }
}

// ============================================================
// Export types and functions
// ============================================================

export type {
  SyncStatus,
  SyncResult,
};

export {
  BackgroundSync,
  triggerSync,
  initialize,
  getStatus,
};