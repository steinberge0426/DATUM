import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BACK, FRONT, VIEW_BOX } from "@/features/exercises/body-map-data";
import { MUSCLE_POLYGONS, MuscleFigure, MuscleFigurePair, describeFigure, pickView, polygonKeys } from "@/features/exercises/muscle-figure";
import { MUSCLE_LABELS } from "@/domain/summary";
import type { MuscleGroup } from "@/server/db/schema";

/*
 * The figure is generated from react-body-highlighter's polygon data and keyed by the app's
 * MuscleGroup union. These pin the data shape and the group -> polygon mapping so a regenerated
 * data file or a new muscle group cannot silently light up nothing.
 */

const ALL_KEYS = new Set([...Object.keys(FRONT), ...Object.keys(BACK)]);
const GROUPS = Object.keys(MUSCLE_LABELS) as MuscleGroup[];
const POINTS = /^-?\d+(\.\d+)?( -?\d+(\.\d+)?)+$/;

describe("body-map-data", () => {
  it("uses the upstream viewBox", () => {
    expect(VIEW_BOX).toBe("0 0 100 200");
  });

  it("carries the anterior muscles", () => {
    expect(Object.keys(FRONT).sort()).toEqual(
      ["abductors", "abs", "biceps", "calves", "chest", "forearm", "front-deltoids", "head", "knees", "neck", "obliques", "quadriceps", "triceps"].sort(),
    );
  });

  it("carries the posterior muscles", () => {
    expect(Object.keys(BACK).sort()).toEqual(
      ["adductor", "back-deltoids", "calves", "forearm", "gluteal", "hamstring", "head", "knees", "left-soleus", "lower-back", "right-soleus", "trapezius", "triceps", "upper-back"].sort(),
    );
  });

  it("has only non-empty, numeric point lists", () => {
    for (const data of [FRONT, BACK]) {
      for (const [key, polygons] of Object.entries(data)) {
        expect(polygons.length, key).toBeGreaterThan(0);
        for (const p of polygons) {
          expect(p, key).toMatch(POINTS);
          // At least a triangle.
          expect(p.split(" ").length, key).toBeGreaterThanOrEqual(6);
        }
      }
    }
  });
});

describe("MUSCLE_POLYGONS", () => {
  it("covers every MuscleGroup the app labels", () => {
    expect(Object.keys(MUSCLE_POLYGONS).sort()).toEqual([...GROUPS].sort());
  });

  it("maps each group to polygon keys that exist in the data", () => {
    for (const [group, keys] of Object.entries(MUSCLE_POLYGONS)) {
      for (const k of keys) expect(ALL_KEYS.has(k), `${group} -> ${k}`).toBe(true);
    }
  });

  it("only leaves cardio deliberately empty", () => {
    const empty = Object.entries(MUSCLE_POLYGONS)
      .filter(([, keys]) => keys.length === 0)
      .map(([g]) => g);
    expect(empty).toEqual(["cardio"]);
  });

  it("pins the lossy entries (no lats or side-delt polygons upstream)", () => {
    expect(MUSCLE_POLYGONS.lats).toEqual(MUSCLE_POLYGONS.back);
    expect(MUSCLE_POLYGONS.side_delts).toEqual(MUSCLE_POLYGONS.shoulders);
    expect(MUSCLE_POLYGONS.adductors).toEqual(["adductor"]);
    expect(MUSCLE_POLYGONS.calves).toEqual(["calves", "left-soleus", "right-soleus"]);
  });

  it("expands full_body to the big groups", () => {
    expect(polygonKeys(["full_body"])).toEqual(new Set(["chest", "upper-back", "quadriceps", "gluteal", "hamstring", "abs"]));
  });

  it("ignores an unknown group from stale data", () => {
    expect(polygonKeys(["nope" as MuscleGroup])).toEqual(new Set());
  });
});

describe("pickView", () => {
  it("prefers the front when any primary has an anterior polygon", () => {
    expect(pickView(["chest"])).toBe("front");
    expect(pickView(["quads"])).toBe("front");
    expect(pickView(["glutes", "abs"])).toBe("front");
    expect(pickView(["shoulders"])).toBe("front");
    expect(pickView(["full_body"])).toBe("front");
  });

  it("falls back to the back view", () => {
    expect(pickView(["back"])).toBe("back");
    expect(pickView(["lats", "traps"])).toBe("back");
    expect(pickView(["hamstrings", "glutes"])).toBe("back");
    expect(pickView(["rear_delts"])).toBe("back");
    expect(pickView(["adductors"])).toBe("back");
    expect(pickView(["cardio"])).toBe("back");
    expect(pickView([])).toBe("back");
  });
});

describe("describeFigure", () => {
  it("speaks in the app's muscle labels", () => {
    expect(describeFigure("front", ["chest", "front_delts"], ["triceps"])).toBe("Front view: primary Chest, Front delts; secondary Triceps.");
    expect(describeFigure("back", ["lower_back"])).toBe("Back view: primary Lower back.");
    expect(describeFigure("back", [], [])).toBe("Back view: no muscles highlighted.");
  });
});

describe("MuscleFigure rendering", () => {
  it("renders every polygon with the primary fill, hatch or base fill", () => {
    const html = renderToStaticMarkup(createElement(MuscleFigure, { view: "front", primary: ["chest"], secondary: ["triceps"], size: 80 }));
    const total = Object.values(FRONT).reduce((n, p) => n + p.length, 0);
    expect(html.match(/<polygon /g)?.length).toBe(total);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Front view: primary Chest; secondary Triceps."');
    expect(html).toContain('width="80" height="160"');
    expect(html.match(/fill="#3D7EFF"/g)?.length).toBe(FRONT.chest.length);
    expect(html.match(/fill="url\(#[A-Za-z0-9_-]+\)"/g)?.length).toBe(FRONT.triceps.length);
    expect(html).toContain("drop-shadow(0 0 4px rgb(61 126 255 / var(--glow-a)))");
    expect(html).toContain('stroke="#0A0A0A" stroke-width="0.6" stroke-linejoin="round"');
  });

  it("prefers a custom label", () => {
    const html = renderToStaticMarkup(createElement(MuscleFigure, { view: "back", primary: ["back"], label: "Lats and traps" }));
    expect(html).toContain('aria-label="Lats and traps"');
  });

  it("gives each figure's hatch pattern a distinct, url()-safe id", () => {
    const html = renderToStaticMarkup(createElement(MuscleFigurePair, { primary: ["quads"], secondary: ["glutes"] }));
    const ids = [...html.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(3); // front, back, legend swatch
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
    // Every url(#...) reference points at a pattern that exists in the markup.
    for (const m of html.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(m[1]);
    expect(html).toContain("Primary");
    expect(html).toContain("Secondary");
    expect(html).toContain('aria-label="Front view: primary Quads; secondary Glutes."');
    expect(html).toContain('aria-label="Back view: primary Quads; secondary Glutes."');
  });
});
