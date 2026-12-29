import assert from 'node:assert/strict'
import * as T from 'three'
import { filmTexture, loadTexture, preloadTextures } from './src/assets.js'

globalThis.ameagariFiles = { print: 'data:image/webp;base64,AA==', sky: 'data:image/webp;base64,AQ==' }
const calls = []
T.TextureLoader.prototype.loadAsync = async function (url) {
  calls.push(url)
  if (calls.length === 1) throw Error('offline')
  return new T.Texture()
}
preloadTextures(['sky', 'print'])
await assert.rejects(loadTexture('sky'), /offline/)
const print = await loadTexture('print')
const copy = filmTexture('print')
assert.notEqual(copy, print)
assert.equal(copy.source, print.source)
copy.wrapS = T.RepeatWrapping
assert.notEqual(copy.wrapS, print.wrapS)
await loadTexture('sky')
assert.deepEqual(calls, [ameagariFiles.sky, ameagariFiles.print, ameagariFiles.sky])
