import { randomBytes } from "node:crypto";
import { ValidationError } from "@silo/shared/validation-error";

/** Generation, prefix formatting, and validation for webhook HMAC secrets (D116). */
export class WebhookSecret {
  static readonly Prefix = "whsec_";
  static readonly MinLength = 16;
  static readonly MaxLength = 256;

  static generate(): string {
    return `${WebhookSecret.Prefix}${randomBytes(32).toString("base64url")}`;
  }

  static displayPrefix(secret: string): string {
    return `${secret.slice(0, 12)}…`;
  }

  static validate(secret: unknown): string {
    if (typeof secret !== "string") {
      throw new ValidationError("secret must be a string");
    }
    if (secret.length < WebhookSecret.MinLength || secret.length > WebhookSecret.MaxLength) {
      throw new ValidationError(
        `secret must be between ${WebhookSecret.MinLength} and ${WebhookSecret.MaxLength} characters`,
      );
    }
    if (/[\r\n\0]/.test(secret)) {
      throw new ValidationError("secret must not contain control characters");
    }
    return secret;
  }

  static maskHeaderValue(value: string): string {
    if (value.length <= 4) return "••••";
    return `${value.slice(0, 4)}••••`;
  }
}
