# Jev and TwigJS answer different questions

A parcel has just missed a scan. Should we pay $15 for a manual review?

[TypeSafe AI's Jev](https://docs.typesafe.ai/introduction) can read the shipment state and answer a typed question such as “Which outcome is most likely?” Its Choice response includes a probability distribution. TwigJS takes the numbers you decide to use and a table of what each action costs. It can tell you **which action costs less and how much the numbers must move to reverse it**.

## 1. Keep the distribution

Try `node examples/jev-choice.mjs` after [setup](../README.md#quick-start). It runs offline. We use the two distributions in [TypeSafe's confidence example](https://docs.typesafe.ai/confidence) and give the outcomes names.

| Example | On time | Late | Lost | Top outcome | Choice confidence |
| --- | ---: | ---: | ---: | --- | ---: |
| A | 60% | 30% | 10% | On time | 0.40 |
| B | 60% | 20% | 20% | On time | 0.40 |

Choice confidence measures how far the top probability sits above an even split. Here `(0.6 − 1/3) / (1 − 1/3) = 0.4`. It can't tell you which parcel is more expensive to lose.

## 2. Write down the consequences

Suppose a lost parcel costs $100 and a review prevents that loss completely. Give late delivery no penalty for now. Costs are in whole dollars.

```ts
import { compileExpectedLoss } from '@twigjs/decision'

const actions = [
  { name: 'Ship', losses: [0, 0, 100], slope: 0 },
  { name: 'Review', losses: [0, 0, 0], slope: 1 }
]
for (const weights of [[6000, 3000, 1000], [6000, 2000, 2000]]) {
  const plan = compileExpectedLoss(actions, weights, [0, 100])
  const answer = plan.explain(15)
  console.log(actions[answer.winner].name, answer.counterexample?.moves)
}
```

Shipping costs $10 on average in A. Ship. It costs $20 in B. Pay for review. The model's most likely outcome is the same in both cases.

## 3. Ask what would change your mind

In A, the lost probability must rise from 10% to 15.01% to justify review. That's 501 units out of 10,000. In B, a decrease to 15% is enough to ship. The first row wins the tie, so the threshold is 500 units.

Try changing the review row to `[0, 0, 30]` if a review leaves $30 of loss in the last outcome. At a 20% loss probability, reviewing now costs $21 on average. Shipping wins again.

These are invented costs. We didn't call Jev or evaluate its accuracy. A model score needs validation against observed frequencies before you treat it as an event probability. Keep the outcome order explicit. If you round a distribution to counts, preserve the total and account for rounding in the [error budget](expected.md). TypeSafe also describes [keeping policy in application code](https://typesafe.ai/blog/dont-call-it-a-decision-model).

## When you already know the counts

In the [robot shuttle replay](shuttle.md), the weights are actual counts of simulated job sets. No model is needed. Run `node examples/shuttle-mixture.mjs`. The script reads the 240 Hz fixture and checks all 101 mixes against direct timing.

With 60 heavy sets and 40 light sets, gain 120 gives the shortest recorded total. Replace five heavy sets with light ones and it still wins. Replace six and gain 100 wins. At 47 heavy sets gain 90 wins, but changing even one set can cost it first place. This says nothing about [overshoot](robotics.md#overshoot).

[Worked put example](expected.md) · [Other applications](applications.md)
