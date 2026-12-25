import { ADDABLE, SIDES, clone, compile, simulate, verifyOp, verifyProps } from './design.js';

export const SCHEMA = 'mailchimp-op/plan/v1';
export const SANDBOX_PREFIX = 'Agent Testing - ';

const OPS = {
  replaceText: ['block', 'find', 'replace'],
  setText: ['block', 'paragraphs'],
  setButton: ['block', 'text', 'href', 'style', 'padding'],
  setStyle: ['block', 'style', 'href'],
  setSpacing: ['block', 'padding'],
  setImage: ['block', 'src', 'file', 'alt', 'href', 'width', 'height', 'displayWidth'],
  addBlock: ['type', 'after', 'before', 'like', 'name', 'paragraphs', 'text', 'href', 'style', 'padding', 'html', 'src', 'file', 'alt', 'width', 'height', 'displayWidth'],
  moveBlock: ['block', 'after', 'before'],
  deleteBlock: ['block'],
};

const STYLE_KEYS = ['backgroundColor', 'color', 'borderColor', 'borderRadius', 'alignSelf', 'textAlign', 'height', 'style'];

/** Offline schema check. Returns a list of errors. */
export function checkPlan(plan) {
  const errors = [];
  if (plan?.schema !== SCHEMA) errors.push(`schema must be "${SCHEMA}"`);
  if (!/^\d+$/.test(String(plan?.campaign ?? ''))) errors.push('campaign must be the numeric id from the campaign URL');
  if (!Array.isArray(plan?.ops) || !plan.ops.length) return [...errors, 'ops must be a non-empty list'];
  const names = new Set();
  plan.ops.forEach((op, i) => {
    const at = `ops[${i}]`;
    const allowed = OPS[op?.op];
    if (!allowed) return errors.push(`${at}: unknown op "${op?.op}" (there is no send, test-send or schedule op)`);
    for (const k of Object.keys(op)) if (k !== 'op' && !allowed.includes(k)) errors.push(`${at}: unknown field "${k}" for ${op.op}`);
    for (const k of ['block', 'after', 'before', 'like']) {
      const ref = op[k];
      if (typeof ref === 'string' && !(ref.startsWith('$') && names.has(ref.slice(1)))) errors.push(`${at}: ${k} "${ref}" is not the name of an earlier addBlock`);
    }
    if (op.op === 'addBlock') {
      if (!ADDABLE.includes(op.type)) errors.push(`${at}: type must be one of ${ADDABLE.join(', ')}`);
      if ((op.after === undefined) === (op.before === undefined)) errors.push(`${at}: give exactly one of after or before`);
      if (op.type === 'TEXT' && !op.paragraphs) errors.push(`${at}: a TEXT block needs paragraphs`);
      if (op.type === 'BUTTON' && (op.text === undefined || op.href === undefined)) errors.push(`${at}: a BUTTON needs text and href`);
      if (op.type === 'IMAGE' && !op.src && !op.file) errors.push(`${at}: an IMAGE needs src or file`);
      if (op.type === 'CODE' && op.html === undefined) errors.push(`${at}: a CODE block needs html`);
      if (op.name) names.add(op.name);
    } else if (!op.block) {
      errors.push(`${at}: block is required`);
    }
    if (op.op === 'moveBlock' && (op.after === undefined) === (op.before === undefined)) errors.push(`${at}: give exactly one of after or before`);
    if (op.op === 'replaceText' && (!op.find || typeof op.replace !== 'string')) errors.push(`${at}: find and replace are required`);
    if (op.op === 'setText' && !op.paragraphs) errors.push(`${at}: paragraphs is required`);
    if (op.paragraphs && !(Array.isArray(op.paragraphs) && op.paragraphs.length && op.paragraphs.every((p) => typeof p === 'string'))) errors.push(`${at}: paragraphs must be a non-empty list of strings`);
    if (op.op === 'setSpacing' && !op.padding) errors.push(`${at}: padding is required`);
    for (const [k, v] of Object.entries(op.padding || {})) if (!SIDES.includes(k) || !(Number.isFinite(v) && v >= 0 && v <= 200)) errors.push(`${at}: padding.${k} must be a side with a number from 0 to 200`);
    for (const k of Object.keys(op.style || {})) if (!STYLE_KEYS.includes(k)) errors.push(`${at}: style.${k} is not supported (${STYLE_KEYS.join(', ')})`);
    for (const k of ['href', 'src']) if (op[k] !== undefined && !/^(https?:\/\/|mailto:|tel:|\*\|)/.test(op[k])) errors.push(`${at}: ${k} must start with http, https, mailto, tel or a merge tag`);
  });
  return errors;
}

/** Run a plan against a saved design snapshot without a browser. */
export function dryRun(plan, doc) {
  let current = clone(doc);
  const names = {};
  const results = [];
  for (const [i, op] of plan.ops.entries()) {
    try {
      const resolved = op.file ? { ...op, src: 'https://upload.invalid/file', file: undefined } : op;
      const compiled = compile(current, resolved, names);
      const { doc: next, id } = simulate(current, compiled);
      const problems = [...verifyOp(next, op, compiled, id), ...(compiled.set ? verifyProps(next, id, compiled.set) : [])];
      current = next;
      if (op.name) names[op.name] = id;
      results.push({ step: i, op: op.op, block: id, problems });
    } catch (e) {
      results.push({ step: i, op: op.op, problems: [e.message] });
      break;
    }
  }
  return { results, doc: current };
}

/** Is this draft one the tool may write to? */
export function writeAllowed({ id, title, status }, approvedDrafts = []) {
  if (status !== 'save') return `campaign ${id} is not a draft (status ${status})`;
  if (String(title || '').startsWith(SANDBOX_PREFIX)) return null;
  if (approvedDrafts.map(String).includes(String(id))) return null;
  return `campaign ${id} is neither titled "${SANDBOX_PREFIX}..." nor listed in approvedDrafts of your config`;
}
