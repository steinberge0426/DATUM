// Builds BUG_TRACKER.md from the per-track findings files in tests/qa/.
// Usage: node scripts/qa/bug-tracker.mjs
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";

const dir = "tests/qa";
const files = readdirSync(dir).filter((f) => /^findings-.*\.md$/.test(f)).sort();
const order = ["Critical", "High", "Medium", "Medium-Low", "Low", "Cosmetic", "Info"];
const rows = [];

for (const f of files) {
  const text = readFileSync(path.join(dir, f), "utf8");
  const parts = text.split(/^#{2,3} (?=[A-Z]-\d+)/m).slice(1);
  for (const part of parts) {
    const head = part.split("\n")[0].trim();
    const m = /^([A-Z]-\d+)\s*[—–-]?\s*(.*)$/.exec(head);
    if (!m) continue;
    const field = (name) => {
      const r = new RegExp(`\\*\\*${name}:?\\*\\*:?\\s*([^\\n]*)`).exec(part) ?? new RegExp(`^- ${name}:\\s*([^\\n]*)`, "m").exec(part);
      return r ? r[1].trim() : "";
    };
    const sevRaw = field("Severity");
    // Longest prefix wins so "Medium-Low" is not reported as "Medium".
    const sev = [...order].sort((a, b) => b.length - a.length).find((o) => sevRaw.toLowerCase().startsWith(o.toLowerCase())) ?? (sevRaw ? sevRaw.split(/[ (]/)[0] : "Info");
    const statusRaw = field("Status");
    // "Obsolete" = overtaken by a later change (the plasma redesign, the catalogue swap) and re-verified gone.
    const status = /obsolete|overtaken|no longer/i.test(statusRaw) ? "Obsolete" : /fixed/i.test(statusRaw) && /not retested/i.test(statusRaw) ? "Fixed, not retested" : /fixed/i.test(statusRaw) && !/partially/i.test(statusRaw) ? "Fixed, retested" : /partially/i.test(statusRaw) ? "Partially fixed" : /blocked/i.test(statusRaw) ? "Blocked" : /open|recommend|document|design/i.test(statusRaw) ? "Open" : statusRaw || "Open";
    rows.push({ id: m[1], title: m[2].replace(/`/g, ""), sev, location: field("Location").replace(/`/g, "").slice(0, 90), status, file: f });
  }
}

rows.sort((a, b) => order.indexOf(a.sev) - order.indexOf(b.sev) || a.id.localeCompare(b.id, undefined, { numeric: true }));
const count = (pred) => rows.filter(pred).length;
const lines = [
  "# DATUM — Bug tracker",
  "",
  `Generated from \`tests/qa/findings-*.md\` by \`scripts/qa/bug-tracker.mjs\` on ${new Date().toISOString().slice(0, 10)}. Each entry's full record (steps, evidence, root cause, fix) is in its findings file; the ID prefix says which: S = services/engine, E = end-to-end journeys, X = security/API, V = visual/responsive.`,
  "",
  `**${rows.length} findings** — ${count((r) => r.status === "Fixed, retested")} fixed and retested, ${count((r) => r.status === "Partially fixed")} partially fixed, ${count((r) => r.status === "Open")} open, ${count((r) => r.status === "Blocked")} blocked.`,
  "",
  "| By severity | Total | Fixed | Open |",
  "|---|---:|---:|---:|",
  ...order.filter((o) => rows.some((r) => r.sev === o)).map((o) => `| ${o} | ${count((r) => r.sev === o)} | ${count((r) => r.sev === o && r.status === "Fixed, retested")} | ${count((r) => r.sev === o && r.status !== "Fixed, retested")} |`),
  "",
  "| ID | Severity | Title | Location | Status |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.id} | ${r.sev} | ${r.title} | ${r.location} | ${r.status} |`),
  "",
];
writeFileSync("BUG_TRACKER.md", lines.join("\n"));
console.log(`BUG_TRACKER.md: ${rows.length} findings from ${files.length} files`);
