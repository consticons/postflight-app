/* Postflight core, reference version. No dependencies, runs in Node 20+ and in the browser.
   It proves the five promises of the website: record, connect, find, rewind, run again.
   Not production code: everything lives in memory and steps run one after the other. */

const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
export const canonical = v => JSON.stringify(sorted(v));
export async function sha(v) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(typeof v === 'string' ? v : canonical(v)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export class Postflight {
  constructor() {
    this.log = [];                 // append only, every entry carries the hash of the one before
    this.blobs = new Map();        // hash -> content. Same content is stored once
    this.defs = new Map();         // step id -> how to run and how to check it
    this.branches = new Map([['main', new Map()]]);   // branch -> (step id -> log entry that currently counts)
  }

  /* ---------- 1. Record ---------- */
  async append(entry) {
    const prev = this.log.at(-1)?.hash ?? '0', body = { seq: this.log.length, ...entry, prev };
    const e = Object.freeze({ ...body, hash: await sha(body) });
    this.log.push(e); return e;
  }
  async put(content) { const h = await sha(content); if (!this.blobs.has(h)) this.blobs.set(h, content); return h; }

  /* def: {id, agent, reads:[step ids], run(inputs) -> output, check?(inputs, output) -> {ok, why}, external?, human?} */
  async step(def, branch = 'main') {
    this.defs.set(def.id, def);
    return this.execute(def, branch, def.run);
  }
  async execute(def, branch, run, note) {
    const head = this.branches.get(branch), reads = def.reads.map(id => {
      const e = head.get(id); if (!e) throw new Error(`${def.id} reads ${id}, which has no result on ${branch}`);
      return { step: id, seq: e.seq, out: e.out };
    });
    const inputs = Object.fromEntries(reads.map(r => [r.step, this.blobs.get(r.out)]));
    const out = await this.put(await run(structuredClone(inputs)));
    const e = await this.append({ type: 'step', step: def.id, agent: def.agent, branch, reads, out, external: !!def.external, ...(note ? { note } : {}) });
    head.set(def.id, e); return e;
  }
  output(id, branch = 'main') { const e = this.branches.get(branch).get(id); return e && this.blobs.get(e.out); }
  /* true if nobody changed an entry or a stored result afterwards */
  async verify() {
    let prev = '0';
    for (const { hash, ...body } of this.log) { if (body.prev !== prev || await sha(body) !== hash) return false; prev = hash; }
    for (const [h, c] of this.blobs) if (await sha(c) !== h) return false;
    return true;
  }

  /* ---------- 2. Connect: the graph comes from what each step really read ---------- */
  parents(id, branch = 'main') { return this.branches.get(branch).get(id)?.reads.map(r => r.step) ?? []; }
  children(id, branch = 'main') { return [...this.branches.get(branch).values()].filter(e => e.reads.some(r => r.step === id)).map(e => e.step); }
  walk(id, next) { const seen = new Set(), todo = [id]; while (todo.length) for (const n of next(todo.pop())) if (!seen.has(n)) { seen.add(n); todo.push(n); } return seen; }
  ancestors(id, branch = 'main') { return this.walk(id, n => this.parents(n, branch)); }
  descendants(id, branch = 'main') { return this.walk(id, n => this.children(n, branch)); }
  ordered(ids, branch = 'main') { const h = this.branches.get(branch); return [...ids].sort((a, b) => h.get(a).seq - h.get(b).seq); }

  /* ---------- 3. Find: check every step against its own inputs, not against the truth ---------- */
  async find(id, branch = 'main') {
    const head = this.branches.get(branch), suspects = this.ordered([...this.ancestors(id, branch), id], branch), wrong = [], cleared = [], unsure = [];
    for (const s of suspects) {
      const e = head.get(s), def = this.defs.get(s);
      if (!def?.check) { unsure.push({ step: s, why: 'no check for this step' }); continue; }
      const inputs = Object.fromEntries(e.reads.map(r => [r.step, this.blobs.get(r.out)])), v = await def.check(inputs, this.blobs.get(e.out));
      (v.ok === true ? cleared : v.ok === false ? wrong : unsure).push({ step: s, why: v.why ?? '' });
    }
    // a wrong step with another wrong step before it is not the first one
    const bad = new Set(wrong.map(w => w.step)), first = wrong.filter(w => ![...this.ancestors(w.step, branch)].some(a => bad.has(a)));
    return { suspects, cleared, wrong, first, unsure };
  }

  /* ---------- 4. Rewind: a new branch without the wrong step and everything built on it ---------- */
  async rewind(id, name, branch = 'main') {
    if (this.branches.has(name)) throw new Error(`branch ${name} exists`);
    const old = this.branches.get(branch), affected = this.ordered([id, ...this.descendants(id, branch)], branch), head = new Map(old);
    affected.forEach(s => head.delete(s)); this.branches.set(name, head);
    await this.append({ type: 'rewind', step: id, from: branch, branch: name, affected });
    return { branch: name, affected, untouched: [...head.keys()], alreadySent: affected.filter(s => old.get(s).external) };
  }

  /* ---------- 5. Run again: only what depends on the fix, and only if its inputs really changed ---------- */
  async rerun(id, name, fix, { by = 'a person', from = 'main', approve = () => false } = {}) {
    const old = this.branches.get(from), head = this.branches.get(name), order = this.ordered([id, ...this.descendants(id, from)], from), ran = [], reused = [], held = [];
    for (const s of order) {
      const def = this.defs.get(s), before = old.get(s);
      if (def.human && s !== id) continue;                                   // people are not replayed
      if (def.reads.some(r => !head.has(r))) { held.push(s); continue; }     // something it needs is still on hold
      if (s !== id && before.reads.every(r => head.get(r.step).out === r.out)) { head.set(s, before); reused.push(s); continue; }
      if (def.external && !approve(s)) { held.push(s); continue; }           // nothing leaves the company without a yes
      await this.execute(def, name, s === id ? fix : def.run, s === id ? `fixed by ${by}` : 'run again'); ran.push(s);
    }
    return { ran, reused, held };
  }
}
