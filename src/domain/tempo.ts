/**
 * Rep tempo: four counts in seconds — lowering, pause at the bottom, lifting, pause at the top
 * (e.g. "3/1/1/0"). Coaches write it with slashes or dashes, sometimes with only three parts
 * (no top pause) and "X" for "as fast as possible".
 */

export type TempoPhase = { key: "down" | "hold" | "up" | "top"; label: "DOWN" | "HOLD" | "UP" | "HOLD"; seconds: number; explosive: boolean };

export type Tempo = { phases: [TempoPhase, TempoPhase, TempoPhase, TempoPhase]; perRepSeconds: number; text: string };

const LABELS: TempoPhase["label"][] = ["DOWN", "HOLD", "UP", "HOLD"];
const KEYS: TempoPhase["key"][] = ["down", "hold", "up", "top"];

/** Parse "3/1/1/0", "3-1-1-0", "3010", "2/0/X" (three parts → top pause 0). Returns null if it is not a tempo. */
export function parseTempo(raw: string | null | undefined): Tempo | null {
  if (!raw) return null;
  const s = raw.trim().toUpperCase();
  if (!s) return null;
  let parts: string[];
  if (/^[0-9X]{3,4}$/.test(s)) parts = s.split("");
  else parts = s.split(/\s*[/\-:·.,\s]\s*/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  if (parts.length === 3) parts.push("0");
  const phases = parts.map((p, i) => {
    if (p === "X") return { key: KEYS[i], label: LABELS[i], seconds: 0, explosive: true };
    if (!/^\d{1,2}$/.test(p)) return null;
    return { key: KEYS[i], label: LABELS[i], seconds: Number(p), explosive: false };
  });
  if (phases.some((p) => p === null)) return null;
  const tuple = phases as [TempoPhase, TempoPhase, TempoPhase, TempoPhase];
  if (tuple.every((p) => p.seconds === 0 && !p.explosive)) return null;
  return {
    phases: tuple,
    perRepSeconds: tuple.reduce((a, p) => a + p.seconds, 0),
    text: tuple.map((p) => (p.explosive ? "X" : String(p.seconds))).join("/"),
  };
}

/** Spoken form for assistive tech: "Tempo 3, 1, 1, 0: lower for 3 seconds, hold 1, lift in 1, no pause at the top". */
export function describeTempo(t: Tempo): string {
  const [down, hold, up, top] = t.phases;
  const word = (p: TempoPhase, verb: string) => (p.explosive ? `${verb} explosively` : `${verb} ${p.seconds}`);
  const counts = t.phases.map((p) => (p.explosive ? "X" : p.seconds)).join(", ");
  return `Tempo ${counts}: ${word(down, "lower for")} ${down.explosive ? "" : "seconds"}, ${hold.seconds ? `hold ${hold.seconds}` : "no pause at the bottom"}, ${word(up, "lift in")}, ${top.seconds ? `hold ${top.seconds} at the top` : "no pause at the top"}`.replace(/\s+,/g, ",").replace(/\s{2,}/g, " ");
}

/** Which phase a running pacer is in `elapsedMs` after it started; phases of 0 s are skipped. Loops rep after rep. */
export function tempoPhaseAt(t: Tempo, elapsedMs: number): { index: number; progress: number } {
  const active = t.phases.map((p, i) => ({ i, ms: p.explosive ? 400 : p.seconds * 1000 })).filter((p) => p.ms > 0);
  const total = active.reduce((a, p) => a + p.ms, 0);
  if (total === 0) return { index: 0, progress: 0 };
  let ms = ((elapsedMs % total) + total) % total;
  for (const p of active) {
    if (ms < p.ms) return { index: p.i, progress: ms / p.ms };
    ms -= p.ms;
  }
  return { index: active[0].i, progress: 0 };
}
