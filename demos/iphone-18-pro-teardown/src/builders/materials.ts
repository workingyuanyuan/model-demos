import {
  AdditiveBlending,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Texture,
} from 'three';
import * as T from './textures';

/**
 * Material factory. Every call returns a NEW material so each part owns its materials
 * (highlight / ghost effects mutate them per part). Textures are shared and cached.
 */
const cache = new Map<string, Texture>();
const fontDrawn = new Set<string>();

function hasLoadedFont(spec: string, text: string): boolean {
  if (typeof document === 'undefined' || !('fonts' in document)) return false;
  let hasFace = false;
  for (const f of document.fonts) {
    if (f.family.replace(/^["']|["']$/g, '') === 'Noto Sans TC') {
      hasFace = true;
      break;
    }
  }
  return hasFace && document.fonts.check(spec, text);
}

const wallpaperFontsReady = () =>
  hasLoadedFont('500 30px "Noto Sans TC"', '11月6日 星期五') && hasLoadedFont('600 150px "Noto Sans TC"', '9:41');
const batteryFontsReady = () => hasLoadedFont('600 22px "Noto Sans TC"', '鋰離子電池');

function cached(key: string, make: () => Texture): Texture {
  let t = cache.get(key);
  if (!t) {
    t = make();
    cache.set(key, t);
    if (key === 'wallpaper' && wallpaperFontsReady()) fontDrawn.add(key);
    if (key === 'battery' && batteryFontsReady()) fontDrawn.add(key);
  }
  return t;
}

/** Redraw cached canvas textures that use web fonts if the font has now loaded. */
export function redrawTextTextures(): boolean {
  let updated = false;
  const wp = cache.get('wallpaper');
  if (wp && !fontDrawn.has('wallpaper') && wallpaperFontsReady()) {
    T.redrawWallpaper(wp);
    fontDrawn.add('wallpaper');
    updated = true;
  }
  const bat = cache.get('battery');
  if (bat && !fontDrawn.has('battery') && batteryFontsReady()) {
    T.redrawBatteryLabel(bat);
    fontDrawn.add('battery');
    updated = true;
  }
  return updated;
}

const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(o);

export const M = {
  /** Frosted ceramic-shield back glass, tinted like the frame. */
  backGlass: () =>
    new MeshPhysicalMaterial({ color: '#4a1621', metalness: 0.15, roughness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.6 }),
  coverGlass: () =>
    new MeshPhysicalMaterial({ color: '#050506', metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, reflectivity: 0.6 }),
  screen: () =>
    std({
      color: '#000000',
      emissive: new Color('#ffffff'),
      emissiveMap: cached('wallpaper', () => T.wallpaper()),
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0,
    }),
  coil: () => std({ color: '#ffffff', metalness: 0.85, roughness: 0.35, map: cached('coilRadial', () => T.coilRadial()) }),
  pcb: () => std({ color: '#ffffff', map: cached('pcb', () => T.pcb()), metalness: 0.2, roughness: 0.6 }),
  chip: (lines: string[], bg?: string, fg?: string) =>
    std({ color: '#ffffff', map: T.chipLabel(lines, bg, fg), metalness: 0.2, roughness: 0.55 }),
  battery: () => std({ color: '#ffffff', map: cached('battery', () => T.batteryLabel()), metalness: 0.85, roughness: 0.35 }),
  dots: () =>
    new MeshBasicMaterial({
      map: cached('dots', () => T.dotPattern()),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
  /** Purple overlay showing the MagSafe coil footprint (easter egg, as in the video graphic). */
  overlay: (color: string) =>
    new MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide }),
};

export const shadowTexture = () => cached('shadow', () => T.shadowBlob());
