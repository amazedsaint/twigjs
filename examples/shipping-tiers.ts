import { compileScore } from '../dist/index.js'

type Service = { name: string, base: number, perKg: number }
const postage = (s: Service, kg: number) => s.base + s.perKg * kg

// Prices in cents. The courier adds a handling fee above 5 kg.
// Give each side of the discontinuity its own valid weight range.
const small = [
  { name: 'Courier', base: 300, perKg: 70 },
  { name: 'Parcel post', base: 500, perKg: 40 }
]
const large = [{ ...small[0], base: 650 }, small[1]]
const light = compileScore(postage, [small], 1, { domain: [1, 5] })
const heavy = compileScore(postage, [large], 6, { domain: [6, 25] })

function quote(kg: number) {
  const plans = kg <= 5 ? small : large
  const selector = kg <= 5 ? light : heavy
  selector.setRate(kg)
  const service = plans[selector.winner(0)]
  // The service may stay the same while the amount changes.
  return { service: service.name, cents: postage(service, kg) }
}

if (light.explain(0).hi !== 5 || quote(5).cents !== 650 || quote(6).cents !== 740) {
  throw Error('Unexpected tariff at the weight boundary')
}
for (const kg of [4, 5, 6, 7]) console.log(kg, 'kg', quote(kg))
