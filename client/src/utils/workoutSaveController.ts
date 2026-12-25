export interface SaveRequestOptions {
  keepalive?: boolean;
}

export interface WorkoutSaveControllerOptions<TUpdates> {
  delayMs?: number;
  save: (workoutId: string, updates: TUpdates, options?: SaveRequestOptions) => Promise<unknown>;
  onError?: (error: unknown, workoutId: string) => void;
  onSaved?: (workoutId: string) => void;
}

interface WorkoutEntry<TUpdates> {
  timer: ReturnType<typeof setTimeout> | null;
  pendingUpdates: TUpdates | null;
  failedUpdates: TUpdates | null;
  inFlight: Promise<void> | null;
}

export const WORKOUT_SAVE_DEBOUNCE_MS = 800;

/**
 * Coordinates debounced autosaves, immediate saves, page-hide flushes, and
 * pre-completion/abandon flushes per workout log ID.
 */
export class WorkoutSaveController<TUpdates> {
  private readonly delayMs: number;
  private readonly saveFn: WorkoutSaveControllerOptions<TUpdates>['save'];
  private readonly onError?: WorkoutSaveControllerOptions<TUpdates>['onError'];
  private readonly onSaved?: WorkoutSaveControllerOptions<TUpdates>['onSaved'];
  private readonly entries = new Map<string, WorkoutEntry<TUpdates>>();

  constructor(options: WorkoutSaveControllerOptions<TUpdates>) {
    this.delayMs = options.delayMs ?? WORKOUT_SAVE_DEBOUNCE_MS;
    this.saveFn = options.save;
    this.onError = options.onError;
    this.onSaved = options.onSaved;
  }

  private getOrCreateEntry(workoutId: string): WorkoutEntry<TUpdates> {
    let entry = this.entries.get(workoutId);
    if (!entry) {
      entry = {
        timer: null,
        pendingUpdates: null,
        failedUpdates: null,
        inFlight: null,
      };
      this.entries.set(workoutId, entry);
    }
    return entry;
  }

  hasPending(workoutId: string): boolean {
    const entry = this.entries.get(workoutId);
    if (!entry) return false;
    return (
      entry.timer !== null ||
      entry.pendingUpdates !== null ||
      entry.failedUpdates !== null ||
      entry.inFlight !== null
    );
  }

  schedule(workoutId: string, updates: TUpdates): void {
    const entry = this.getOrCreateEntry(workoutId);
    entry.pendingUpdates = updates;
    entry.failedUpdates = null;

    if (entry.timer !== null) {
      clearTimeout(entry.timer);
    }

    entry.timer = setTimeout(() => {
      entry.timer = null;
      void this.flush(workoutId).catch(() => {
        // Error already reported via onError and retained in failedUpdates.
      });
    }, this.delayMs);
  }

  saveImmediate(workoutId: string, updates: TUpdates): Promise<void> {
    const entry = this.getOrCreateEntry(workoutId);
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.pendingUpdates = updates;
    entry.failedUpdates = null;
    return this.flush(workoutId);
  }

  async flush(workoutId: string, options?: SaveRequestOptions): Promise<void> {
    const entry = this.entries.get(workoutId);
    if (!entry) return;

    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }

    if (entry.inFlight) {
      try {
        await entry.inFlight;
      } catch (err) {
        // If no newer edits superseded the failed in-flight save, surface the error
        // unless failedUpdates was cleared. Wait: if in-flight failed, failedUpdates
        // was populated; if no newer pendingUpdates arrived, do not proceed silently.
        if (entry.pendingUpdates === null) {
          throw err;
        }
      }
    }

    while (entry.pendingUpdates !== null || entry.failedUpdates !== null) {
      const updatesToSend = entry.pendingUpdates ?? entry.failedUpdates;
      if (updatesToSend === null) break;

      entry.pendingUpdates = null;
      entry.failedUpdates = null;

      let caughtError: unknown = null;
      const run = (async () => {
        try {
          await this.saveFn(workoutId, updatesToSend, options);
          this.onSaved?.(workoutId);
        } catch (err) {
          caughtError = err;
          if (entry.pendingUpdates === null) {
            entry.failedUpdates = updatesToSend;
          }
          this.onError?.(err, workoutId);
          throw err;
        }
      })();

      entry.inFlight = run.finally(() => {
        if (entry.inFlight === run) {
          entry.inFlight = null;
        }
      });

      try {
        await entry.inFlight;
      } catch (err) {
        if (entry.pendingUpdates === null) {
          throw caughtError ?? err;
        }
      }
    }
  }

  cancel(workoutId: string): void {
    const entry = this.entries.get(workoutId);
    if (!entry) return;
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.pendingUpdates = null;
    entry.failedUpdates = null;
  }
}
