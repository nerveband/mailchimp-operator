// Pure functions over a builder design document. No browser, no network.
// A document is a flat map: id -> { id, type, uniqueId, parent, children?, properties }.

export const CONTENT_TYPES = ['TEXT', 'BUTTON', 'IMAGE', 'DIVIDER', 'SPACER', 'CODE', 'EMAIL_VIDEO', 'SOCIAL_FOLLOW'];
export const ADDABLE = ['TEXT', 'BUTTON', 'IMAGE', 'DIVIDER', 'SPACER', 'CODE'];
export const SIDES = ['top', 'bottom', 'left', 'right'];

export const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export function rootId(doc) {
  const root = Object.values(doc).find((b) => b.type === 'ROOT');
  if (!root) throw new Error('design has no ROOT block');
  return root.id;
}

/** Blocks in reading order: [{block, depth}] */
export function walk(doc) {
  const out = [];
  const visit = (id, depth) => {
    const block = doc[id];
    if (!block) return;
    out.push({ block, depth });
    for (const child of block.children || []) visit(child, depth + 1);
  };
  visit(rootId(doc), 0);
  return out;
}

export function plainText(block) {
  const p = block.properties || {};
  if (block.type === 'IMAGE' || block.type === 'EMAIL_VIDEO') return p.alt || '';
  if (block.type === 'CODE') return String(p.rawHtml || '').replace(/<[^>]*>/g, '');
  const parts = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'text') parts.push(node.text);
    if (node.type === 'hard_break') parts.push('\n');
    (node.content || []).forEach(visit);
    if (node.type === 'paragraph' || node.type === 'heading') parts.push('\n');
  };
  visit(p.text);
  return parts.join('').replace(/\n+$/, '');
}

export function outline(doc) {
  return walk(doc)
    .filter(({ block }) => CONTENT_TYPES.includes(block.type))
    .map(({ block }) => ({
      id: block.id,
      type: block.type,
      text: plainText(block).replace(/\s+/g, ' ').slice(0, 70),
      href: block.properties.href || undefined,
      padding: block.properties.blockPadding,
    }));
}

/** Resolve a selector to exactly one block. */
export function select(doc, selector, names = {}) {
  if (typeof selector === 'string' && selector.startsWith('$')) {
    const id = names[selector.slice(1)];
    if (id === undefined || !doc[id]) throw new Error(`unknown reference ${selector}`);
    return doc[id];
  }
  if (!selector || typeof selector !== 'object') throw new Error('selector must be an object or "$name"');
  let hits = walk(doc).map((x) => x.block).filter((b) => CONTENT_TYPES.includes(b.type));
  if (selector.id !== undefined) hits = hits.filter((b) => b.id === Number(selector.id));
  if (selector.uniqueId) hits = hits.filter((b) => b.uniqueId === selector.uniqueId);
  if (selector.type) hits = hits.filter((b) => b.type === selector.type);
  if (selector.text !== undefined) hits = hits.filter((b) => plainText(b).includes(selector.text));
  if (selector.nth !== undefined) hits = hits[selector.nth] ? [hits[selector.nth]] : [];
  if (hits.length !== 1) {
    throw new Error(`selector ${JSON.stringify(selector)} matched ${hits.length} blocks, need exactly 1`);
  }
  return hits[0];
}

// ---- text ----

/** "plain **bold** [label](https://url)" -> text runs */
function runs(source) {
  const out = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m;
  while ((m = re.exec(source))) {
    if (m.index > last) out.push({ text: source.slice(last, m.index) });
    out.push(m[1] ? { text: m[1], bold: true } : { text: m[2], href: m[3] });
    last = re.lastIndex;
  }
  if (last < source.length) out.push({ text: source.slice(last) });
  return out;
}

/** New rich text that keeps the paragraph and font styling of `template`. */
export function richText(paragraphs, template) {
  const old = (template?.content || []).filter((n) => n.type === 'paragraph' || n.type === 'heading');
  return {
    type: 'doc',
    content: paragraphs.map((source, i) => {
      const like = old[Math.min(i, old.length - 1)];
      const base = (like?.content?.find((n) => n.type === 'text')?.marks || []).filter((m) => m.type !== 'link' && m.type !== 'strong' && m.type !== 'highlight');
      const content = runs(source).map((r) => {
        const marks = clone(base);
        if (r.bold) marks.push({ type: 'strong' });
        if (r.href) marks.push({ type: 'link', attrs: { href: r.href, target: '_blank' } });
        return { type: 'text', text: r.text, ...(marks.length ? { marks } : {}) };
      });
      const node = { type: like?.type || 'paragraph', ...(like?.attrs ? { attrs: clone(like.attrs) } : {}) };
      if (content.length) node.content = content;
      return node;
    }),
  };
}

/** Replace inside paragraphs, also across runs with different styling. The first run's style wins. */
export function replaceInRichText(rich, find, replace) {
  const out = clone(rich);
  let count = 0;
  const visit = (node) => {
    if (!node?.content) return;
    if (!node.content.some((c) => c.type === 'text')) return node.content.forEach(visit);
    let from = 0;
    for (;;) {
      const texts = node.content.map((c) => (c.type === 'text' ? c.text : '\u0000'));
      const at = texts.join('').indexOf(find, from);
      if (at < 0) break;
      const end = at + find.length;
      let pos = 0;
      let placed = false;
      node.content.forEach((c, i) => {
        const start = pos;
        pos += texts[i].length;
        if (c.type !== 'text' || pos <= at || start >= end) return;
        const head = c.text.slice(0, Math.max(0, at - start));
        const tail = c.text.slice(Math.max(0, end - start));
        c.text = head + (placed ? '' : replace) + tail;
        placed = true;
      });
      node.content = node.content.filter((c) => c.type !== 'text' || c.text !== '');
      from = at + replace.length;
      count++;
    }
  };
  visit(out);
  return { rich: out, count };
}

// ---- operations ----

const DEFAULTS = {
  TEXT: { text: { type: 'doc', content: [{ type: 'paragraph' }] }, blockPadding: { top: 12, bottom: 12, left: 24, right: 24 } },
  BUTTON: { text: { type: 'button', content: [] }, href: '', blockPadding: { top: 12, bottom: 12, left: 16, right: 16 } },
  IMAGE: { src: '', alt: '', href: '', blockPadding: { top: 12, bottom: 12, left: 0, right: 0 } },
  DIVIDER: { color: '#cccccc', height: 2, style: 'solid', blockPadding: { top: 12, bottom: 12, left: 24, right: 24 } },
  SPACER: { height: 24 },
  CODE: { rawHtml: '' },
};

// The builder measures these from the label, so a changed button must drop them.
const stale = { outlookWidth: null, outlookHeight: null };

function contentProps(op, type, current) {
  const set = {};
  if (op.paragraphs) {
    if (type !== 'TEXT') throw new Error('paragraphs only apply to TEXT');
    set.text = richText(op.paragraphs, current.text);
  }
  if (op.text !== undefined) {
    if (type !== 'BUTTON') throw new Error('text only applies to BUTTON (use paragraphs for TEXT)');
    set.text = { type: 'button', content: [{ type: 'text', text: op.text }] };
    Object.assign(set, stale);
  }
  if (op.href !== undefined) {
    if (!['BUTTON', 'IMAGE', 'EMAIL_VIDEO'].includes(type)) throw new Error('href only applies to BUTTON, IMAGE and EMAIL_VIDEO');
    set.href = op.href;
  }
  if (op.style) Object.assign(set, clone(op.style), type === 'BUTTON' ? stale : {});
  if (op.padding) set.blockPadding = { ...(current.blockPadding || {}), ...op.padding };
  if (op.html !== undefined) {
    if (type !== 'CODE') throw new Error('html only applies to CODE');
    set.rawHtml = op.html;
  }
  if (op.height !== undefined && type === 'SPACER') set.height = op.height;
  if (type === 'IMAGE') {
    if (op.src !== undefined) set.src = op.src;
    if (op.alt !== undefined) set.alt = op.alt;
    if (op.width !== undefined) set.actualWidth = op.width;
    if (op.height !== undefined) set.actualHeight = op.height;
    if (op.displayWidth !== undefined) set.width = op.displayWidth;
  }
  return set;
}

/**
 * Turn one plan op into one builder action, against the current document.
 * Returns { action, id?, set?, isAdd? }.
 */
export function compile(doc, op, names = {}) {
  if (op.op === 'addBlock') {
    const anchor = select(doc, op.after ?? op.before, names);
    const like = op.like
      ? select(doc, op.like, names)
      : walk(doc).map((x) => x.block).find((b) => b.type === op.type && b.properties.slot === undefined);
    if (like && like.type !== op.type) throw new Error(`like block is ${like.type}, not ${op.type}`);
    const base = clone(like ? like.properties : DEFAULTS[op.type]);
    for (const k of ['isDefaultContent', 'outlookWidth', 'outlookHeight', 'slot', 'isLogo', 'emailType']) delete base[k];
    const properties = { ...base, ...contentProps(op, op.type, base) };
    for (const k of Object.keys(properties)) if (properties[k] === null) delete properties[k];
    return {
      isAdd: true,
      set: properties,
      action: {
        type: 'ADD_BLOCK',
        payload: { block: { type: op.type, properties }, targetBlock: anchor.id, shouldAddAfter: op.after !== undefined, shouldAddToNewColumn: false },
      },
    };
  }

  const block = select(doc, op.block, names);
  if (op.op === 'deleteBlock') {
    return { id: block.id, action: { type: 'REMOVE_BLOCK', payload: { block } } };
  }
  if (op.op === 'moveBlock') {
    const anchor = select(doc, op.after ?? op.before, names);
    if (anchor.id === block.id) throw new Error('cannot move a block next to itself');
    return {
      id: block.id,
      anchor: anchor.id,
      action: { type: 'MOVE_BLOCK', payload: { sourceId: block.id, targetId: anchor.id, insertBefore: op.before !== undefined, shouldAddToNewColumn: false } },
    };
  }

  let set;
  if (op.op === 'replaceText') {
    if (block.type === 'CODE') {
      const html = String(block.properties.rawHtml || '');
      if (!html.includes(op.find)) throw new Error(`"${op.find}" not found in block ${block.id}`);
      set = { rawHtml: html.split(op.find).join(op.replace) };
    } else {
      const { rich, count } = replaceInRichText(block.properties.text, op.find, op.replace);
      if (!count) throw new Error(`"${op.find}" not found in block ${block.id}`);
      set = { text: rich, ...(block.type === 'BUTTON' ? stale : {}) };
    }
  } else {
    set = contentProps(op, block.type, block.properties);
  }
  if (!Object.keys(set).length) throw new Error(`${op.op} on block ${block.id} changes nothing`);
  return { id: block.id, set, action: { type: 'UPDATE_BLOCK_PROPERTIES', payload: { id: block.id, properties: set } } };
}

/** What differs between two copies of a design: block ids, parents, child order, properties. */
export function diffDocs(expected, actual) {
  const out = [];
  for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const a = expected[key];
    const b = actual[key];
    if (!a || !b) {
      out.push(`block ${key} is ${a ? 'missing' : 'unexpected'}`);
      continue;
    }
    for (const field of ['type', 'parent', 'children']) if (canon(a[field]) !== canon(b[field])) out.push(`block ${key}: ${field} differs`);
    for (const prop of new Set([...Object.keys(a.properties || {}), ...Object.keys(b.properties || {})])) {
      // The builder stamps and measures these itself after loading.
      if ((a.type === 'ROOT' && prop === 'metadata') || (a.type === 'BUTTON' && prop.startsWith('outlook'))) continue;
      // On load the builder adds an empty href where the saved design has none.
      const value = (v) => canon(prop === 'href' && v === '' ? undefined : v);
      if (value(a.properties?.[prop]) !== value(b.properties?.[prop])) out.push(`block ${key}: ${prop} differs`);
    }
  }
  return out;
}

/** Stable JSON for comparing documents read from different places. */
export function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined && v[k] !== null).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** Apply a compiled op to a copy of the document (offline simulation). */
export function simulate(doc, compiled) {
  const next = clone(doc);
  const { action } = compiled;
  const detach = (id) => {
    const parent = next[next[id].parent];
    parent.children = parent.children.filter((c) => c !== id);
  };
  const attach = (id, targetId, after) => {
    const parent = next[next[targetId].parent];
    next[id].parent = parent.id;
    parent.children.splice(parent.children.indexOf(targetId) + (after ? 1 : 0), 0, id);
  };
  let id = compiled.id;
  if (action.type === 'UPDATE_BLOCK_PROPERTIES') {
    Object.assign(next[id].properties, action.payload.properties);
    for (const [k, v] of Object.entries(next[id].properties)) if (v === null) delete next[id].properties[k];
  } else if (action.type === 'ADD_BLOCK') {
    id = Math.max(...Object.keys(next).map(Number)) + 1;
    next[id] = { id, ...clone(action.payload.block), uniqueId: `new-${id}` };
    attach(id, action.payload.targetBlock, action.payload.shouldAddAfter);
  } else if (action.type === 'MOVE_BLOCK') {
    detach(id);
    attach(id, action.payload.targetId, !action.payload.insertBefore);
  } else if (action.type === 'REMOVE_BLOCK') {
    detach(id);
    delete next[id];
  }
  return { doc: next, id };
}

/** Problems with the result of one op, judged from the document alone. */
export function verifyOp(doc, op, compiled, id) {
  if (op.op === 'deleteBlock') return doc[id] ? [`block ${id} still exists`] : [];
  const block = doc[id];
  if (!block) return [`block ${id} is missing`];
  if (op.op === 'moveBlock' || op.op === 'addBlock') {
    const anchor = op.op === 'moveBlock' ? compiled.anchor : compiled.action.payload.targetBlock;
    // The anchor may have been moved or deleted by a later op: nothing left to compare.
    if (doc[anchor]) {
      const siblings = doc[doc[anchor].parent].children;
      const delta = siblings.indexOf(id) - siblings.indexOf(anchor);
      const want = op.after !== undefined ? 1 : -1;
      if (delta !== want) return [`block ${id} is not ${want > 0 ? 'after' : 'before'} block ${anchor}`];
    }
  }
  return [];
}

/** Keys that an op set and that the document no longer holds. */
export function verifyProps(doc, id, set) {
  const block = doc[id];
  if (!block) return [`block ${id} is missing`];
  return Object.entries(set || {})
    .filter(([k, v]) => v !== null && canonSubset(block.properties[k], v) === false)
    .map(([k]) => `block ${id}: ${k} does not match`);
}

// The builder may add default attributes, so compare only what we asked for.
function canonSubset(actual, wanted) {
  if (wanted === null || wanted === undefined) return true;
  if (Array.isArray(wanted)) return Array.isArray(actual) && actual.length === wanted.length && wanted.every((w, i) => canonSubset(actual[i], w));
  if (typeof wanted === 'object') return !!actual && typeof actual === 'object' && Object.keys(wanted).every((k) => canonSubset(actual[k], wanted[k]));
  return actual === wanted;
}
