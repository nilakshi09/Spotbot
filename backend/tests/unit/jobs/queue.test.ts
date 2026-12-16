import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ScanQueue, UnrecoverableError, type ScanJobData } from '../../../src/jobs/queue';

const job = (scanId: string): ScanJobData => ({
  scanId,
  platform: 'youtube',
  handle: 'somechannel',
  userId: 'user_1',
  orgId: 'org_1',
});

describe('ScanQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs a job once when it succeeds', async () => {
    const queue = new ScanQueue({ concurrency: 2, maxAttempts: 3, backoffMs: 100 });
    const handler = vi.fn().mockResolvedValue(undefined);
    const onFailed = vi.fn();
    queue.process(handler, onFailed);

    queue.add(job('a'));
    await vi.runAllTimersAsync();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(onFailed).not.toHaveBeenCalled();
    expect(queue.getCounts()).toMatchObject({ waiting: 0, active: 0, completed: 1, failed: 0 });
  });

  it('retries with backoff, then reports failure after maxAttempts', async () => {
    const queue = new ScanQueue({ concurrency: 1, maxAttempts: 3, backoffMs: 100 });
    const handler = vi.fn().mockRejectedValue(new Error('network down'));
    const onFailed = vi.fn().mockResolvedValue(undefined);
    queue.process(handler, onFailed);

    queue.add(job('a'));
    await vi.runAllTimersAsync();

    expect(handler).toHaveBeenCalledTimes(3);
    expect(handler.mock.calls.map((c) => c[1])).toEqual([1, 2, 3]);
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onFailed.mock.calls[0][2]).toBe(3);
    expect(queue.getCounts().failed).toBe(1);
  });

  it('succeeds on a retry without calling the failure handler', async () => {
    const queue = new ScanQueue({ concurrency: 1, maxAttempts: 3, backoffMs: 100 });
    const handler = vi.fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(undefined);
    const onFailed = vi.fn();
    queue.process(handler, onFailed);

    queue.add(job('a'));
    await vi.runAllTimersAsync();

    expect(handler).toHaveBeenCalledTimes(2);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('does not retry an UnrecoverableError', async () => {
    const queue = new ScanQueue({ concurrency: 1, maxAttempts: 3, backoffMs: 100 });
    const handler = vi.fn().mockRejectedValue(new UnrecoverableError('channel not found'));
    const onFailed = vi.fn().mockResolvedValue(undefined);
    queue.process(handler, onFailed);

    queue.add(job('a'));
    await vi.runAllTimersAsync();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it('never runs more jobs at once than the concurrency limit', async () => {
    const queue = new ScanQueue({ concurrency: 2, maxAttempts: 1, backoffMs: 100 });
    let running = 0;
    let maxRunning = 0;
    const handler = vi.fn(async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 50));
      running--;
    });
    queue.process(handler, vi.fn());

    for (const id of ['a', 'b', 'c', 'd', 'e']) queue.add(job(id));
    await vi.runAllTimersAsync();

    expect(handler).toHaveBeenCalledTimes(5);
    expect(maxRunning).toBe(2);
  });

  it('holds jobs added before a worker is registered', async () => {
    const queue = new ScanQueue({ concurrency: 1, maxAttempts: 1, backoffMs: 100 });
    queue.add(job('early'));

    const handler = vi.fn().mockResolvedValue(undefined);
    queue.process(handler, vi.fn());
    await vi.runAllTimersAsync();

    expect(handler).toHaveBeenCalledTimes(1);
  });
});
