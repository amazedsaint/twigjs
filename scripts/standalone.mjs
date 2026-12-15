// Build the offline distribution from the pinned ESM parser used by the SDK.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
const path='dist/discover.js'
const js=readFileSync(path,'utf8')
if (!js.match(/from ["']acorn["']/)) throw Error('Run tsc first. Expected a single Acorn import.')
copyFileSync('node_modules/acorn/dist/acorn.mjs','dist/acorn.mjs')
copyFileSync('node_modules/acorn/LICENSE','dist/ACORN-LICENSE.txt')
writeFileSync(path,js.replace(/from ["']acorn["']/,'from "./acorn.mjs"'))
