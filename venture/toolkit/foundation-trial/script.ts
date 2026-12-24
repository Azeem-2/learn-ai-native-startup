// The scripted model both workers talk to: no key, no network, no cost. A null means "think forever", for the kill.
export type Step = { call: { category: string; month: string } } | { say: string } | null;
export const script: { steps: Step[]; seen: string[]; toolRuns: number } = { steps: [], seen: [], toolRuns: 0 };
export async function next(request: unknown): Promise<Exclude<Step, null>> {
  script.seen.push(JSON.stringify(request));
  const step = script.steps.shift();
  if (step === undefined) throw new Error("The script has no answer left.");
  return step ?? new Promise(() => undefined);
}
