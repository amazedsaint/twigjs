import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'

// Each example checks its full input space before printing. Keep a few user-
// facing results pinned here so a changed fixture prompts a documentation review.
const cases = {
  biology: ['Checked 14399 points', '6 hours, weight 3–12: Reeds + Fen', '5 hours, weight 1–3: Lake + Hill'],
  robotics: ['Both engines agree on 403 of 404 choices.', '367 PhysX choices hold',
    'Its peak sampled overshoot is 34.607 mm.', '10 mm limit: 0–40 heavy sets → 110, 41–100 heavy sets → 120',
    'East 51 s', 'West 50 s', 'Extra travel for the shift: 92 m'],
  simulations: ['11–40 seeks: Save every 60 frames.', '41–240 seeks: Save every 30 frames.',
    'Cart due at 27 s. Labels run out at 26 s.'],
  web: ['The index wins from filter 6.', 'The index wins from filter 5.',
    '37 changes. Patch 920 B, snapshot 920 B. Send snapshot.'],
  business: ['0–40%: order 48', '41–60%: order 60', '61–100%: order 72',
    'Ship 4 from the store and 6 from the depot for $61.80']
}

for (const [topic, lines] of Object.entries(cases)) {
  test('checked examples for ' + topic, () => {
    const result = spawnSync(process.execPath, ['scripts/examples.mjs', '--cases', topic], {
      cwd: new URL('../', import.meta.url), encoding: 'utf8'
    })
    assert.equal(result.status, 0, result.stderr)
    for (const text of lines) assert.ok(result.stdout.includes(text), 'Expected ' + text)
  })
}
