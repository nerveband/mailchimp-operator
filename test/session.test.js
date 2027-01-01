import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createSession } from '../src/session.js';

test('one evaluation per status, even across navigation', async () => {
  let calls = 0;
  const transport = {
    evaluate(fn, arg) {
      calls++;
      // Each evaluation gets a fresh document, with no preinstalled helpers.
      const location = { hostname: 'example.test', pathname: calls === 1 ? '/' : '/login' };
      const document = { querySelectorAll: () => [] };
      return vm.runInNewContext('(' + fn + ')(arg)', { location, document, arg });
    },
  };
  const session = createSession({ transport });
  assert.equal((await session.call('status')).signedOut, false);
  assert.equal((await session.call('status')).signedOut, true);
  assert.equal(calls, 2);
});

test('reopened document and rendered IDs come back in one evaluation', async () => {
  const doc = { 7: { type: 'TEXT' } };
  const hook = { memoizedState: { editor: { doc }, history: {} }, queue: { dispatch() {} }, next: null };
  const root = { __reactContainer: { stateNode: { current: { memoizedState: hook } } } };
  const frame = { contentDocument: { querySelector: () => true, querySelectorAll: () => [{ getAttribute: () => '7' }] } };
  const document = { querySelectorAll: (selector) => selector === '*' ? [root] : [frame] };
  let calls = 0;
  const transport = { evaluate(fn, arg) {
    calls++;
    return vm.runInNewContext('(' + fn + ')(arg)', { document, arg });
  } };
  const result = await createSession({ transport }).call('reopened');
  assert.deepEqual(structuredClone(result), { doc, canvasIds: [7] });
  assert.equal(calls, 1);
});

test('a lost reply is never retried', async () => {
  let calls = 0;
  const transport = { evaluate() { calls++; throw new Error('disconnected'); } };
  await assert.rejects(createSession({ transport }).call('dispatch', {}), /disconnected/);
  assert.equal(calls, 1);
});
