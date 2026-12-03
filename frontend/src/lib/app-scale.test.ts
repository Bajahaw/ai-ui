import { describe, expect, it } from "vitest";
import {
  APP_SCALES,
  DEFAULT_APP_SCALE,
  applyAppScaleToDocument,
  defaultAppScaleForWidth,
  isAppScale,
  resolveAppScale,
} from "./app-scale";

describe("resolveAppScale", () => {
  it("falls back to the default when unset or unknown", () => {
    expect(resolveAppScale(undefined)).toBe(DEFAULT_APP_SCALE);
    expect(resolveAppScale(null)).toBe(DEFAULT_APP_SCALE);
    expect(resolveAppScale("")).toBe(DEFAULT_APP_SCALE);
    expect(resolveAppScale("73")).toBe(DEFAULT_APP_SCALE);
    expect(resolveAppScale(42)).toBe(DEFAULT_APP_SCALE);
  });

  it("accepts every known preset as a string or number", () => {
    for (const scale of APP_SCALES) {
      expect(isAppScale(scale)).toBe(true);
      expect(resolveAppScale(scale)).toBe(scale);
      expect(resolveAppScale(String(scale))).toBe(scale);
    }
  });
});

describe("defaultAppScaleForWidth", () => {
  it("keeps phones and small tablets slightly tighter", () => {
    expect(defaultAppScaleForWidth(390)).toBe(90);
    expect(defaultAppScaleForWidth(600)).toBe(95);
    expect(defaultAppScaleForWidth(1280)).toBe(100);
  });

  it("falls back to the default without a usable width", () => {
    expect(defaultAppScaleForWidth(0)).toBe(DEFAULT_APP_SCALE);
  });
});

describe("applyAppScaleToDocument", () => {
  it("sets a root font-size percentage", () => {
    const root = { style: { fontSize: "" } } as unknown as HTMLElement;
    applyAppScaleToDocument(110, root);
    expect(root.style.fontSize).toBe("110%");
  });
});
