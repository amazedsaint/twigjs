import { readdirSync } from 'node:fs'
for (const file of readdirSync(new URL('../examples/', import.meta.url)).sort()) {
  if (!file.endsWith('.ts')) continue
  console.log('\n' + file)
  await import('../examples/' + file)
}
