// Run test-capture.mjs on unmodified main and on this branch using the
// same browser. Keep raw samples so that slow individual views are visible.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const [base = 'shots/baseline', after = 'shots/after'] = process.argv.slice(2)
const load = (dir) => JSON.parse(readFileSync(dir + '/metrics.json', 'utf8'))
const original = load(base)
const current = load(after)
assert.ok(original.environment?.renderer)
assert.deepEqual(original.environment, current.environment)
assert.equal(original.width, current.width)
assert.equal(original.results.length, 21)
assert.equal(current.results.length, original.results.length)
for (const [i, sample] of original.results.entries()) {
  const next = current.results[i]
  assert.equal(sample.name, next.name)
  assert.equal(sample.fov, next.fov)
  assert.ok(sample.ms > 0 && next.ms > 0)
  assert.equal(sample.orientation.length, 4)
  // q and -q describe the same orientation. Bound angular separation
  // even for views straddling the wrap at pi.
  const dot = sample.orientation.reduce((n, q, j) => n + q * next.orientation[j], 0)
  assert.ok(Math.abs(1 - Math.abs(dot)) < 1e-10, 'Camera rotated at ' + sample.name)
  for (const [axis, value] of sample.at.entries()) assert.ok(Math.abs(next.at[axis] - value) < 0.0001)
}

const labels = {
  street: '老街開場',
  records: '唱片行玻璃',
  threshold: '唱片行門檻',
  counter: '櫃檯回望',
  east: '東區住宅',
  west: '西區夜市',
  boulevard: '公車道',
}
const median = (items) => {
  const values = [...items].sort((a, b) => a - b)
  const m = Math.floor(items.length / 2)
  return (values[m] + values[items.length - 1 - m]) / 2
}
function compare(key) {
  const numbers = (metric) =>
    [original, current].map((d) =>
      median(d.results.filter((r) => r.name.startsWith(key) && !r.name.endsWith('0')).map((r) => r[metric])),
    )
  const join = (pair) => pair.map(Math.round).join(' → ')
  const ms = numbers('ms')
  const delta = 100 * (ms[1] / ms[0] - 1)
  const stats = [
    labels[key] || '全部樣本',
    join(ms),
    delta.toFixed(1) + '%',
    join(numbers('calls')),
    join(numbers('triangles')),
  ]
  console.log('| ' + stats.join(' | ') + ' |')
}
assert.deepEqual(
  original.results.map((r) => r.name),
  [0, 1, 2].flatMap((i) => Object.keys(labels).map((k) => k + i)),
)
console.log('| 機位 | 每幀毫秒 | 時間變化 | 繪製呼叫 | 三角形 |')
console.log('| --- | ---: | ---: | ---: | ---: |')
for (const key of Object.keys(labels)) compare(key)
compare('')
