import { APP_CONFIG } from '../config';

interface PendingRequest<TResponse> {
  resolve: (value: TResponse) => void;
  reject: (reason: Error) => void;
  timerId: ReturnType<typeof setTimeout>;
}

/**
 * Reusable typed Web Worker RPC wrapper with automatic timeout enforcement
 * and clean error handling.
 */
export class TypedWorkerClient<
  TRequest extends { id: string },
  TResponse extends { id: string },
> {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingRequest<TResponse>>();
  private sequence = 0;

  constructor(
    private readonly createWorker: () => Worker,
    private readonly timeoutMs: number = APP_CONFIG.workerTimeoutMs,
  ) {}

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const worker = this.createWorker();
    worker.onmessage = (event: MessageEvent<TResponse>) => {
      const payload = event.data;
      if (!payload || !payload.id) return;
      const entry = this.pending.get(payload.id);
      if (!entry) return;
      clearTimeout(entry.timerId);
      this.pending.delete(payload.id);
      entry.resolve(payload);
    };

    worker.onerror = (event: ErrorEvent) => {
      const error = new Error(event.message || 'Web Worker execution failed');
      this.rejectAll(error);
      this.dispose();
    };

    this.worker = worker;
    return worker;
  }

  private rejectAll(error: Error): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timerId);
      entry.reject(error);
      this.pending.delete(id);
    }
  }

  public request(
    buildPayload: (id: string) => TRequest,
    timeoutOverrideMs?: number,
  ): Promise<TResponse> {
    const worker = this.ensureWorker();
    const id = `req_${++this.sequence}_${Date.now()}`;
    const timeout = timeoutOverrideMs ?? this.timeoutMs;

    return new Promise<TResponse>((resolve, reject) => {
      const timerId = setTimeout(() => {
        this.pending.delete(id);
        this.dispose();
        reject(new Error(`Worker request timed out after ${timeout}ms`));
      }, timeout);

      this.pending.set(id, { resolve, reject, timerId });
      worker.postMessage(buildPayload(id));
    });
  }

  public dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.rejectAll(new Error('Worker terminated'));
  }
}
