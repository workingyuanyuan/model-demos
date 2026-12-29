import * as T from 'three'

// The portable build embeds the same resources used by the hosted version.
export function asset(name) {
  return globalThis.ameagariFiles?.[name] ?? import.meta.env.BASE_URL + name
}

const loader = new T.TextureLoader()
const pending = new Map()
const loaded = new Map()
let preloadFailure = null

export function loadTexture(name) {
  let promise = pending.get(name)
  if (!promise) {
    promise = loader.loadAsync(asset(name)).then((texture) => {
      loaded.set(name, texture)
      return texture
    })
    pending.set(name, promise)
  }
  return promise.then((texture) => texture.clone())
}

export function loadTextureSync(name) {
  const cached = loaded.get(name)
  if (cached) return cached.clone()
  const texture = new T.Texture()
  loadTexture(name)
    .then((resolved) => {
      texture.source = resolved.source
      texture.needsUpdate = true
    })
    .catch(() => {})
  return texture
}

export function preloadTextures(names) {
  preloadFailure = null
  for (const name of names) {
    loadTexture(name).catch((error) => {
      preloadFailure ??= error
    })
  }
}

export function assertPreload() {
  if (preloadFailure) throw preloadFailure
}
