// Stand-ins for the two models that need a network: one that turns text into numbers, and one that finds names.
// They are simple on purpose. Tests that use them prove our code, not how good the real models are.
import { both, detectFormats, type Detect } from "../../src/privacy/detect.ts";
import type { Embed } from "../../src/search/search.ts";

const SMALL = new Set("a an and are as at be by can do does for from has have how i if in is it its may me my not of on or our should that the their they this to was we what when where which who will with you your".split(" "));
const stem = (w: string) => w.replace(/(ing|ies|es|ed|s)$/, "");
const place = (w: string) => { let h = 2166136261; for (const c of w) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h % 1024; };
/** Texts that share more words are closer. No meaning, only words, and always the same numbers. */
export const wordEmbed: Embed = async (texts) => texts.map((t) => {
  const v = new Array<number>(1024).fill(0);
  for (const w of t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) if (!SMALL.has(w)) v[place(stem(w))]! += 1;
  const size = Math.hypot(...v) || 1;
  return size === 1 && !v.some(Boolean) ? v.map((_x, i) => (i ? 0 : 1)) : v.map((x) => x / size);
});
/** The made-up people in our tests. The real filter finds names it has never seen. */
export const PEOPLE = ["Amina Example", "Bo Sample", "Chidi Placeholder", "Dana Testperson"];
const findNames: Detect = async (text) => PEOPLE.flatMap((name) => [...text.matchAll(new RegExp(name, "gi"))].map((m) => ({ start: m.index, end: m.index + name.length, label: "PRIVATE_PERSON" as const, score: 0.99 })));
export const namesAndFormats: Detect = both(detectFormats, findNames);
