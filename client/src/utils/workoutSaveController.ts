export interface SaveRequestOptions {
  keepalive?: boolean;
}

export interface WorkoutSaveHandlers<TUpdates> {
  save: (workoutId: string, updates: TUpdates, options?: SaveRequestOptions) => Promise<unknown>;
  onError?: (error: unknown, workoutId: string) => void;
  onSaved?: (workoutId: string) => void;
}

export interface WorkoutSaveControllerOptions<TUpdates> {
  delayMs?: number;
  save?: WorkoutSaveHandlers<TUpdates>['save'];
  onError?: WorkoutSaveHandlers<TUpdates>['onError'];
  onSaved?: WorkoutSaveHandlers<TUpdates>['onSaved'];
  merge?: (previous: TUpdates, next: TUpdates) => TUpdates;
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
  private readonly mergeFn?: (previous: TUpdates, next: TUpdates) => TUpdates;
  private saveFn?: WorkoutSaveHandlers<TUpdates>['save'];
  private onError?: WorkoutSaveHandlers<TUpdates>['onError'];
  private onSaved?: WorkoutSaveHandlers<TUpdates>['onSaved'];
  private readonly entries = new Map<string, WorkoutEntry<TUpdates>>();

  constructor(options: WorkoutSaveControllerOptions<TUpdates> = {}) {
    this.delayMs = options.delayMs ?? WORKOUT_SAVE_DEBOUNCE_MS;
    this.saveFn = options.save;
    this.onError = options.onError;
    this.onSaved = options.onSaved;
    this.mergeFn = options.merge;
  }

  setHandlers(handlers: WorkoutSaveHandlers<TUpdates>): void {
    this.saveFn = handlers.save;
    this.onError = handlers.onError;
    this.onSaved = handlers.onSaved;
  }

  private combine(previous: TUpdates | null, next: TUpdates): TUpdates {
    if (previous === null || !this.mergeFn) {
      return next;
    }
    return this.mergeFn(previous, next);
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

  hasFailed(workoutId: string): boolean {
    const entry = this.entries.get(workoutId);
    return Boolean(entry && entry.failedUpdates !== null);
  }

  schedule(workoutId: string, updates: TUpdates): void {
    const entry = this.getOrCreateEntry(workoutId);
    const base = entry.pendingUpdates ?? entry.failedUpdates;
    entry.pendingUpdates = this.combine(base, updates);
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
    const base = entry.pendingUpdates ?? entry.failedUpdates;
    entry.pendingUpdates = this.combine(base, updates);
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
        if (!this.saveFn) {
          throw new Error('Save handler is not configured');
        }
        try {
          await this.saveFn(workoutId, updatesToSend, options);
          this.onSaved?.(workoutId);
        } catch (err) {
          caughtError = err;
          entry.failedUpdates =
            entry.pendingUpdates === null
              ? updatesToSend
              : this.combine(updatesToSend, entry.pendingUpdates);
          if (entry.pendingUpdates !== null) {
            entry.pendingUpdates = null;
          }
          this.onError?.(err, workoutId);
          throw err;
        }
      })();

      const tracked = run.finally(() => {
        if (entry.inFlight === tracked) {
          entry.inFlight = null;
        }
      });
      entry.inFlight = tracked;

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
