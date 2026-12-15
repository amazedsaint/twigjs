import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'

// Each example checks its full input space before printing. Keep a few user-
// facing results pinned here so a changed fixture prompts a documentation review.
const cases = {
  quant: ['Checked all 1,501 invoice fees.', 'Fee 2 through 3 → Reduce', 'Fee 4 through 15 → Hold',
    '248 observed moves, 9 hull vertices.', 'Worst gap at $25 per lot: 1730 dollars on 2025-08-01',
    '251 1500 No eligible hedge', 'Next-day regret exceeded the training maximum on 4 days.',
    'Wing prices alone select cash.', 'Shares hold from 119 cents.', 'Checked 804201 spot and fee combinations.',
    'All 51 fees matched exhaustive pricing.', 'Whole path unchanged from 7 to 30',
    '3 dates retained. Minimum proved? true', 'Checked 13509 hedge and fee combinations.',
    '6 dates preserved all 511 menus at 1501 fees.',
    'earlier score: 3966 of 4235', 'Disagreements by layer: 4402, 1800, 774, 304'],
  hardware: ['16-byte packets at 840 µs: 4 frames', '20-byte packets at 840 µs: 3 frames',
    '10 readings: packed 7+3 in 474 µs', '11 readings miss the deadline',
    '1024x768 changed from x925 to mapped', 'p50 10/11 resolutions kept the same winner',
    'Fastest on 594/704 individual frames. Always X925: 584', 'p90 11/11 resolutions kept the same winner',
    'static inline int32_t wrist_frames(int32_t rate)'],
  biology: ['Checked 14399 points', '6 hours, weight 3–12: Reeds + Fen', '5 hours, weight 1–3: Lake + Hill'],
  robotics: ['Both engines agree on 403 of 404 choices.', '367 PhysX choices hold',
    'Its peak sampled overshoot is 34.607 mm.', '10 mm limit: 0–40 heavy sets → 110, 41–100 heavy sets → 120',
    '0–43 → 110, 44–100 → 120', '404 workloads checked. 12 had no gain that won in every run.',
    '60 heavy sets → gain 120 · survives 5 swaps', 'East 51 s', 'West 50 s', 'Extra travel for the shift: 92 m'],
  simulations: ['11–40 seeks: Save every 60 frames.', '41–240 seeks: Save every 30 frames.',
    'Cart due at 27 s. Labels run out at 26 s.',
    'Checked 15625 energy differences across 1000000 spin configurations.'],
  web: ['The index wins from filter 6.', 'The index wins from filter 5.',
    '37 changes. Patch 920 B, snapshot 920 B. Send snapshot.'],
  business: ['0–40%: order 48', '41–60%: order 60', '61–100%: order 72',
    'Ship 4 from the store and 6 from the depot for $61.80',
    'confidence 0.40 → Ship · first reversal at 501', 'confidence 0.40 → Review · first reversal at 500']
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
