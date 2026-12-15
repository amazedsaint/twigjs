// Run after building. Independent stress checks deliberately stay out of
// the fast test suite. Fail immediately on the first mismatch.
import selector from './audit/selector.mjs'
import vector from './audit/vector.mjs'
import quant from './audit/quant.mjs'
import radius from './audit/radius.mjs'

console.log(JSON.stringify({ node: process.version, arch: process.arch, selector, vector, quant, radius }, null, 2))
