import type { Signal } from "../types.ts";

/**
 * Warning signs common in false election messages, found with plain pattern checks (no AI).
 * They are shown next to the result as context. They never change the label: a true message
 * can be written in capitals, and a false one can be calm.
 */
const CHECKS: { id: string; text: string; test: (s: string) => boolean }[] = [
  {
    id: "urgency",
    text: "Uses urgent language, such as \u201curgent\u201d or \u201cbreaking\u201d.",
    test: (s) => /\b(urgent|breaking|alert|immediately|act now|last chance)\b/i.test(s),
  },
  {
    id: "share",
    text: "Pushes you to share or forward it.",
    test: (s) => /\b(share|forward|send|broadcast)\b[^.!?]{0,30}\b(everyone|all|family|friends|groups?|contacts)\b|forwarded as received|before (it'?s|they) (deleted|removed)/i.test(s),
  },
  {
    id: "shouting",
    text: "Large parts are written in capital letters.",
    test: (s) => {
      const letters = s.replace(/[^A-Za-z]/g, "");
      const caps = s.replace(/[^A-Z]/g, "");
      return letters.length >= 20 && caps.length / letters.length > 0.35;
    },
  },
  {
    id: "exclaim",
    text: "Uses several exclamation marks.",
    test: (s) => /!{2,}/.test(s) || (s.match(/!/g) ?? []).length >= 3,
  },
  {
    id: "vague",
    text: "Relies on unnamed sources, such as \u201csources say\u201d or \u201cinsiders\u201d.",
    test: (s) => /\b(sources (say|said|confirm)|insiders?|reliable sources|they don'?t want you to know|confirmed by many|an insider)\b/i.test(s),
  },
  {
    id: "nosource",
    text: "Does not name or link to an official source.",
    test: (s) => !/(https?:\/\/|www\.|\b(according to|announced|said|stated|press release|official (website|statement|notice))\b)/i.test(s),
  },
];

export function findSignals(text: string): Signal[] {
  const s = text.slice(0, 8000);
  return CHECKS.filter((c) => c.test(s)).map(({ id, text: t }) => ({ id, text: t }));
}
