import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { spawnSync } from 'node:child_process'

const root = new URL('../../', import.meta.url)

// A page is a single TypeScript example split by prose. Exercise its public
// imports in a fresh process so pages cannot accidentally share variables.
export function runGuide(path, checks = '') {
  const markdown = readFileSync(new URL(path, root), 'utf8')
  const blocks = Array.from(markdown.matchAll(/```ts\r?\n([\s\S]*?)```/g), m => m[1])
  assert.ok(blocks.length, 'No TypeScript snippets in ' + path)
  const source = [
    'import assert from "node:assert/strict"',
    'const printedValues: unknown[] = []',
    'console.log = (...args) => { printedValues.push(args.length === 1 ? args[0] : args) }',
    ...blocks, checks,
    'process.stdout.write(JSON.stringify(printedValues))'
  ].join('\n')
  const run = spawnSync(process.execPath, ['--input-type=module'], {
    cwd: root, encoding: 'utf8', input: stripTypeScriptTypes(source)
  })
  assert.equal(run.status, 0, path + '\n' + run.stderr)
  return JSON.parse(run.stdout)
}
