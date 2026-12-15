import type { Interval } from './index.js'

type Run = Pick<Interval, 'lo' | 'hi'> & { winner: number | null }
const min = -2_147_483_648
const max = 2_147_483_647

// Keep the caller's spelling. Do not turn malformed names into a different symbol.
const keywords = new Set(`alignas alignof and and_eq asm auto bitand bitor bool break case
catch char char8_t char16_t char32_t class compl concept const consteval constexpr
constinit const_cast continue co_await co_return co_yield decltype default delete do
double dynamic_cast else enum explicit export extern false float for friend goto if
inline int long main mutable namespace new noexcept not not_eq nullptr operator or
or_eq private protected public register reinterpret_cast requires restrict return
short signed sizeof static static_assert static_cast struct switch template this
thread_local throw true try typedef typeid typename typeof typeof_unqual union
unsigned using virtual void volatile wchar_t while xor xor_eq`.split(/\s+/))
const stdintName = /^(?:u?int\w*_t|(?:U?INT\w*|SIZE|WCHAR|WINT|PTRDIFF|SIG_ATOMIC)_(?:MAX|MIN|C|WIDTH))$/

/**
 * Emit a C99/C++ header for a fixed schedule. The function takes an int32_t rate
 * and returns the original row index, or -1 outside the domain or in a null run.
 * Regenerate after replacing the rows. Use a name free of project macro collisions.
 */
export function emitC(intervals: readonly Run[] | null, name: string): string {
  if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(name) ||
      name.includes('__') || name.startsWith('TWIGJS_PLAN_') || keywords.has(name) || stdintName.test(name)) {
    throw new TypeError('Expected a non-reserved C function name')
  }
  if (!Array.isArray(intervals) || !intervals.length) throw new TypeError('Expected a nonempty schedule')

  const runs: { lo: number; winner: number }[] = []
  let last = 0
  for (let i = 0; i < intervals.length; i++) {
    const { lo, hi, winner } = intervals[i]
    if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < min || hi > max || lo > hi ||
        (i > 0 && lo !== last + 1)) {
      throw new RangeError('Expected contiguous, ascending int32_t intervals')
    }
    if (winner !== null && (!Number.isInteger(winner) || winner < 0 || winner > max)) {
      throw new RangeError('Expected a nonnegative int32_t winner or null')
    }
    const index = winner ?? -1
    if (!runs.length || runs[runs.length - 1].winner !== index) runs.push({ lo, winner: index })
    last = hi
  }

  const guard = 'TWIGJS_PLAN_' + name
  const lines = [
    '#ifndef ' + guard, '#define ' + guard, '#include <stdint.h>', '',
    'static inline int32_t ' + name + '(int32_t rate) {'
  ]
  const outside: string[] = []
  if (runs[0].lo > min) outside.push('rate < ' + runs[0].lo)
  if (last < max) outside.push('rate > ' + last)
  if (outside.length) lines.push('  if (' + outside.join(' || ') + ') return -1;')
  else if (runs.length === 1) lines.push('  (void)rate;')

  // Split on the first rate of the right half. The left half always returns.
  // No recursive calls, table or arithmetic on the input in the generated code.
  function write(begin: number, end: number, indent: string) {
    if (end === begin + 1) {
      lines.push(indent + 'return ' + runs[begin].winner + ';')
      return
    }
    const mid = Math.floor((begin + end) / 2)
    const branch = indent + 'if (rate < ' + runs[mid].lo + ')'
    if (mid === begin + 1) {
      lines.push(branch + ' return ' + runs[begin].winner + ';')
    } else {
      lines.push(branch + ' {')
      write(begin, mid, indent + '  ')
      lines.push(indent + '}')
    }
    write(mid, end, indent)
  }
  write(0, runs.length, '  ')
  lines.push('}', '', '#endif', '')
  return lines.join('\n')
}
