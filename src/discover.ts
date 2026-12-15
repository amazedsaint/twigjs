import { parse } from "acorn";

export type Expr =
  | { op: "const"; value: number }
  | { op: "field"; name: string }
  | { op: "rate" }
  | { op: "axis"; name: string }
  | { op: "+" | "-" | "*"; left: Expr; right: Expr };

type Kind = "min" | "max";
export type Discovery =
  | { kind: Kind; fields: string[]; expr: Expr }
  | { kind: "unsupported"; reason: string };

// Acorn's ESTree types have varied across 8.x. Keep the dynamic surface local
// to this reader. Every accepted shape is explicitly checked before lowering.
type Ast = { type: string; [key: string]: any };
type Row = "candidate" | "winner";
interface Value { expr: Expr; row?: Row; rate: boolean; size: number }
interface Scope {
  names: Set<string>;
  rate: string;
  vector?: boolean;
  rows?: string;
  records: Map<string, Row>;
  indexes: Map<string, Row>;
  aliases: Map<string, Value>;
  unused: Set<string>;
  helper?: { name: string; value: Value };
  initial?: boolean;
}

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error(reason);
}
function isId(n: Ast, name: string | undefined): boolean {
  return n?.type === "Identifier" && n.name === name;
}
function bind(n: Ast, names: Set<string>): string {
  check(n?.type === "Identifier" && !names.has(n.name), "expected a fresh simple name");
  names.add(n.name);
  return n.name;
}
function number(n: Ast, value: number): boolean {
  return n?.type === "Literal" && n.value === value;
}
function property(n: Ast, obj: string, key: string): boolean {
  return n?.type === "MemberExpression" && !n.computed && !n.optional &&
    isId(n.object, obj) && isId(n.property, key);
}
function record(n: Ast, s: Scope): Row {
  if (n.type === "Identifier") {
    const role = s.records.get(n.name);
    check(role, "unknown row");
    return role;
  }
  check(n.type === "MemberExpression" && n.computed && !n.optional &&
    isId(n.object, s.rows), "expected rows[index]");
  if (s.initial && number(n.property, 0)) return "winner";
  const role = n.property.type === "Identifier" ? s.indexes.get(n.property.name) : undefined;
  check(role, "unknown row index");
  return role;
}

// Row provenance must survive substitution. Erasing it too early could accept
// a comparison of two different rows' fields as an independent score.
function lower(n: Ast, s: Scope): Value {
  if (n.type === "Identifier") {
    if (!s.vector && n.name === s.rate) return { expr: { op: "rate" }, rate: true, size: 1 };
    const v = s.aliases.get(n.name);
    check(v, "free name or unsupported variable");
    s.unused.delete(n.name);
    return v;
  }
  if (n.type === "Literal") {
    check(Number.isSafeInteger(n.value), "expected an integer literal");
    return { expr: { op: "const", value: n.value }, rate: false, size: 1 };
  }
  if (n.type === "MemberExpression" && !n.computed && !n.optional &&
      n.property.type === "Identifier") {
    if (s.vector && isId(n.object, s.rate)) {
      return {expr:{op:"axis",name:n.property.name}, rate:true, size:1};
    }
    const row = record(n.object, s);
    return { expr: { op: "field", name: n.property.name }, row, rate: false, size: 1 };
  }
  if (n.type === "CallExpression" && s.helper && isId(n.callee, s.helper.name) &&
      !n.optional && n.arguments.length === 1) {
    const row = record(n.arguments[0], s);
    return { ...s.helper.value, row };
  }
  if (n.type === "UnaryExpression" && n.operator === "-") {
    const v = lower(n.argument, s);
    check(v.size + 2 <= 1024, "expanded score too large");
    return { ...v, expr: { op: "-", left: { op: "const", value: 0 }, right: v.expr }, size: v.size + 2 };
  }
  check(n.type === "BinaryExpression" &&
    (n.operator === "+" || n.operator === "-" || n.operator === "*"),
    "unsupported score syntax");
  const a = lower(n.left, s), b = lower(n.right, s);
  check(!a.row || !b.row || a.row === b.row, "mixed row references");
  check(n.operator !== "*" || !a.rate || !b.rate, "nonlinear in the rate");
  const size = a.size + b.size + 1;
  check(size <= 1024, "expanded score too large");
  const row = a.row ?? b.row;
  return {
    expr: { op: n.operator, left: a.expr, right: b.expr },
    ...(row && { row }), rate: a.rate || b.rate, size
  };
}
function declaration(n: Ast, kind: string, s: Scope): [string, Ast] {
  check(n?.type === "VariableDeclaration" && n.kind === kind &&
        n.declarations.length === 1 && n.declarations[0].init, "unexpected declaration");
  const d = n.declarations[0];
  return [bind(d.id, s.names), d.init];
}
function aliases(stmts: Ast[], s: Scope): void {
  for (const stmt of stmts) {
    const [id, rhs] = declaration(stmt, "const", s);
    s.aliases.set(id, lower(rhs, s));
    s.unused.add(id);
  }
}
function returned(n: Ast): Ast {
  check(n?.type === "ReturnStatement" && n.argument, "expected return");
  return n.argument;
}
function result(n: Ast, s: Scope): Ast {
  if (n.type !== "BlockStatement") return n;
  aliases(n.body.slice(0, -1), s);
  return returned(n.body.at(-1));
}
function score(n: Ast, s: Scope): Value {
  const v = lower(result(n, s), s);
  check(!s.unused.size, "unused score computation");
  check(v.row === "candidate", "score must depend on a row");
  return v;
}
function emit(kind: Kind, v: Value): Discovery {
  const fields = new Set<string>();
  function visit(e: Expr): void {
    if (e.op === "field") fields.add(e.name);
    if ("left" in e) { visit(e.left); visit(e.right); }
  }
  visit(v.expr);
  return { kind, fields: [...fields], expr: v.expr };
}
function equal(a: Value, b: Value): boolean {
  return JSON.stringify(a.expr) === JSON.stringify(b.expr);
}
function compare(n: Ast, s: Scope): { kind: Kind; candidate: Value } {
  check(n.type === "BinaryExpression" && (n.operator === "<" || n.operator === ">"),
    "require strict < or >, with first-index ties");
  const a = lower(n.left, s), b = lower(n.right, s);
  check(a.row && b.row && a.row !== b.row && equal(a, b),
    "candidate and incumbent must use the same score");
  const left = a.row === "candidate";
  return { kind: left === (n.operator === "<") ? "min" : "max", candidate: left ? a : b };
}
function reduction(n: Ast, s: Scope): Discovery {
  check(n.type === "CallExpression" && !n.optional && property(n.callee, s.rows!, "reduce") &&
    n.arguments.length === 2 && number(n.arguments[1], 0), "expected index reduction seeded with zero");
  const f = n.arguments[0];
  check(f.type === "ArrowFunctionExpression" && !f.async && f.params.length === 3,
    "expected synchronous (winner, row, index) reducer");
  const best = bind(f.params[0], s.names);
  const row = bind(f.params[1], s.names);
  const i = bind(f.params[2], s.names);
  s.indexes.set(best, "winner");
  s.indexes.set(i, "candidate");
  s.records.set(row, "candidate");
  const choice = result(f.body, s);
  check(choice.type === "ConditionalExpression" && isId(choice.consequent, i) &&
    isId(choice.alternate, best), "reducer must return the winning index");
  const { kind, candidate } = compare(choice.test, s);
  check(!s.unused.size, "unused score computation");
  return emit(kind, candidate);
}
function block(n: Ast): Ast[] {
  return n.type === "BlockStatement" ? n.body : [n];
}
function loop(stmts: Ast[], s: Scope): Discovery {
  check(stmts.length === 3 || stmts.length === 4, "unexpected loop layout");
  const [best, zero] = declaration(stmts[0]!, "let", s);
  check(number(zero, 0) && isId(returned(stmts.at(-1)!), best),
    "expected index initialized to zero and returned unchanged after loop");
  s.indexes.set(best, "winner");
  let cache: string | undefined;
  let seed: Value | undefined;
  if (stmts.length === 4) {
    const [name, init] = declaration(stmts[1]!, "let", s);
    seed = lower(init, { ...s, initial: true });
    check(seed.row === "winner", "score cache must start with the first row");
    cache = name;
    s.aliases.set(name, seed);
  }

  const f = stmts.at(-2)!;
  check(f.type === "ForStatement" && f.init && f.test && f.update, "expected for loop");
  const [i, one] = declaration(f.init, "let", s);
  check(number(one, 1) && f.test.type === "BinaryExpression" && f.test.operator === "<" &&
    isId(f.test.left, i) && property(f.test.right, s.rows!, "length"), "expected 1..rows.length-1");
  const u = f.update;
  check((u.type === "UpdateExpression" && u.operator === "++" && isId(u.argument, i)) ||
    (u.type === "AssignmentExpression" && u.operator === "+=" &&
      isId(u.left, i) && number(u.right, 1)), "expected unit increment");
  s.indexes.set(i, "candidate");
  const body = block(f.body);
  aliases(body.slice(0, -1), s);
  const branch = body.at(-1);
  check(branch?.type === "IfStatement" && !branch.alternate, "expected single conditional");
  const { kind, candidate } = compare(branch.test, s);
  check(!seed || equal(seed, candidate), "wrong initial cached score");
  let indexSet = false, scoreSet = false;
  for (const stmt of block(branch.consequent)) {
    const e = stmt.expression;
    check(stmt.type === "ExpressionStatement" && e.type === "AssignmentExpression" &&
      e.operator === "=", "unexpected branch statement");
    if (isId(e.left, best) && !indexSet && isId(e.right, i)) {
      indexSet = true;
      // After best = i, a fresh rows[best] read sees the candidate. Aliases
      // evaluated before the branch still refer to the previous winner.
      s.indexes.set(best, "candidate");
    } else if (cache && isId(e.left, cache) && !scoreSet) {
      const update = lower(e.right, s);
      check(update.row === "candidate" && equal(candidate, update), "wrong cached score update");
      scoreSet = true;
    } else throw new Error("unexpected assignment");
  }
  check(indexSet && scoreSet === (cache !== undefined), "missing winner update");
  check(!s.unused.size, "unused score computation");
  return emit(kind, candidate);
}

function recognize(fn: Function, kind?: Kind, vector = false): Discovery {
  try {
    const source = Function.prototype.toString.call(fn);
    check(source.length <= 65536, "function too large");
    const program = parse("(" + source + "\n)", { ecmaVersion: "latest", sourceType: "module" });
    const stmt = program.body[0] as Ast;
    check(program.body.length === 1 && stmt?.type === "ExpressionStatement", "expected a function");
    const f = stmt.expression;
    check((f.type === "FunctionExpression" || f.type === "ArrowFunctionExpression") &&
      !f.async && !f.generator && f.params.length === 2, "expected a synchronous two-argument function");
    const names = new Set<string>();
    const first = bind(f.params[0], names), rate = bind(f.params[1], names);
    const s: Scope = { names, rate, vector, records: new Map(), indexes: new Map(), aliases: new Map(), unused: new Set() };
    if (kind !== undefined) {
      check(kind === "min" || kind === "max", "invalid direction");
      s.records.set(first, "candidate");
      return emit(kind, score(f.body, s));
    }
    s.rows = first;
    if (f.body.type !== "BlockStatement") return reduction(f.body, s);
    const stmts: Ast[] = [...f.body.body];
    if (stmts[0]?.kind === "const") {
      const [name, h] = declaration(stmts.shift()!, "const", s);
      check(h.type === "ArrowFunctionExpression" && !h.async && h.params.length === 1,
        "expected a local scoring arrow");
      const local = new Set(names);
      const row = bind(h.params[0], local);
      const value = score(h.body, {
        names: local, rate, records: new Map([[row, "candidate"]]), indexes: new Map(), aliases: new Map(), unused: new Set()
      });
      s.helper = { name, value };
    }
    return stmts.length === 1 ? reduction(returned(stmts[0]!), s) : loop(stmts, s);
  } catch (error) {
    return { kind: "unsupported", reason: error instanceof Error ? error.message : "parse failure" };
  }
}

/** Recognize an ordinary (rows, rate) => firstWinningIndex function. */
export function discover(fn: Function): Discovery {
  return recognize(fn);
}

/** Recognize (row, rate) => numericScore given the caller's optimization objective. */
export function discoverScore(fn: Function, kind: Kind): Discovery {
  if (kind !== "min" && kind !== "max") return { kind: "unsupported", reason: "invalid direction" };
  return recognize(fn, kind);
}

/** Named integer axes in a score function, for example (r, p) => r.fee + r.km * p.fuel. */
export function discoverVectorScore(fn: Function, kind: Kind): Discovery {
  if (kind !== "min" && kind !== "max") return {kind:"unsupported", reason:"invalid direction"};
  return recognize(fn, kind, true);
}
