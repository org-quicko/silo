import { WebhooksDefaults } from "../../../config/webhooks-defaults";
import type { Logger } from "../../../logging/logger";
import type { WebhookDeliverer } from "./webhook-deliverer";
import type { WebhookWorkIndex } from "./webhook-work-index";

interface InFlightAttempt {
  deliveryId: string;
  webhookId: string;
  controller: AbortController;
  promise: Promise<void>;
}

/**
 * Bounded concurrency pool and lifecycle manager for in-flight outbound
 * webhook deliveries (D116).
 */
export class WebhookDispatcher {
  private readonly index: WebhookWorkIndex;
  private readonly deliverer: WebhookDeliverer;
  private readonly logger: Logger;
  private readonly getMaxConcurrency: () => number;

  private readonly inFlight = new Map<string, InFlightAttempt>();
  private readonly perWebhookCount = new Map<string, number>();
  private stopping = false;
  private onWakeRequest?: () => void;

  constructor(options: {
    index: WebhookWorkIndex;
    deliverer: WebhookDeliverer;
    logger: Logger;
    getMaxConcurrency: () => number;
  }) {
    this.index = options.index;
    this.deliverer = options.deliverer;
    this.logger = options.logger;
    this.getMaxConcurrency = options.getMaxConcurrency;
  }

  onWake(handler: () => void): void {
    this.onWakeRequest = handler;
  }

  wake(): void {
    if (!this.stopping) this.onWakeRequest?.();
  }

  get activeCount(): number {
    return this.inFlight.size;
  }

  dispatchDue(now: Date = new Date()): number {
    if (this.stopping) return 0;

    const maxTotal = this.getMaxConcurrency();
    if (this.inFlight.size >= maxTotal) return 0;

    const candidates = this.index.dueDeliveryIds(now.getTime());
    let started = 0;

    for (const candidate of candidates) {
      if (this.inFlight.size >= maxTotal) break;
      if (this.inFlight.has(candidate.id)) continue;

      const activeForWebhook = this.perWebhookCount.get(candidate.webhookId) ?? 0;
      if (activeForWebhook >= WebhooksDefaults.MaxPerWebhookConcurrency) continue;

      this.launch(candidate.id, candidate.webhookId, now);
      started++;
    }
    return started;
  }

  abortDelivery(deliveryId: string): void {
    this.inFlight.get(deliveryId)?.controller.abort();
  }

  abortWebhook(webhookId: string): void {
    for (const item of this.inFlight.values()) {
      if (item.webhookId === webhookId) item.controller.abort();
    }
  }

  /**
   * Stops claiming new deliveries, waits up to `budgetMs` for active attempts
   * to finish cleanly, and aborts any stragglers before storage closes.
   */
  async drain(budgetMs: number = WebhooksDefaults.ShutdownDrainMs): Promise<void> {
    this.stopping = true;
    if (this.inFlight.size === 0) return;

    const all = [...this.inFlight.values()].map((item) => item.promise);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.allSettled(all),
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          for (const item of this.inFlight.values()) item.controller.abort();
          resolve();
        }, budgetMs);
      }),
    ]);
    if (timer) clearTimeout(timer);

    // Give aborted finalizations a brief moment to settle in storage.
    if (this.inFlight.size > 0) {
      let settleTimer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.allSettled([...this.inFlight.values()].map((item) => item.promise)),
        new Promise<void>((resolve) => {
          settleTimer = setTimeout(resolve, 250);
        }),
      ]);
      if (settleTimer) clearTimeout(settleTimer);
    }
  }

  private launch(deliveryId: string, webhookId: string, now: Date): void {
    const controller = new AbortController();
    this.perWebhookCount.set(webhookId, (this.perWebhookCount.get(webhookId) ?? 0) + 1);

    const promise = this.deliverer
      .executeOne(deliveryId, controller.signal, now)
      .catch((caught) => {
        this.logger.warn("webhook delivery attempt failed unexpectedly", {
          delivery_id: deliveryId,
          webhook_id: webhookId,
          message: caught instanceof Error ? caught.message : String(caught),
        });
      })
      .finally(() => {
        this.inFlight.delete(deliveryId);
        const remaining = (this.perWebhookCount.get(webhookId) ?? 1) - 1;
        if (remaining <= 0) this.perWebhookCount.delete(webhookId);
        else this.perWebhookCount.set(webhookId, remaining);
      })
      .then(() => undefined);

    this.inFlight.set(deliveryId, { deliveryId, webhookId, controller, promise });
  }
}
