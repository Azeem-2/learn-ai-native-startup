// When a person reads messages, and by when an answer is due. Only staffed hours count for the urgent ones.
// The founder's hours, decided 2026-12-14, and their promise of four staffed hours for a normal message. The two urgent
// levels are shorter, because four hours is most of a week here. Hours are Lahore's, and it has no summer time.
export const STAFFED = { days: { 1: [19, 20], 2: [19, 20], 3: [19, 20], 4: [19, 20], 5: [19, 20], 6: [10, 13] } as Record<number, readonly [number, number]>, utcOffsetMinutes: 300, place: "Lahore", languages: "English and Urdu", confirmedByFounder: true };
export const STAFFED_HOURS = { 1: 1, 2: 2, 3: 4 } as const;
export const ANSWER_WITHIN = { 1: "1 staffed hour", 2: "2 staffed hours", 3: "4 staffed hours", 4: "2 weeks" } as const;
export type Severity = keyof typeof ANSWER_WITHIN;
export const HOURS_IN_WORDS = "Monday to Friday 19:00 to 20:00 and Saturday 10:00 to 13:00 in Lahore";

const HOUR = 3_600_000, DAY = 24 * HOUR, SHIFT = STAFFED.utcOffsetMinutes * 60_000;
/** The opening and closing moments of the day `local` is in, or null when nobody is there that day. */
const shift = (local: number) => { const h = STAFFED.days[new Date(local).getUTCDay()], day = Math.floor(local / DAY) * DAY; return h ? ([day + h[0] * HOUR, day + h[1] * HOUR] as const) : null; };
function after(local: number, hours: number): number {
  for (let t = local, left = hours * HOUR; ; t = (Math.floor(t / DAY) + 1) * DAY) {
    const open = shift(t);
    if (!open || t >= open[1]) continue;
    const from = Math.max(t, open[0]);
    if (from + left <= open[1]) return from + left;
    left -= open[1] - from;
  }
}
export function answerBy(at: Date, severity: Severity): Date {
  return new Date(severity === 4 ? at.getTime() + 14 * DAY : after(at.getTime() + SHIFT, STAFFED_HOURS[severity]) - SHIFT);
}
