/**
 * Re-checks every real reference fact against its official page, word for word.
 * Run: bun run facts:verify   (before a demo, and whenever INEC may have changed a page)
 * Table facts ("cell — cell — …") must appear as one row with the cells in order; sentences must appear exactly.
 * Exits 1 on any mismatch. Fetches only the fixed official URLs in lib/facts/registry.ts.
 */
import { REFERENCE_FACTS } from "../lib/facts/registry.ts";
import { safeFetchText } from "../lib/security/ssrf.ts";

async function pageText(url: string): Promise<string> {
  // Same guard as submitted links: public address only, redirects re-checked, size and time capped.
  const res = await safeFetchText(url, { timeoutMs: 20_000, maxBytes: 3_000_000 });
  return res.body
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
const pages = new Map<string, string | Error>();
let failed = 0;

for (const f of REFERENCE_FACTS.filter((x) => !x.demo)) {
  if (!pages.has(f.url)) pages.set(f.url, await pageText(f.url).catch((e: Error) => e));
  const page = pages.get(f.url)!;
  if (page instanceof Error) {
    console.log(`UNREACHABLE ${f.id} (${page.message})`);
    failed++;
    continue;
  }
  const cells = f.statement.split(" — ");
  const ok = cells.length > 1 ? new RegExp(cells.map(esc).join("[\\s\\S]{0,40}?")).test(page) : page.includes(f.statement);
  console.log(`${ok ? "MATCH      " : "MISMATCH   "} ${f.id} (reviewed ${f.reviewed})`);
  if (!ok) failed++;
}

if (failed) {
  console.error(`facts:verify: ${failed} fact(s) no longer match. Re-copy them from the page or remove them before the demo.`);
  process.exit(1);
}
console.log("facts:verify: all facts match their official pages.");
