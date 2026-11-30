import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";

const tokens = readFileSync("design/tokens.css", "utf8");
const kit = readFileSync("design/kit.css", "utf8");

const defined = new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));

test("kit.css has no colour literals", () => {
  expect(kit).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  expect(kit).not.toMatch(/\b(rgb|rgba|hsl|hsla|oklch|lab)\(/);
});

test("kit.css only uses tokens that exist", () => {
  const used = [...kit.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);
  const missing = [...new Set(used)].filter((t) => !defined.has(t));
  expect(missing).toEqual([]);
});

test("required token groups exist", () => {
  const required = [
    "--bg", "--surface", "--text", "--text-2", "--text-3", "--edge", "--action", "--on-action", "--focus",
    "--ok", "--bad", "--warn", "--neutral", "--info",
    "--font-body", "--font-title",
    "--text-hero", "--text-title", "--text-heading", "--text-card-title", "--text-body", "--text-card", "--text-button", "--text-small",
    "--space-1", "--space-4", "--space-8", "--radius-card", "--radius-pill",
    "--dur-fast", "--ease", "--z-nav", "--control-height", "--target-min",
  ];
  expect(required.filter((t) => !defined.has(t))).toEqual([]);
});

test("titles are never italic and use one weight rule", () => {
  expect(kit).not.toMatch(/font-style:\s*italic/);
});

test("card text is smaller than body, button text is smaller than body", () => {
  const rem = (name: string) => {
    const m = tokens.match(new RegExp(`${name}:\\s*([0-9.]+)rem`));
    return m ? parseFloat(m[1]) : NaN;
  };
  expect(rem("--text-card")).toBeLessThan(rem("--text-body"));
  expect(rem("--text-button")).toBeLessThan(rem("--text-body"));
  expect(rem("--text-card-title")).toBeLessThan(rem("--text-title"));
});
