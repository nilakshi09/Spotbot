// ─────────────────────────────────────────────────────────────────────────────
// In-process scan queue
//
// Replaces BullMQ. BullMQ keeps polling Redis even when idle, which burns
// through free Redis tiers (Upstash). Scans run inside the API process, and
// every scan's state already lives in Postgres, so a plain in-memory queue is
// enough: on restart, unfinished scans are recovered from the database (see
// recoverInterruptedScans in scan.worker.ts).
//
// Assumes a single backend instance, which is what the free Render tier runs.
// ─────────────────────────────────────────────────────────────────────────────

export interface ScanJobData {
  scanId: string;
  platform: 'instagram' | 'youtube';
  handle: string;
  userId: string;
  orgId: string;
  bulkScanId?: string;
  bulkIndex?: number;
}

/** Throw this from a job to fail it immediately, without retries. */
export class UnrecoverableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnrecoverableError';
  }
}

type JobHandler = (data: ScanJobData, attempt: number) => Promise<void>;
type FailedHandler = (data: ScanJobData, error: Error, attempts: number) => Promise<void>;

interface QueuedJob {
  data: ScanJobData;
  attempt: number; // 1-based number of the attempt about to run
}

export interface ScanQueueOptions {
  concurrency: number;
  maxAttempts: number;
  backoffMs: number; // base delay, doubled on every retry
}

export class ScanQueue {
  private waiting: QueuedJob[] = [];
  private delayed = 0;
  private active = 0;
  private failed = 0;
  private completed = 0;
  private handler?: JobHandler;
  private onFailed?: FailedHandler;

  constructor(private options: ScanQueueOptions) {}

  /** Register the worker. Jobs added before this are held until it is called. */
  process(handler: JobHandler, onFailed: FailedHandler) {
    this.handler = handler;
    this.onFailed = onFailed;
    this.pump();
  }

  /** Add a scan job, optionally after a delay (used to stagger bulk scans). */
  add(data: ScanJobData, delayMs = 0) {
    this.enqueue({ data, attempt: 1 }, delayMs);
  }

  getCounts() {
    return {
      waiting: this.waiting.length + this.delayed,
      active: this.active,
      failed: this.failed,
      completed: this.completed,
    };
  }

  private enqueue(job: QueuedJob, delayMs: number) {
    if (delayMs <= 0) {
      this.waiting.push(job);
      this.pump();
      return;
    }
    this.delayed++;
    setTimeout(() => {
      this.delayed--;
      this.waiting.push(job);
      this.pump();
    }, delayMs);
  }

  private pump() {
    if (!this.handler) return;
    while (this.active < this.options.concurrency && this.waiting.length > 0) {
      const job = this.waiting.shift()!;
      void this.run(job);
    }
  }

  private async run(job: QueuedJob) {
    this.active++;
    try {
      await this.handler!(job.data, job.attempt);
      this.completed++;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      const giveUp = err instanceof UnrecoverableError || job.attempt >= this.options.maxAttempts;

      if (giveUp) {
        this.failed++;
        try {
          await this.onFailed?.(job.data, err, job.attempt);
        } catch (hookError) {
          console.error(`[ScanQueue] failure handler crashed for scan ${job.data.scanId}:`, hookError);
        }
      } else {
        const delay = this.options.backoffMs * 2 ** (job.attempt - 1);
        console.warn(
          `[ScanQueue] scan ${job.data.scanId} failed (attempt ${job.attempt}/${this.options.maxAttempts}), retrying in ${delay}ms: ${err.message}`,
        );
        this.enqueue({ data: job.data, attempt: job.attempt + 1 }, delay);
      }
    } finally {
      this.active--;
      this.pump();
    }
  }
}

export const scanQueue = new ScanQueue({
  concurrency: 3,
  maxAttempts: 3,
  backoffMs: 5000,
});
