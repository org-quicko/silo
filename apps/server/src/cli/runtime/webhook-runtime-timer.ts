import { WebhooksDefaults } from "../../config/webhooks-defaults";
import type { WebhookService } from "../../core/services/webhooks/webhook-service";
import type { Logger } from "../../logging/logger";

export interface WebhookRuntimeHandle {
  stopAndDrain(budgetMs?: number): Promise<void>;
}

/**
 * Runtime scheduler, dispatcher tick, index reconciliation, and retention
 * sweep started exclusively by `silo serve` (D116).
 */
export class WebhookRuntimeTimer {
  static start(
    webhooks: Pick<WebhookService, "tick" | "reconcile" | "sweep" | "drain" | "onWake">,
    logger: Pick<Logger, "info" | "warn">,
  ): WebhookRuntimeHandle {
    let stopped = false;
    let ticking = false;
    let wakeQueued = false;
    let wakeScheduled = false;

    const runTick = async () => {
      if (stopped || ticking) {
        if (ticking && !stopped) wakeQueued = true;
        return;
      }
      ticking = true;
      try {
        do {
          wakeQueued = false;
          await webhooks.tick();
        } while (wakeQueued && !stopped);
      } catch (caught) {
        logger.warn("webhook runtime tick failed", {
          message: caught instanceof Error ? caught.message : String(caught),
        });
      } finally {
        ticking = false;
      }
    };

    webhooks.onWake(() => {
      if (stopped || wakeScheduled) return;
      wakeScheduled = true;
      queueMicrotask(() => {
        wakeScheduled = false;
        void runTick();
      });
    });

    const tickTimer = setInterval(() => void runTick(), WebhooksDefaults.TickIntervalMs);
    tickTimer.unref?.();

    const reconcileTimer = setInterval(() => {
      if (stopped) return;
      void webhooks.reconcile().catch((caught) => {
        logger.warn("webhook index reconciliation failed", {
          message: caught instanceof Error ? caught.message : String(caught),
        });
      });
    }, WebhooksDefaults.ReconcileIntervalMs);
    reconcileTimer.unref?.();

    const sweepTimer = setInterval(() => {
      if (stopped) return;
      void webhooks
        .sweep()
        .then((result) => {
          if (result.purged > 0) {
            logger.info("purged expired webhook deliveries", { count: result.purged });
          }
        })
        .catch((caught) => {
          logger.warn("webhook retention sweep failed", {
            message: caught instanceof Error ? caught.message : String(caught),
          });
        });
    }, WebhooksDefaults.SweepIntervalMs);
    sweepTimer.unref?.();

    // Kick once immediately on start so any startup-settled/resumed work runs right away.
    void runTick();

    return {
      async stopAndDrain(budgetMs: number = WebhooksDefaults.ShutdownDrainMs): Promise<void> {
        stopped = true;
        webhooks.onWake(() => {});
        clearInterval(tickTimer);
        clearInterval(reconcileTimer);
        clearInterval(sweepTimer);
        await webhooks.drain(budgetMs);
      },
    };
  }
}
