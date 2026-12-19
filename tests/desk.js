import { strict as assert } from 'node:assert'
import sharp from 'sharp'
import { locate } from '../src/regions.js'
import { deskScenes } from './desk-scenes.js'
import { deskScenes as auditScenes } from './desk-audit.js'
import { scoreFrame } from './seg-metrics.js'

// Only one-to-one clean matches count. Additions, missing cards and crops
// spanning the gap between the card and a prop all fail the scene.
for (const [group, render] of [
  ['development', deskScenes],
  ['independent', auditScenes],
]) {
  const frames = await render()
  for (const live of [false, true]) {
    const counts = [0, 0, 0],
      misses = []
    for (const frame of frames) {
      const input = sharp(frame.bytes)
      if (live) input.resize({ width: 550, height: 550, fit: 'inside', withoutEnlargement: true })
      const { info, data } = await input.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const quads = locate({ ...info, data }, null, live).map((q) =>
        q.map((p) => ({
          x: (p.x * frame.width) / info.width,
          y: (p.y * frame.height) / info.height,
        })),
      )
      const { exact, best } = scoreFrame(frame, quads).edges
      if (exact) counts[Math.min(2, frame.truth.length)]++
      else misses.push(frame.key)
      if (frame.key === 'desk-single-01') {
        assert.equal(quads.length, 1)
        assert.ok(best[0] > 0.9, `Remote or tabletop included: IoU ${best[0]}`)
      }
    }
    console.log(group, live ? 'camera' : 'photo', {
      empty: counts[0],
      single: counts[1],
      multiple: counts[2],
      misses,
    })
    const minimum = group === 'development' ? [5, 18, 2] : [6, 17, 5]
    counts.forEach((n, i) => assert.ok(n >= minimum[i]))
  }
}
