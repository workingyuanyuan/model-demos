import { BoxGeometry, Color, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PhoneModel } from '../src/core/types';
import { Stage } from '../src/engine/stage';
import { Tweens } from '../src/engine/tween';
import { PhoneViewer } from '../src/engine/viewer';

vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof import('three')>();
  return {
    ...three,
    WebGLRenderer: class {
      domElement = new EventTarget();
      setPixelRatio() {}
      setSize() {}
      render = vi.fn();
    },
    PMREMGenerator: class {
      fromScene() {
        return { texture: new three.Texture() };
      }
      dispose() {}
    },
  };
});

vi.mock('three/addons/controls/OrbitControls.js', async () => {
  const { Vector3 } = await import('three');
  return {
    OrbitControls: class extends EventTarget {
      enabled = true;
      target = new Vector3();
      update() {
        return false;
      }
    },
  };
});

vi.mock('../src/builders/materials', async () => {
  const { Texture } = await import('three');
  return { shadowTexture: () => new Texture() };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function makeStage() {
  let now = 0;
  let requestId = 0;
  const callbacks = new Map<number, FrameRequestCallback>();
  const document = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callbacks.set(++requestId, callback);
    return requestId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id));
  vi.spyOn(performance, 'now').mockImplementation(() => now);

  const host = { clientWidth: 900, clientHeight: 800, appendChild() {} };
  const stage = new Stage(host as unknown as HTMLElement);
  return {
    stage,
    document,
    pending: () => callbacks.size,
    advance: (ms: number) => {
      now += ms;
      const frame = [...callbacks.values()];
      callbacks.clear();
      for (const draw of frame) draw(now);
    },
  };
}

function makeViewer(stage: Stage) {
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
  return { viewer, displayMat };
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

describe('Render-on-demand stage', () => {
  it('idles, wakes for tweens, and cancels the loop while hidden', async () => {
    const { stage, document, pending, advance } = makeStage();
    advance(16);
    expect(pending()).toBe(0);

    const update = vi.fn();
    const done = stage.tweens.run(0.05, update);
    expect(pending()).toBe(1);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending()).toBe(0);
    advance(1000);
    expect(update).not.toHaveBeenCalled();

    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending()).toBe(1);
    advance(25);
    expect(update).toHaveBeenCalledWith(0.5);
    advance(25);
    await done;
    expect(update).toHaveBeenLastCalledWith(1);
    expect(pending()).toBe(0);
  });

  it.each([1, 0.25])('keeps hints and selection breathing at tween speed %s', (speed) => {
    const { stage, pending, advance } = makeStage();
    const { viewer, displayMat } = makeViewer(stage);
    stage.tweens.speed = speed;

    viewer.hints.add('display');
    viewer.refresh();
    for (let i = 0; i < 160; i++) advance(25);
    const hintPulse = 0.5 + 0.5 * Math.sin(4 * 4);
    const hint = new Color('#dbeaff').multiplyScalar(0.04 + 0.14 * hintPulse);
    expect(displayMat.emissive.r).toBeCloseTo(hint.r, 5);
    expect(pending()).toBe(1);

    viewer.hints.clear();
    viewer.selected = 'display';
    viewer.refresh();
    for (let i = 0; i < 160; i++) advance(25);
    const selectPulse = 0.5 + 0.5 * Math.sin(8 * 4);
    const selected = new Color('#fff6ea').multiplyScalar(0.06 + 0.05 * selectPulse);
    expect(displayMat.emissive.r).toBeCloseTo(selected.r, 5);
    expect(pending()).toBe(1);

    viewer.selected = null;
    viewer.refresh();
    advance(25);
    expect(pending()).toBe(0);
  });

  it('wakes from idle for a flash and preserves the pulse phase and lifetime', () => {
    const { stage, pending, advance } = makeStage();
    const { viewer, displayMat } = makeViewer(stage);

    advance(16);
    advance(2500);
    expect(pending()).toBe(0);

    viewer.flash(['display']);
    expect(pending()).toBe(1);
    advance(16);
    const pulse = 0.5 + 0.5 * Math.sin(2.532 * 4);
    const flash = new Color('#ff8a3d').multiplyScalar(0.1 + 0.3 * pulse);
    expect(displayMat.emissive.r).toBeCloseTo(flash.r, 5);

    for (let i = 0; i < 63; i++) advance(25);
    expect(pending()).toBe(1);
    advance(25);
    expect(displayMat.emissive.r).toBe(0);
    advance(25);
    expect(pending()).toBe(0);
  });
});
