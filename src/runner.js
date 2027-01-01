// Plan execution. Every write is journaled before it is sent and is never replayed.
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compile, diffDocs, plainText, verifyOp, verifyProps, walk, CONTENT_TYPES } from './design.js';
import { checkPlan, dryRun } from './plan.js';
import { Blocked, Uncertain } from './session.js';

export const EXIT = { accepted: 0, rejected: 1, blocked: 4, 'outcome-unknown': 5 };

export async function runPlan(session, plan, { runsDir = 'runs', reopen = true, shot } = {}) {
  const errors = checkPlan(plan);
  if (errors.length) return { verdict: 'blocked', problems: errors, steps: [] };

  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  await mkdir(runsDir, { recursive: true, mode: 0o700 });
  const journal = join(runsDir, `${runId}.jsonl`);
  const note = (event) => appendFile(journal, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`, { mode: 0o600 });

  const id = String(plan.campaign);
  const timings = {};
  let mark = Date.now();
  const lap = (name) => {
    timings[name] = Date.now() - mark;
    mark = Date.now();
  };
  const steps = [];
  let wrote = false;
  const done = async (verdict, problems = []) => {
    const result = { verdict, problems, steps, timings, journal };
    await note({ event: 'verdict', ...result });
    return result;
  };

  try {
    await note({ event: 'plan', plan });
    await session.start();
    await session.guard(id);
    const before = await session.design(id);
    await writeFile(join(runsDir, `${runId}.before.json`), JSON.stringify(before.doc), { mode: 0o600 });

    // Prove the whole plan resolves against the real design before anything is written.
    const rehearsal = dryRun(plan, before.doc);
    const bad = rehearsal.results.flatMap((r) => r.problems.map((p) => `ops[${r.step}] ${r.op}: ${p}`));
    if (bad.length) return await done('blocked', bad);
    lap('guardAndRead');

    await note({ event: 'intent', what: 'open builder (the builder saves on load)' });
    wrote = true;
    await session.openBuilder(id);
    lap('openBuilder');

    // If the loaded builder and the server disagree, someone else is writing.
    const live = await session.call('doc');
    const server = await session.design(id);
    const drift = diffDocs(server.doc, live);
    if (drift.length) return await done('blocked', ['the builder and the saved design differ: someone else may be editing', ...drift.slice(0, 5)]);

    const touched = new Set();
    const names = {};
    const started = await session.call('status');
    for (const [index, raw] of plan.ops.entries()) {
      let op = raw;
      if (op.file) {
        await note({ event: 'intent', step: index, what: 'upload', file: op.file });
        const file = await session.upload(op.file);
        const { file: _, ...rest } = op;
        op = { ...rest, src: file.url, width: op.width ?? file.width, height: op.height ?? file.height };
      }
      const doc = await session.call('doc');
      const compiled = compile(doc, op, names);
      await note({ event: 'intent', step: index, op: op.op, action: compiled.action });
      const sent = await session.call('dispatch', compiled.action);
      const target = compiled.isAdd ? sent.added[0] : compiled.id;
      if (!sent.changed || target === undefined) return await done('rejected', [`ops[${index}] ${op.op}: the builder did not apply it`]);
      const after = await session.call('doc');
      const problems = [...verifyOp(after, op, compiled, target), ...(compiled.set ? verifyProps(after, target, compiled.set) : [])];
      steps.push({ step: index, op: op.op, block: target, problems });
      await note({ event: 'applied', step: index, block: target, problems });
      if (problems.length) return await done('rejected', problems);
      if (op.name) names[op.name] = target;
      touched.add(target);
    }
    const expected = await session.call('doc');
    lap('apply');

    await session.waitFor((s) => session.idle(s) && s.patch > started.patch && s.saved >= s.patch, { what: 'autosave' });
    const saved = await session.design(id);
    const mismatch = diffDocs(expected, saved.doc);
    await note({ event: 'saved', hash: saved.hash, problems: mismatch });
    lap('saveAndVerify');
    if (mismatch.length) return await done('rejected', mismatch);

    // Blocks the plan changed or added that should still exist.
    const present = [...touched].filter((t) => expected[t]);
    if (reopen) {
      await session.openBuilder(id);
      const { doc: reopened, canvasIds } = await session.call('reopened');
      const problems = diffDocs(expected, reopened);
      const canvas = new Set(canvasIds);
      const leaves = new Set(walk(reopened).map((x) => x.block).filter((b) => CONTENT_TYPES.includes(b.type)).map((b) => b.id));
      for (const t of present) if (leaves.has(t) && !canvas.has(t)) problems.push(`block ${t} is not on the canvas after reopening`);
      const html = await session.preview(id);
      for (const t of present) {
        if (reopened[t]?.type !== 'BUTTON') continue;
        const label = plainText(reopened[t]);
        if (label && !html.includes(label.replace(/&/g, '&amp;'))) problems.push(`preview HTML does not show the label of button ${t}`);
      }
      lap('reopenAndVerify');
      if (shot) {
        if (present.length) await session.call('scrollTo', present[0]);
        await session.screenshot?.(shot);
      }
      if (problems.length) return await done('rejected', problems);
    }
    return await done('accepted');
  } catch (e) {
    if (e instanceof Blocked && !steps.length) return await done('blocked', [e.message]);
    if (e instanceof Uncertain || wrote) {
      return await done('outcome-unknown', [e.message, 'Do not run the plan again. Read the design and see what was saved.']);
    }
    return await done('blocked', [e.message]);
  }
}
