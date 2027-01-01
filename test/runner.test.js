import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clone, plainText, simulate } from '../src/design.js';
import { runPlan } from '../src/runner.js';
import { Blocked, Uncertain } from '../src/session.js';
import { fixture } from './fixtures/make.js';

/** A builder that lives in memory. */
function fake({ refuse, drift, saveError, lose } = {}) {
  let live = fixture();
  let saved = fixture();
  let patch = 0;
  const calls = [];
  const session = {
    calls,
    start: async () => {},
    guard: async () => {
      if (refuse) throw new Blocked(refuse);
    },
    design: async () => ({ doc: clone(saved), hash: 'h' }),
    openBuilder: async () => {
      calls.push('open');
      live = clone(saved);
      if (drift) live[1].properties.href = 'https://example.com/other';
    },
    idle: () => true,
    waitFor: async () => {
      if (saveError) throw new Uncertain('the builder could not save');
      saved = clone(live);
      if (lose) saved = fixture();
    },
    preview: async () => Object.values(saved).filter((b) => b.type === 'BUTTON').map(plainText).join(' '),
    call: async (method, action) => {
      if (method === 'doc') return clone(live);
      if (method === 'status') return { patch, saved: patch };
      if (method === 'reopened') return { doc: clone(live), canvasIds: Object.keys(live).map(Number) };
      if (method === 'dispatch') {
        calls.push(action.type);
        const id = action.payload.id ?? action.payload.sourceId ?? action.payload.block?.id;
        const next = simulate(live, { id, action });
        live = next.doc;
        patch++;
        return { changed: true, added: action.type === 'ADD_BLOCK' ? [next.id] : [] };
      }
    },
  };
  return session;
}

const plan = {
  schema: 'mailchimp-op/plan/v1',
  campaign: '1000001',
  ops: [
    { op: 'setButton', block: { type: 'BUTTON' }, text: 'Join us', href: 'https://example.com/join' },
    { op: 'addBlock', type: 'DIVIDER', after: { type: 'BUTTON' }, name: 'rule' },
    { op: 'moveBlock', block: '$rule', before: { type: 'TEXT' } },
    { op: 'deleteBlock', block: { type: 'SPACER' } },
  ],
};
const run = async (session, p = plan) => runPlan(session, p, { runsDir: await mkdtemp(join(tmpdir(), 'mcop-')) });

test('a good run is accepted after save and reopen', async () => {
  const session = fake();
  const result = await run(session);
  assert.deepEqual(result.problems, []);
  assert.equal(result.verdict, 'accepted');
  assert.equal(session.calls.filter((c) => c === 'open').length, 2);
});

test('a refused draft is never opened', async () => {
  const session = fake({ refuse: 'not a sandbox draft' });
  assert.equal((await run(session)).verdict, 'blocked');
  assert.deepEqual(session.calls, []);
});

test('a selector problem blocks the run before the builder opens', async () => {
  const session = fake();
  const result = await run(session, { ...plan, ops: [...plan.ops, { op: 'deleteBlock', block: { id: 999 } }] });
  assert.equal(result.verdict, 'blocked');
  assert.deepEqual(session.calls, []);
});

test('no write when the builder and the server disagree', async () => {
  const session = fake({ drift: true });
  assert.equal((await run(session)).verdict, 'blocked');
  assert.deepEqual(session.calls, ['open']);
});

test('a failed save is outcome-unknown', async () => {
  assert.equal((await run(fake({ saveError: true }))).verdict, 'outcome-unknown');
});

test('a save that lost the changes is rejected', async () => {
  assert.equal((await run(fake({ lose: true }))).verdict, 'rejected');
});
