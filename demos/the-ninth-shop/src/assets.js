import * as T from 'three'

// The portable build embeds the same resources used by the hosted version.
export function asset(name) {
  return globalThis.ameagariFiles?.[name] ?? import.meta.env.BASE_URL + name
}

const loader = new T.TextureLoader()
const textures = new Map()

// Each required texture is awaited at its original point of use. A failed
// speculative request can be retried there, without poisoning other assets.
export function loadTexture(name) {
  if (!textures.has(name)) {
    const entry = {}
    entry.ready = loader.loadAsync(asset(name)).then((texture) => {
      entry.texture = texture
      return texture
    })
    textures.set(name, entry)
    entry.ready.catch(() => textures.delete(name))
  }
  return textures.get(name).ready
}

export function preloadTextures(names) {
  for (const name of names) loadTexture(name)
}

// photoShop has already awaited the prints before ninth builds the film rack.
// Only these second consumers need distinct texture settings.
export function filmTexture(name) {
  const texture = textures.get(name)?.texture
  if (!texture) throw new Error('Film texture not loaded: ' + name)
  return texture.clone()
}
