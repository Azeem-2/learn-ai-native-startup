// Chooses the best whole sequence of labels, not the best label for each token alone. The model was made to be read
// this way (its card calls it a constrained Viterbi decoder), and Transformers.js doesn't do it.
// A detail is one token (S), or begins (B), goes on (I) and ends (E). Nothing else is allowed.

/** `caution` makes ordinary text a little less likely, so more is marked: fewer misses, more false marks. 0 is the model's own setting. */
export function bestPath(logProbs: Float64Array[], labels: string[], caution = 0): number[] {
  const part = (l: number) => labels[l]!.slice(0, 1), kind = (l: number) => labels[l]!.slice(2), opens = (l: number) => "BI".includes(part(l)); // a detail that isn't finished yet
  const before = labels.map((_, to) => labels.map((_, from) => from).filter((from) => ("IE".includes(part(to)) ? opens(from) && kind(from) === kind(to) : !opens(from))));
  const n = logProbs.length, back: Int32Array[] = [];
  if (!n) return [];
  const gain = (i: number, l: number) => logProbs[i]![l]! - (part(l) === "O" ? caution : 0);
  let best = labels.map((_, l) => ("IE".includes(part(l)) ? -Infinity : gain(0, l)));
  for (let i = 1; i < n; i++) {
    const from = new Int32Array(labels.length);
    best = labels.map((_, l) => { let top = -Infinity; for (const p of before[l]!) if (best[p]! > top) { top = best[p]!; from[l] = p; } return top + gain(i, l); });
    back.push(from);
  }
  let at = labels.reduce((a, _, l) => (!opens(l) && (opens(a) || best[l]! > best[a]!) ? l : a), 0);
  const path = [at];
  for (let i = n - 2; i >= 0; i--) path.unshift((at = back[i]![at]!));
  return path;
}
