import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { checkPlan, dryRun, writeAllowed } from '../src/plan.js';
import { fixture } from './fixtures/make.js';

const plan = (...ops) => ({ schema: 'mailchimp-op/plan/v1', campaign: '1000001', ops });

test('the shipped examples pass the offline check', async () => {
  const dir = new URL('../examples/', import.meta.url);
  for (const name of await readdir(dir)) assert.deepEqual(checkPlan(JSON.parse(await readFile(new URL(name, dir), 'utf8'))), [], name);
});

test('there is no way to send or schedule', () => {
  for (const op of ['send', 'sendTest', 'schedule', 'publish']) assert.match(checkPlan(plan({ op }))[0], /unknown op/);
});

test('bad fields, references and links are rejected', () => {
  assert.ok(checkPlan(plan({ op: 'deleteBlock', block: '$nope' })).length);
  assert.ok(checkPlan(plan({ op: 'setButton', block: { id: 2 }, href: 'javascript:alert(1)' })).length);
  assert.ok(checkPlan(plan({ op: 'setSpacing', block: { id: 2 }, padding: { top: -1 } })).length);
  assert.ok(checkPlan(plan({ op: 'deleteBlock', block: { id: 2 }, force: true })).length);
});

test('dry run stops at the first selector that does not resolve', () => {
  const { results } = dryRun(plan({ op: 'deleteBlock', block: { id: 3 } }, { op: 'deleteBlock', block: { id: 3 } }, { op: 'deleteBlock', block: { id: 4 } }), fixture());
  assert.equal(results.length, 2);
  assert.match(results[1].problems[0], /matched 0/);
});

test('writes are limited to sandbox or approved drafts', () => {
  assert.equal(writeAllowed({ id: 1, title: 'Agent Testing - x', status: 'save' }), null);
  assert.match(writeAllowed({ id: 1, title: 'Newsletter', status: 'save' }), /approvedDrafts/);
  assert.equal(writeAllowed({ id: 1, title: 'Newsletter', status: 'save' }, ['1']), null);
  assert.match(writeAllowed({ id: 1, title: 'Agent Testing - x', status: 'sent' }, ['1']), /not a draft/);
});
