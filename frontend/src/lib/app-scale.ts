export const APP_SCALES = [80, 90, 95, 100, 110, 125] as const;

export type AppScale = (typeof APP_SCALES)[number];

export const DEFAULT_APP_SCALE: AppScale = 100;
export const APP_SCALE_STORAGE_KEY = "ai-ui-scale";

export function isAppScale(value: unknown): value is AppScale {
  return APP_SCALES.some((scale) => scale === value);
}

/** Resolve a stored/user-provided value to a known scale, falling back to the default. */
export function resolveAppScale(value: unknown): AppScale {
  const numeric = typeof value === "string" ? Number(value) : value;
  return isAppScale(numeric) ? numeric : DEFAULT_APP_SCALE;
}

/**
 * Phones and small tablets start slightly tighter, matching the previous
 * per-device initial-scale defaults.
 */
export function defaultAppScaleForWidth(width: number): AppScale {
  if (width > 0 && width < 480) return 90;
  if (width > 0 && width < 768) return 95;
  return DEFAULT_APP_SCALE;
}

/** The scale a device should use when the user has never picked one. */
export function currentAppScaleDefault(): AppScale {
  if (typeof window === "undefined") return DEFAULT_APP_SCALE;
  const width = Math.min(
    window.innerWidth || document.documentElement.clientWidth || 0,
    window.screen?.width || 0,
  );
  return defaultAppScaleForWidth(width);
}

/**
 * The app is rem-based, so scaling the root font size resizes type, spacing
 * and icons together without touching viewport units or fixed positioning.
 */
export function applyAppScaleToDocument(
  scale: AppScale,
  root: HTMLElement = document.documentElement,
) {
  root.style.fontSize = `${scale}%`;
}
