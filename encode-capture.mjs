// Encode one continuous run. Survey stills, missing frames and partial
// audio are errors here. Do not interpolate, reorder or repeat frames.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const [dir = 'shots/passage', output = join(dir, 'walk.mp4')] = process.argv.slice(2)
const { mode, width, fps, sampleRate, results } = JSON.parse(readFileSync(join(dir, 'metrics.json')))
assert.equal(mode, 'tour', 'Only a complete tour can be encoded')
assert.ok(Number.isInteger(fps) && fps > 0 && sampleRate === 48000)
assert.equal(results.length, Math.round(fps * 19.5))
for (const [i, sample] of results.entries()) {
  assert.equal(i, sample.tick)
  assert.equal(sample.name, String(i).padStart(4, '0'))
  assert.ok(statSync(join(dir, sample.name + '.jpg')).size > 0)
}

const sound = join(dir, 'sound.s16')
const seconds = results.length / fps
const bytes = readFileSync(sound)
assert.equal(bytes.length, 4 * Math.ceil((results.length * sampleRate) / fps))
let stereo = false
let peak = 0
for (let i = 0; i < bytes.length; i += 4) {
  const l = bytes.readInt16LE(i)
  const r = bytes.readInt16LE(i + 2)
  if (l !== r) stereo = true
  peak = Math.max(peak, Math.abs(l), Math.abs(r))
}
assert.ok(stereo && peak > 32, 'Missing stereo game audio')

execFileSync(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    String(fps),
    '-start_number',
    '0',
    '-i',
    join(dir, '%04d.jpg'),
    '-f',
    's16le',
    '-ar',
    String(sampleRate),
    '-ac',
    '2',
    '-i',
    sound,
    '-t',
    String(seconds),
    '-vf',
    'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '19',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    output,
  ],
  { stdio: 'inherit' },
)

const probe = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', output])
const { streams } = JSON.parse(probe)
const video = streams.find((s) => s.codec_type === 'video')
const audio = streams.find((s) => s.codec_type === 'audio')
assert.equal(video.width, width)
assert.equal(video.height, Math.round((width * 9) / 16))
assert.equal(Number(video.nb_frames), results.length)
assert.equal(Number(audio.sample_rate), sampleRate)
assert.equal(Number(audio.channels), 2)
for (const stream of [video, audio]) assert.ok(Math.abs(Number(stream.duration) - seconds) < 0.002)
console.log(
  output,
  video.width + 'x' + video.height,
  video.nb_frames + ' frames',
  seconds + ' s',
  audio.sample_rate + ' Hz stereo',
)
