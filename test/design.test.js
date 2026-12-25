import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, diffDocs, outline, plainText, replaceInRichText, richText, select, simulate } from '../src/design.js';
import { fixture } from './fixtures/make.js';

test('outline lists content blocks in reading order', () => {
  assert.deepEqual(outline(fixture()).map((b) => b.type), ['TEXT', 'BUTTON', 'SPACER', 'IMAGE']);
});

test('a selector must match exactly one block', () => {
  assert.equal(select(fixture(), { text: 'Friday' }).id, 1);
  assert.throws(() => select(fixture(), { text: 'nothing' }), /matched 0/);
  assert.throws(() => select(fixture(), {}), /matched 4/);
});

test('replaceText works across differently styled runs', () => {
  const rich = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'on Fri' }, { type: 'text', text: 'day now', marks: [{ type: 'strong' }] }] }] };
  const { rich: out, count } = replaceInRichText(rich, 'Friday', 'Sunday');
  assert.equal(count, 1);
  assert.equal(plainText({ type: 'TEXT', properties: { text: out } }), 'on Sunday now');
});

test('new text keeps font marks and parses bold and links', () => {
  const [p] = richText(['Hi **you** [there](https://example.com)'], fixture()[1].properties.text).content;
  assert.deepEqual(p.content.map((c) => c.text), ['Hi ', 'you', ' ', 'there']);
  assert.ok(p.content.every((c) => c.marks.some((m) => m.type === 'fontSize')));
  assert.equal(p.content[3].marks.at(-1).attrs.href, 'https://example.com');
});

test('changing a button drops the stale Outlook size', () => {
  const { set } = compile(fixture(), { op: 'setButton', block: { type: 'BUTTON' }, text: 'Join' });
  assert.equal(set.outlookWidth, null);
});

test('spacing keeps the other sides', () => {
  const { set } = compile(fixture(), { op: 'setSpacing', block: { id: 1 }, padding: { top: 30 } });
  assert.deepEqual(set.blockPadding, { top: 30, left: 24 });
});

test('add, move and delete change child order only where asked', () => {
  let doc = fixture();
  const added = simulate(doc, compile(doc, { op: 'addBlock', type: 'DIVIDER', before: { type: 'BUTTON' } }));
  doc = added.doc;
  assert.deepEqual(doc[101].children, [1, added.id, 2, 3, 4]);
  doc = simulate(doc, compile(doc, { op: 'moveBlock', block: { id: 4 }, after: { id: 1 } })).doc;
  assert.deepEqual(doc[101].children, [1, 4, added.id, 2, 3]);
  doc = simulate(doc, compile(doc, { op: 'deleteBlock', block: { type: 'SPACER' } })).doc;
  assert.deepEqual(doc[101].children, [1, 4, added.id, 2]);
});

test('diffDocs ignores what the builder measures itself, not real changes', () => {
  const a = fixture();
  const b = fixture();
  b[100].properties.metadata = { x: 1 };
  b[2].properties.outlookWidth = 999;
  b[4].properties.href = '';
  assert.deepEqual(diffDocs(a, b), []);
  b[2].properties.href = 'https://example.com/b';
  assert.deepEqual(diffDocs(a, b), ['block 2: href differs']);
});
