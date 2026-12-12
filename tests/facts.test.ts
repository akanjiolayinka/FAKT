import { test, expect } from "bun:test";
import { matchReferences, REFERENCE_FACTS } from "../lib/facts/registry.ts";

const live = (claim: string) => matchReferences(claim, false).map((f) => f.id);

test("each real fact is matched by the rumour it answers", () => {
  expect(live("INEC has fixed the 2027 presidential election for February 2027")).toEqual(["inec-2027-presidential-date"]);
  expect(live("The presidential election has been postponed to March 2027")).toEqual(["inec-2027-presidential-date"]);
  expect(live("Governorship elections will hold on 6 February 2027")).toEqual(["inec-2027-governorship-date"]);
  expect(live("Polls close at 6pm on election day")).toEqual(["inec-voting-hours"]);
  expect(live("You can vote without your PVC using your NIN")).toEqual(["inec-pvc-bvas"]);
  expect(live("Voter registration is still open until January")).toEqual(["inec-cvr-ended"]);
});

test("unrelated claims match no real fact", () => {
  expect(live("A candidate secretly owns twelve printing companies")).toEqual([]);
  expect(live("The football final was moved to Friday")).toEqual([]);
});

test("real facts stay out of demo mode and demo facts out of live mode", () => {
  expect(matchReferences("presidential election January 2027", true).every((f) => f.demo)).toBe(true);
  expect(matchReferences("voter registration closes deadline june", false).every((f) => !f.demo)).toBe(true);
});

test("real facts point at INEC pages over https and carry a review date", () => {
  for (const f of REFERENCE_FACTS.filter((x) => !x.demo)) {
    const u = new URL(f.url);
    expect(u.protocol).toBe("https:");
    expect(u.hostname === "inecnigeria.org" || u.hostname.endsWith(".inecnigeria.org")).toBe(true);
    expect(f.reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(f.statement.length).toBeGreaterThan(20);
  }
});
