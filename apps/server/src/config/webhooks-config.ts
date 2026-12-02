/** Runtime and security configuration for the `[webhooks]` table (D116). */
export interface WebhooksConfig {
  /** Master switch; false disables matching, scheduling, and delivery. */
  enabled: boolean;
  /** Allow outbound deliveries to loopback/private/link-local addresses. */
  allow_private_urls: boolean;
  /** Per-attempt HTTP request deadline in milliseconds. */
  timeout_ms: number;
  /** Default max delivery attempts per event before marking `failed`. */
  max_attempts: number;
  /** Base exponential backoff delay in seconds (`base * 2^(attempt-1)`). */
  retry_base_seconds: number;
  /** Maximum concurrent outbound webhook deliveries server-wide. */
  max_concurrency: number;
  /** Days before terminal delivery records expire (0 = keep up to per-webhook cap). */
  delivery_retention_days: number;
}
