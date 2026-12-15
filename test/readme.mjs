import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { spawnSync } from 'node:child_process'

test('the README examples produce the published schedules and counterexample', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const snippets = Array.from(readme.matchAll(/```ts\n([\s\S]*?)```/g), m => m[1])
  // Run the snippets in order, importing the same package the reader imports.
  const source = [
    'const results: unknown[] = []',
    'console.log = (value) => { results.push(value) }',
    ...snippets,
    'process.stdout.write(JSON.stringify(results))'
  ].join('\n')
  const run = spawnSync(process.execPath, ['--input-type=module'], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8', input: stripTypeScriptTypes(source)
  })
  assert.equal(run.status, 0, run.stderr)
  assert.deepEqual(JSON.parse(run.stdout), [
    [{ winner: 0, lo: 1, hi: 16 }, { winner: 1, lo: 17, hi: 128 }],
    1, 0, { rate: 37, winner: 1 }, 0,
    true, { inputs: { network: 29, queue: 11 }, winner: 1 }
  ])
})
