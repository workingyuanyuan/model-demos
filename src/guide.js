import { asset } from './assets'

export function guide() {
  const $ = (s) => document.querySelector(s)
  const bar = $('#guide'),
    ring = $('#focus'),
    album = $('#album')
  const hints = $('#hints'),
    shoot = $('#shoot')
  let previous,
    hideAt = 0
  const coarse = matchMedia('(pointer:coarse)').matches
  function print(name, image) {
    const sheet = document.createElement('div')
    const photo = image || new Image()
    if (!image) photo.src = asset('film/' + name + '.webp')
    else sheet.className = 'developed'
    sheet.append(photo)
    bar.append(sheet)
    return sheet
  }
  function display(story) {
    bar.replaceChildren()
    if (story.phase === 'sleeve') print('sleeve')
    if (story.phase === 'street') print('shop')
    if (story.phase === 'workshop') print('bench')
    if (story.phase === 'wound') print('clock')
    if (story.phase === 'collection') for (const image of story.prints) print('', image)
    if (story.phase === 'invert')
      for (const [i, taken] of story.taken.entries()) {
        if (taken) print('', story.prints[i]).className = 'negative'
      }
    if (story.phase === 'hunt') {
      for (const [i, subject] of ['shrine', 'stage', 'wheel'].entries()) {
        const card = print(subject)
        if (story.taken[i]) card.className = 'developed'
      }
      if (story.count) {
        const fragment = print('hint')
        fragment.className = 'fragment'
        fragment.style.setProperty('--reveal', (100 * story.count) / 3 + '%')
      }
    }
    if (story.phase === 'mirror') print('hint')
  }
  return (p, story, double) => {
    const { phase, count } = story
    const { aimed, progress } = double?.aimed ? double : story
    const playing =
      p.started &&
      !['closing', 'sealed', 'collected', 'opening', 'striking', 'unbound', 'watched'].includes(phase)
    const key = playing && phase + count
    if (key !== previous) {
      previous = key
      p.review = false
      hideAt = performance.now() + (phase === 'hunt' ? 5500 : 3900)
      if (!playing || ['street', 'workshop', 'wound', 'collection', 'invert'].includes(phase)) hideAt = 0
      if (playing) display(story)
    }
    if (aimed) hideAt = 0
    // The last copy lives on its own sheet. Keep the original clues,
    // counters and automatic reveals independent of the new exposure.
    const canReview = double?.copies > 0 && (playing || phase === 'watched' || phase === 'collected')
    if (double?.copies) {
      const photo = double.latest
      if (!photo.isConnected) {
        photo.id = 'contact'
        photo.setAttribute('aria-label', '雨音写真機店的最後一張相片')
        document.body.append(photo)
      }
      photo.hidden = !(canReview && p.review)
    }
    album.hidden = !playing && !canReview
    shoot.hidden = !playing && !double?.aimed
    bar.hidden = !playing || !(p.review || (hints.checked && performance.now() < hideAt))
    bar.classList.toggle('raised', !!p.review)
    album.setAttribute('aria-pressed', String(!!p.review))
    ring.hidden = p.review || (!playing && !double?.aimed) || !aimed || !hints.checked
    if (!ring.hidden) {
      ring.classList.toggle('ready', progress >= 1)
      ring.style.setProperty('--size', 9 - 3 * progress + 'px')
      ring.textContent = coarse ? '' : 'E'
    }
  }
}
