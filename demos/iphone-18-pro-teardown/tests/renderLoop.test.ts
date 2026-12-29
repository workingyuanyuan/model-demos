import { BoxGeometry, Color, Mesh, MeshStandardMaterial, Scene, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { PhoneModel } from '../src/core/types';
import type { Stage } from '../src/engine/stage';
import { Tweens } from '../src/engine/tween';
import { PhoneViewer } from '../src/engine/viewer';

function makeViewer(reduceMotion = false) {
  let frameHook: ((dt: number) => boolean) | null = null;
  const invalidate = vi.fn();
  const stage = {
    scene: new Scene(),
    invalidate,
    onFrame: (fn: (dt: number) => boolean) => {
      frameHook = fn;
    },
  } as unknown as Stage;

  const model: PhoneModel = {
    id: 'test-phone',
    name: 'Test Phone',
    size: [70, 150, 8],
    sizeNote: '',
    source: { title: 'Test', url: 'https://example.com', date: '2026-01-01' },
    guideOrder: ['display'],
    load: async () => new Map(),
    parts: [
      {
        id: 'frame',
        name: 'Frame',
        category: 'structure',
        removable: false,
        blockedBy: [],
        viewFrom: 'front',
        explode: [0, 0, 0],
        removeDir: [0, 0, 0],
        summary: '',
        geometry: 'observed',
      },
      {
        id: 'display',
        name: 'Display',
        category: 'display',
        removable: true,
        blockedBy: [],
        viewFrom: 'front',
        explode: [0, 0, 10],
        removeDir: [0, 0, 1],
        summary: '',
        geometry: 'observed',
      },
    ],
  };

  const frameMat = new MeshStandardMaterial({ color: '#222222', emissive: '#000000' });
  const displayMat = new MeshStandardMaterial({ color: '#111111', emissive: '#000000' });
  const objs = new Map<string, Object3D>([
    ['frame', new Mesh(new BoxGeometry(1, 1, 1), frameMat)],
    ['display', new Mesh(new BoxGeometry(1, 1, 1), displayMat)],
  ]);

  const viewer = new PhoneViewer(model, stage, objs);
  viewer.reduceMotion = reduceMotion;
  invalidate.mockClear();

  return {
    viewer,
    invalidate,
    displayMat,
    step: (dt: number) => frameHook!(dt),
  };
}

describe('Tweens onStart callback', () => {
  it('invokes onStart when pushing an active tween and stops when complete', async () => {
    const onStart = vi.fn();
    const tweens = new Tweens(onStart);
    const values: number[] = [];

    const done = tweens.run(0.5, (k) => values.push(k));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(tweens.active).toBe(true);

    tweens.tick(0.25);
    expect(tweens.active).toBe(true);

    tweens.tick(0.25);
    await done;
    expect(tweens.active).toBe(false);
    expect(values.at(-1)).toBe(1);
  });

  it('does not invoke onStart when duration is zero', async () => {
    const onStart = vi.fn();
    const tweens = new Tweens(onStart);
    let last = 0;

    await tweens.run(0, (k) => {
      last = k;
    });
    expect(last).toBe(1);
    expect(tweens.active).toBe(false);
    expect(onStart).not.toHaveBeenCalled();
  });
});

describe('PhoneViewer finite highlight loops', () => {
  it('pulses hints for ~3.14s then settles to steady glow with no further animation', () => {
    const { viewer, displayMat, step } = makeViewer();
    viewer.hints = new Set(['display']);

    // Runs ~2 full cycles (Math.PI seconds) at 0.05s steps.
    let active = true;
    let elapsed = 0;
    while (active && elapsed < 5) {
      active = step(0.05);
      elapsed += 0.05;
    }

    expect(active).toBe(false);
    expect(elapsed).toBeGreaterThanOrEqual(Math.PI);
    expect(elapsed).toBeLessThan(Math.PI + 0.1);
    // Steady glow k = 0.11 of TINT.ok (#dbeaff) from black emissive.
    const expected = new Color('#000000').lerp(new Color('#dbeaff'), 0.11);
    expect(displayMat.emissive.r).toBeCloseTo(expected.r, 5);
    expect(displayMat.emissive.g).toBeCloseTo(expected.g, 5);
    expect(displayMat.emissive.b).toBeCloseTo(expected.b, 5);
    // Subsequent idle frames return false.
    expect(step(0.05)).toBe(false);
  });

  it('pulses selection for ~1.57s then settles to steady highlight', () => {
    const { viewer, displayMat, step } = makeViewer();
    viewer.selected = 'display';
    viewer.refresh();

    let active = true;
    let elapsed = 0;
    while (active && elapsed < 5) {
      active = step(0.05);
      elapsed += 0.05;
    }

    expect(active).toBe(false);
    expect(elapsed).toBeGreaterThanOrEqual(Math.PI / 2);
    expect(elapsed).toBeLessThan(Math.PI / 2 + 0.1);
    // Steady highlight k = 0.085 of TINT.selected (#fff6ea) from black emissive.
    const expected = new Color('#000000').lerp(new Color('#fff6ea'), 0.085);
    expect(displayMat.emissive.r).toBeCloseTo(expected.r, 5);
    expect(displayMat.emissive.g).toBeCloseTo(expected.g, 5);
    expect(displayMat.emissive.b).toBeCloseTo(expected.b, 5);
    expect(step(0.05)).toBe(false);
  });

  it('uses steady highlights immediately when reduceMotion is true', () => {
    const { viewer, displayMat, step } = makeViewer(true);
    viewer.hints = new Set(['display']);
    expect(step(0.016)).toBe(false);
    const okSteady = new Color('#000000').lerp(new Color('#dbeaff'), 0.11);
    expect(displayMat.emissive.r).toBeCloseTo(okSteady.r, 5);

    viewer.selected = 'display';
    viewer.refresh();
    expect(step(0.016)).toBe(false);
    const selSteady = new Color('#000000').lerp(new Color('#fff6ea'), 0.085);
    expect(displayMat.emissive.r).toBeCloseTo(selSteady.r, 5);
  });

  it('animates flash for 1.6s, wakes stage, and stops cleanly', () => {
    const { viewer, invalidate, step } = makeViewer();
    viewer.flash(['display']);
    expect(invalidate).toHaveBeenCalled();

    let active = true;
    let elapsed = 0;
    while (active && elapsed < 3) {
      active = step(0.05);
      elapsed += 0.05;
    }
    expect(active).toBe(false);
    expect(elapsed).toBeGreaterThanOrEqual(1.6);
    expect(elapsed).toBeLessThan(1.7);
    expect(step(0.05)).toBe(false);
  });

  it('stops hints pulse immediately when hints are cleared', () => {
    const { viewer, step } = makeViewer();
    viewer.hints = new Set(['display']);
    expect(step(0.05)).toBe(true);

    viewer.hints.clear();
    viewer.refresh();
    expect(step(0.05)).toBe(false);
  });
});
