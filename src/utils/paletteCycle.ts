/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PaletteColor, PaletteCycleConfig, PaletteCycleMode } from '../types/palette';
import { rgbToHex } from '../data/palettes';
import { rgbToHsl } from './color';

export const DEFAULT_PALETTE_CYCLE_CONFIG: PaletteCycleConfig = {
  enabled: false,
  mode: 'copper-bars',
  speed: 3.5,
  direction: 1,
  lockSlotZero: true,
  smooth: true,
};

export const CYCLE_MODE_META: {
  id: PaletteCycleMode;
  label: string;
  description: string;
}[] = [
  {
    id: 'copper-bars',
    label: 'Copper Bars',
    description: 'Classic Amiga-style copper raster bars sweeping across palette registers & scanlines',
  },
  {
    id: 'rotate',
    label: 'Register Shift',
    description: 'Deluxe Paint / VGA style cyclic rotation of slots 0–F',
  },
  {
    id: 'copper-wave',
    label: 'Copper Plasma',
    description: 'Continuous sinusoidal hue & metallic copper shimmer across the 16 colors',
  },
  {
    id: 'ping-pong',
    label: 'Ping-Pong',
    description: 'Back-and-forth register bounce sweep across the palette slots',
  },
];

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return [
    clampByte((r1 + m) * 255),
    clampByte((g1 + m) * 255),
    clampByte((b1 + m) * 255),
  ];
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    clampByte(a[0] + (b[0] - a[0]) * clamped),
    clampByte(a[1] + (b[1] - a[1]) * clamped),
    clampByte(a[2] + (b[2] - a[2]) * clamped),
  ];
}

// Classic Amiga copper-bar gradient stops: deep bronze -> burnished copper -> specular gold-white -> electric cyan-indigo -> deep shadow
const COPPER_GRADIENT_STOPS: [number, number, number][] = [
  [36, 10, 28],    // Deep plum shadow
  [148, 42, 18],   // Dark copper
  [235, 118, 36],  // Burnished orange-copper
  [255, 232, 168], // Specular copper-gold core
  [235, 118, 36],  // Burnished orange-copper
  [120, 24, 92],   // Retro magenta bar
  [38, 128, 210],  // Amiga cyan-blue bar
  [175, 245, 255], // Ice specular peak
  [38, 128, 210],  // Amiga cyan-blue bar
  [24, 16, 48],    // Midnight copper trough
];

/**
 * Sample classic Amiga multi-stop metallic copper gradient at normalized t in [0, 1)
 */
export function sampleCopperGradient(t: number): [number, number, number] {
  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * COPPER_GRADIENT_STOPS.length;
  const idx0 = Math.floor(scaled) % COPPER_GRADIENT_STOPS.length;
  const idx1 = (idx0 + 1) % COPPER_GRADIENT_STOPS.length;
  const frac = scaled - Math.floor(scaled);
  return lerpRgb(COPPER_GRADIENT_STOPS[idx0], COPPER_GRADIENT_STOPS[idx1], frac);
}

/**
 * Compute an animated 16-color palette for the given continuous phase (steps)
 */
export function computeCycledPalette(
  baseColors: PaletteColor[],
  phase: number,
  config: PaletteCycleConfig
): PaletteColor[] {
  if (!config.enabled || baseColors.length === 0) {
    return baseColors;
  }

  const total = baseColors.length;
  const startIdx = config.lockSlotZero && total > 1 ? 1 : 0;
  const activeCount = total - startIdx;

  const result: PaletteColor[] = new Array(total);
  if (startIdx === 1) {
    result[0] = baseColors[0];
  }

  const effectivePhase = config.smooth ? phase : Math.floor(phase);

  for (let k = 0; k < activeCount; k++) {
    const slotIdx = startIdx + k;
    const baseSlot = baseColors[slotIdx];
    let rgb: [number, number, number];

    if (config.mode === 'rotate') {
      const shift = ((effectivePhase % activeCount) + activeCount) % activeCount;
      const step = Math.floor(shift);
      const frac = config.smooth ? shift - step : 0;

      const srcA = startIdx + ((k - step + activeCount) % activeCount);
      const srcB = startIdx + ((k - step - 1 + activeCount) % activeCount);
      rgb = frac > 0.001
        ? lerpRgb(baseColors[srcA].rgb, baseColors[srcB].rgb, frac)
        : baseColors[srcA].rgb;
    } else if (config.mode === 'ping-pong') {
      const period = Math.max(2, activeCount * 2 - 2);
      const raw = ((effectivePhase % period) + period) % period;
      const bounce = raw <= activeCount - 1 ? raw : period - raw;
      const step = Math.floor(bounce);
      const frac = config.smooth ? bounce - step : 0;

      const srcA = startIdx + ((k + step) % activeCount);
      const srcB = startIdx + ((k + step + 1) % activeCount);
      rgb = frac > 0.001
        ? lerpRgb(baseColors[srcA].rgb, baseColors[srcB].rgb, frac)
        : baseColors[srcA].rgb;
    } else if (config.mode === 'copper-wave') {
      const [r, g, b] = baseSlot.rgb;
      const hsl = rgbToHsl(r, g, b);
      const hueShift = effectivePhase * 28 + (k / activeCount) * 360 * 0.35;
      const wave = 0.5 + 0.5 * Math.sin((k / activeCount) * Math.PI * 2 - effectivePhase * 0.85);
      // Preserve lightness structure while adding rich copper/plasma shimmer
      const sat = hsl.s < 0.08 ? 0.45 * wave : Math.min(1, Math.max(0.35, hsl.s));
      const light = Math.max(0.12, Math.min(0.92, hsl.l * (0.78 + 0.38 * wave)));
      const plasmaRgb = hslToRgb(hsl.h + hueShift, sat, light);
      rgb = lerpRgb(baseSlot.rgb, plasmaRgb, 0.72);
    } else {
      // 'copper-bars' mode: rotate underlying palette indices + sweep glowing metallic copper gradient
      const rotShift = ((effectivePhase * 0.65) % activeCount + activeCount) % activeCount;
      const step = Math.floor(rotShift);
      const frac = config.smooth ? rotShift - step : 0;

      const srcA = startIdx + ((k - step + activeCount) % activeCount);
      const srcB = startIdx + ((k - step - 1 + activeCount) % activeCount);
      const rotatedRgb = frac > 0.001
        ? lerpRgb(baseColors[srcA].rgb, baseColors[srcB].rgb, frac)
        : baseColors[srcA].rgb;

      const copperT = k / activeCount - effectivePhase * 0.085;
      const copperRgb = sampleCopperGradient(copperT);

      // Compute specular bar highlight pulse across registers
      const barPulse = 0.5 + 0.5 * Math.sin((k / activeCount) * Math.PI * 4 - effectivePhase * 0.55);
      const blendAmount = 0.32 + 0.33 * barPulse;
      rgb = lerpRgb(rotatedRgb, copperRgb, blendAmount);
    }

    result[slotIdx] = {
      ...baseSlot,
      rgb,
      hexColor: rgbToHex(rgb[0], rgb[1], rgb[2]),
    };
  }

  return result;
}

/**
 * Compute per-scanline copper bar modulation color & mix factor for 'copper-bars' canvas rendering.
 * Simulates an Amiga Copper coprocessor changing RGB color registers per horizontal raster line.
 */
export function computeScanlineCopperModulation(
  y: number,
  height: number,
  phase: number,
  smooth: boolean
): { rgb: [number, number, number]; mix: number } {
  const effectivePhase = smooth ? phase : Math.floor(phase);
  const normY = height > 1 ? y / height : 0;

  // Dual overlapping copper raster waves moving vertically
  const tPrimary = normY * 1.4 - effectivePhase * 0.09;
  const bar1 = Math.pow(0.5 + 0.5 * Math.sin(tPrimary * Math.PI * 2), 3);
  const bar2 = Math.pow(0.5 + 0.5 * Math.cos((normY * 2.1 + effectivePhase * 0.065) * Math.PI * 2), 4);

  const copperRgb = sampleCopperGradient(tPrimary + bar2 * 0.25);
  const mix = Math.min(0.45, 0.08 + bar1 * 0.24 + bar2 * 0.14);

  return { rgb: copperRgb, mix };
}
