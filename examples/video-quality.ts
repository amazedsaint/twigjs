import { compileScore } from '../dist/index.js'

// An editor is choosing a preview of the same clip. The quality points
// are made up for this example. The penalty is points per downloaded MB.
const previews = [
  { name: 'Full', quality: 960, mb: 40 },
  { name: 'Compact', quality: 900, mb: 20 },
  { name: 'Tiny', quality: 780, mb: 8 }
]

const preview = compileScore(
  (clip: typeof previews[number], penalty: number) => clip.quality - clip.mb * penalty,
  [previews], 6, { kind: 'max', domain: [0, 50] }
)

const { winner, below, above } = preview.explain(0)
if (winner !== 1 || below?.rate !== 3 || above?.rate !== 11) {
  throw Error('Unexpected quality trade-off')
}

console.log('At 6 points per MB choose', previews[winner].name)
for (const alternative of [below, above]) {
  console.log('At', alternative.rate, 'points per MB choose', previews[alternative.winner].name)
}
