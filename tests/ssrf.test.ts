import http from "node:http";
import { test, expect } from "bun:test";
import { isBlockedIp, parsePublicUrl, requestPinned, UnsafeUrlError } from "../lib/security/ssrf.ts";

test("blocks private and special IPv4 ranges", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1"]) {
    expect(isBlockedIp(ip)).toBe(true);
  }
});

test("allows public IPv4", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "93.184.216.34"]) expect(isBlockedIp(ip)).toBe(false);
});

test("blocks private IPv6, mapped IPv4, tunnels and uncompressed loopback", () => {
  for (const ip of [
    "::1",
    "::",
    "0:0:0:0:0:0:0:1",
    "fe80::1",
    "fd00::1",
    "fc00::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "::ffff:0:127.0.0.1",
    "::127.0.0.1",
    "2002:7f00:0001::1",
    "2001:0000::1",
    "2001:db8::1",
    "64:ff9b::127.0.0.1",
    "100::1",
    "ff02::1",
  ]) {
    expect(isBlockedIp(ip)).toBe(true);
  }
  expect(isBlockedIp("2606:4700:4700::1111")).toBe(false);
  expect(isBlockedIp("2001:db80::1")).toBe(false);
  expect(isBlockedIp("::ffff:8.8.8.8")).toBe(false);
});

test("rejects unsafe URLs before any network call", () => {
  const bad = [
    "ftp://example.com/x",
    "file:///etc/passwd",
    "http://localhost/",
    "http://localhost./",
    "http://foo.localhost/",
    "http://metadata.internal./",
    "http://home.arpa/",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://[::1]/",
    "http://[2002:7f00:1::]/",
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

function withServer(handler: http.RequestListener) {
  const server = http.createServer(handler);
  return new Promise<{ port: number; close: () => Promise<void> }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      resolve({
        port: addr.port,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

test("requestPinned works with Node autoSelectFamily (lookup all:true), enforces content-type, size cap and wall-clock timeout", async () => {
  const srv = await withServer((req, res) => {
    if (req.url === "/ok") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<p>Hello election</p>");
    } else if (req.url === "/bin") {
      res.writeHead(200, { "content-type": "application/octet-stream" });
      res.end("binary");
    } else if (req.url === "/big") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("a".repeat(500));
    } else if (req.url === "/slow") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.write("chunk");
      const iv = setInterval(() => {
        if (!res.destroyed) res.write(".");
      }, 30);
      res.on("close", () => clearInterval(iv));
    }
  });
  try {
    const ok = await requestPinned(new URL(`http://public.example:${srv.port}/ok`), { address: "127.0.0.1", family: 4 }, { maxBytes: 1024, remainingMs: 2000 });
    expect(ok.status).toBe(200);
    expect(ok.body).toContain("Hello election");

    await expect(
      requestPinned(new URL(`http://public.example:${srv.port}/bin`), { address: "127.0.0.1", family: 4 }, { maxBytes: 1024, remainingMs: 2000 }),
    ).rejects.toThrow(UnsafeUrlError);

    await expect(
      requestPinned(new URL(`http://public.example:${srv.port}/big`), { address: "127.0.0.1", family: 4 }, { maxBytes: 100, remainingMs: 2000 }),
    ).rejects.toThrow(UnsafeUrlError);

    await expect(
      requestPinned(new URL(`http://public.example:${srv.port}/slow`), { address: "127.0.0.1", family: 4 }, { maxBytes: 1024, remainingMs: 120 }),
    ).rejects.toThrow(UnsafeUrlError);
  } finally {
    await srv.close();
  }
});
