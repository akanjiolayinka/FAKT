import { test, expect } from "bun:test";
import { isBlockedIp, parsePublicUrl, UnsafeUrlError } from "../lib/security/ssrf.ts";

test("blocks private and special IPv4 ranges", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1"]) {
    expect(isBlockedIp(ip)).toBe(true);
  }
});

test("allows public IPv4", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "93.184.216.34"]) expect(isBlockedIp(ip)).toBe(false);
});

test("blocks private IPv6 and mapped IPv4", () => {
  for (const ip of ["::1", "::", "fe80::1", "fd00::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "ff02::1"]) {
    expect(isBlockedIp(ip)).toBe(true);
  }
  expect(isBlockedIp("2606:4700:4700::1111")).toBe(false);
});

test("rejects unsafe URLs before any network call", () => {
  const bad = [
    "ftp://example.com/x",
    "file:///etc/passwd",
    "http://localhost/",
    "http://foo.localhost/",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://user:pass@example.com/",
    "http://metadata.internal/",
    "not a url",
  ];
  for (const u of bad) expect(() => parsePublicUrl(u)).toThrow(UnsafeUrlError);
});

test("accepts ordinary public URLs", () => {
  expect(parsePublicUrl("https://example.com/news?id=1").hostname).toBe("example.com");
});
