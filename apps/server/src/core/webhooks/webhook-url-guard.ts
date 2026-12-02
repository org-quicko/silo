import { isIP } from "node:net";
import { ValidationError } from "@silo/shared/validation-error";

/**
 * URL syntax and SSRF IP/hostname guard for outbound webhooks (D116).
 *
 * Used both at configuration save time (host & literal IP check) and inside the
 * transport's socket lookup callback right before TCP connection (preventing
 * DNS-rebinding TOCTOU).
 */
export class WebhookUrlGuard {
  static readonly MaxUrlLength = 2048;

  private static readonly BlockedHostSuffixes = [
    ".localhost",
    ".local",
    ".internal",
    ".arpa",
  ];

  static validateSyntax(rawUrl: unknown): URL {
    if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
      throw new ValidationError("url is required");
    }
    if (/[\r\n\0\t]/.test(rawUrl)) {
      throw new ValidationError("url must not contain control characters");
    }
    const trimmed = rawUrl.trim();
    if (trimmed.length > WebhookUrlGuard.MaxUrlLength) {
      throw new ValidationError(`url exceeds max length of ${WebhookUrlGuard.MaxUrlLength} characters`);
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new ValidationError("url must be a valid http or https URL");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new ValidationError("url must use http or https");
    }
    if (parsed.username || parsed.password) {
      throw new ValidationError("url must not embed credentials");
    }
    if (!parsed.hostname) {
      throw new ValidationError("url must include a hostname");
    }
    return parsed;
  }

  static assertAllowedHost(url: URL, allowPrivateUrls: boolean): void {
    if (allowPrivateUrls) return;

    const host = WebhookUrlGuard.normalizeHostname(url.hostname);
    if (
      host === "localhost" ||
      WebhookUrlGuard.BlockedHostSuffixes.some((suffix) => host.endsWith(suffix))
    ) {
      throw new ValidationError(
        `webhook target host "${url.hostname}" is blocked by private-network SSRF policy`,
      );
    }

    // Check literal IP hosts (including IPv6 in brackets and non-canonical IPv4).
    const parsedIpv4 = WebhookUrlGuard.parseIpv4Literal(host);
    if (parsedIpv4 !== null) {
      if (WebhookUrlGuard.isDisallowedIpv4Int(parsedIpv4)) {
        throw new ValidationError(
          `webhook target address "${url.hostname}" is blocked by private-network SSRF policy`,
        );
      }
      return;
    }

    if (isIP(host) !== 0) {
      WebhookUrlGuard.assertAllowedAddress(host, false);
    }
  }

  static assertAllowedAddress(address: string, allowPrivateUrls: boolean): void {
    if (allowPrivateUrls) return;

    const bare = address.split("%")[0];
    const kind = isIP(bare);
    if (kind === 4) {
      const parsed = WebhookUrlGuard.parseIpv4Dotted(bare);
      if (parsed === null || WebhookUrlGuard.isDisallowedIpv4Int(parsed)) {
        throw new ValidationError(
          `webhook target resolved to disallowed address "${address}" (SSRF policy)`,
        );
      }
      return;
    }
    if (kind === 6) {
      if (WebhookUrlGuard.isDisallowedIpv6(bare)) {
        throw new ValidationError(
          `webhook target resolved to disallowed address "${address}" (SSRF policy)`,
        );
      }
      return;
    }
    throw new ValidationError(`webhook target resolved to invalid address "${address}"`);
  }

  private static normalizeHostname(hostname: string): string {
    const bare = hostname.startsWith("[") && hostname.endsWith("]")
      ? hostname.slice(1, -1)
      : hostname;
    return bare.replace(/\.+$/, "").toLowerCase();
  }

  private static parseIpv4Dotted(ip: string): number | null {
    const parts = ip.split(".");
    if (parts.length !== 4) return null;
    let acc = 0;
    for (const part of parts) {
      if (!/^\d+$/.test(part)) return null;
      const num = Number(part);
      if (num < 0 || num > 255) return null;
      acc = (acc * 256 + num) >>> 0;
    }
    return acc;
  }

  /** Recognizes decimal, hex, octal, or shorthand IPv4 literals (`127.1`, `0x7f000001`). */
  private static parseIpv4Literal(host: string): number | null {
    if (isIP(host) === 4) return WebhookUrlGuard.parseIpv4Dotted(host);
    const parts = host.split(".");
    if (parts.length < 1 || parts.length > 4) return null;
    const nums: number[] = [];
    for (const part of parts) {
      if (!part) return null;
      let val: number;
      if (/^0x[0-9a-f]+$/i.test(part)) val = Number.parseInt(part, 16);
      else if (/^0[0-7]+$/.test(part)) val = Number.parseInt(part, 8);
      else if (/^\d+$/.test(part)) val = Number.parseInt(part, 10);
      else return null;
      if (!Number.isFinite(val) || val < 0) return null;
      nums.push(val);
    }
    if (nums.length === 1) {
      return nums[0] <= 0xffffffff ? nums[0] >>> 0 : null;
    }
    for (let index = 0; index < nums.length - 1; index++) {
      if (nums[index] > 255) return null;
    }
    const maxTail = 256 ** (5 - nums.length) - 1;
    const tail = nums[nums.length - 1];
    if (tail > maxTail) return null;

    let acc = 0;
    for (let index = 0; index < nums.length - 1; index++) {
      acc += nums[index] * 256 ** (3 - index);
    }
    return (acc + tail) >>> 0;
  }

  private static isDisallowedIpv4Int(ip: number): boolean {
    const b0 = (ip >>> 24) & 0xff;
    const b1 = (ip >>> 16) & 0xff;
    const b2 = (ip >>> 8) & 0xff;

    // 0.0.0.0/8 (this network / unspecified)
    if (b0 === 0) return true;
    // 10.0.0.0/8 (RFC 1918)
    if (b0 === 10) return true;
    // 100.64.0.0/10 (CGNAT)
    if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;
    // 127.0.0.0/8 (loopback)
    if (b0 === 127) return true;
    // 169.254.0.0/16 (link-local & cloud metadata)
    if (b0 === 169 && b1 === 254) return true;
    // 172.16.0.0/12 (RFC 1918)
    if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;
    // 192.0.0.0/24 (IETF protocol assignments)
    if (b0 === 192 && b1 === 0 && b2 === 0) return true;
    // 192.0.2.0/24 (TEST-NET-1)
    if (b0 === 192 && b1 === 0 && b2 === 2) return true;
    // 192.168.0.0/16 (RFC 1918)
    if (b0 === 192 && b1 === 168) return true;
    // 198.18.0.0/15 (benchmarking)
    if (b0 === 198 && (b1 === 18 || b1 === 19)) return true;
    // 198.51.100.0/24 (TEST-NET-2)
    if (b0 === 198 && b1 === 51 && b2 === 100) return true;
    // 203.0.113.0/24 (TEST-NET-3)
    if (b0 === 203 && b1 === 0 && b2 === 113) return true;
    // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/broadcast)
    if (b0 >= 224) return true;

    return false;
  }

  private static isDisallowedIpv6(ip: string): boolean {
    const groups = WebhookUrlGuard.expandIpv6(ip);
    if (!groups) return true;

    const isAllZero = groups.slice(0, 7).every((group) => group === 0);
    // ::/128 unspecified or ::1/128 loopback
    if (isAllZero && (groups[7] === 0 || groups[7] === 1)) return true;

    // ::ffff:0:0/96 IPv4-mapped or ::/96 IPv4-compatible
    if (
      groups.slice(0, 5).every((group) => group === 0) &&
      (groups[5] === 0xffff || groups[5] === 0)
    ) {
      const mapped = ((groups[6] << 16) | groups[7]) >>> 0;
      return WebhookUrlGuard.isDisallowedIpv4Int(mapped);
    }

    // 64:ff9b::/96 & 64:ff9b:1::/48 (NAT64)
    if (groups[0] === 0x0064 && groups[1] === 0xff9b) {
      if (groups[2] === 1) return true;
      if (groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0) {
        const embedded = ((groups[6] << 16) | groups[7]) >>> 0;
        return WebhookUrlGuard.isDisallowedIpv4Int(embedded);
      }
    }

    // 2002::/16 (6to4)
    if (groups[0] === 0x2002) {
      const embedded = ((groups[1] << 16) | groups[2]) >>> 0;
      return WebhookUrlGuard.isDisallowedIpv4Int(embedded);
    }

    // 2001::/32 (Teredo) & 2001:db8::/32 (documentation)
    if (groups[0] === 0x2001 && (groups[1] === 0x0000 || groups[1] === 0x0db8)) return true;

    // fc00::/7 (unique local)
    if ((groups[0] & 0xfe00) === 0xfc00) return true;

    // fe80::/10 (link-local)
    if ((groups[0] & 0xffc0) === 0xfe80) return true;

    // ff00::/8 (multicast)
    if ((groups[0] & 0xff00) === 0xff00) return true;

    return false;
  }

  private static expandIpv6(raw: string): number[] | null {
    let ip = raw.toLowerCase();
    // Convert trailing embedded IPv4 dotted quad if present.
    const lastColon = ip.lastIndexOf(":");
    if (lastColon >= 0 && ip.slice(lastColon + 1).includes(".")) {
      const ipv4 = WebhookUrlGuard.parseIpv4Dotted(ip.slice(lastColon + 1));
      if (ipv4 === null) return null;
      const hi = ((ipv4 >>> 16) & 0xffff).toString(16);
      const lo = (ipv4 & 0xffff).toString(16);
      ip = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
    }

    const halves = ip.split("::");
    if (halves.length > 2) return null;

    const parseSide = (side: string) =>
      side === "" ? [] : side.split(":").map((hex) => Number.parseInt(hex, 16));

    const left = parseSide(halves[0]);
    const right = halves.length === 2 ? parseSide(halves[1]) : [];
    if (halves.length === 1 && left.length !== 8) return null;

    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;

    const groups = [...left, ...Array<number>(missing).fill(0), ...right];
    if (groups.length !== 8 || groups.some((group) => !Number.isFinite(group))) return null;
    return groups;
  }
}
