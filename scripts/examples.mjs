import { readdirSync } from 'node:fs'
for (const file of readdirSync(new URL('../examples/', import.meta.url)).sort()) {
  if (!file.endsWith('.ts') && !file.endsWith('.mjs')) continue
  console.log('\n' + file)
  await import('../examples/' + file)
}
