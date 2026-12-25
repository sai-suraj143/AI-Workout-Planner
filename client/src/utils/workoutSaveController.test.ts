import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WorkoutSaveController, WORKOUT_SAVE_DEBOUNCE_MS } from './workoutSaveController.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('WorkoutSaveController', () => {
  it('uses ~800ms default debounce delay', () => {
    assert.equal(WORKOUT_SAVE_DEBOUNCE_MS, 800);
  });

  it('debounces rapid edits into a single save with the latest payload', async () => {
    const calls: Array<{ id: string; updates: { reps: number } }> = [];
    const controller = new WorkoutSaveController<{ reps: number }>({
      delayMs: 50,
      save: async (id, updates) => {
        calls.push({ id, updates });
      },
    });

    controller.schedule('w1', { reps: 1 });
    controller.schedule('w1', { reps: 2 });
    controller.schedule('w1', { reps: 3 });

    assert.equal(calls.length, 0);
    await sleep(90);

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { id: 'w1', updates: { reps: 3 } });
  });

  it('flushes immediately with keepalive when page is hidden', async () => {
    const calls: Array<{ id: string; updates: { notes: string }; keepalive?: boolean }> = [];
    const controller = new WorkoutSaveController<{ notes: string }>({
      delayMs: 800,
      save: async (id, updates, options) => {
        calls.push({ id, updates, keepalive: options?.keepalive });
      },
    });

    controller.schedule('w1', { notes: 'Halfway done' });
    assert.equal(calls.length, 0);

    await controller.flush('w1', { keepalive: true });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], {
      id: 'w1',
      updates: { notes: 'Halfway done' },
      keepalive: true,
    });
  });

  it('waits for pending and in-flight saves before resolving flush', async () => {
    let resolveInFlight: (() => void) | null = null;
    const events: string[] = [];

    const controller = new WorkoutSaveController<{ step: number }>({
      delayMs: 800,
      save: async (_id, updates) => {
        events.push(`start:${updates.step}`);
        if (updates.step === 1) {
          await new Promise<void>((resolve) => {
            resolveInFlight = resolve;
          });
        }
        events.push(`end:${updates.step}`);
      },
    });

    const firstFlush = controller.saveImmediate('w1', { step: 1 });
    controller.schedule('w1', { step: 2 });

    let flushResolved = false;
    const pendingFlush = controller.flush('w1').then(() => {
      flushResolved = true;
    });

    await sleep(15);
    assert.equal(flushResolved, false);

    resolveInFlight!();
    await Promise.all([firstFlush, pendingFlush]);

    assert.equal(flushResolved, true);
    assert.deepEqual(events, ['start:1', 'end:1', 'start:2', 'end:2']);
  });

  it('rejects flush when save fails so complete/abandon can abort and show an error', async () => {
    let errorCount = 0;
    const controller = new WorkoutSaveController<{ reps: number }>({
      delayMs: 800,
      save: async () => {
        throw new Error('Network error');
      },
      onError: () => {
        errorCount += 1;
      },
    });

    controller.schedule('w1', { reps: 10 });

    await assert.rejects(() => controller.flush('w1'), /Network error/);
    assert.equal(errorCount, 1);
    assert.equal(controller.hasPending('w1'), true);
  });
});
