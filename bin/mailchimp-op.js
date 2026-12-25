#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { outline } from '../src/design.js';
import { checkPlan, dryRun } from '../src/plan.js';
import { createSession } from '../src/session.js';
import { EXIT, runPlan } from '../src/runner.js';
import { createAsideTransport } from '../src/transports/aside.js';

const USAGE = `mailchimp-op <command>
  check PLAN.json [--design SNAPSHOT.json]   offline: schema, and selectors against a snapshot
  read ID [--out SNAPSHOT.json]              list the blocks of a saved design
  run PLAN.json [--shot FILE.jpg] [--no-reopen]
  new TITLE [--template ID]                  make a sandbox draft ("Agent Testing - TITLE")
  preview ID --out FILE.html                 save the rendered email
  delete ID                                  delete a sandbox draft
There is no send, test-send or schedule command.
Config: ./config/local.json or $MAILCHIMP_OP_CONFIG (see config/local.example.json).`;

const [command, ...rest] = process.argv.slice(2);
const flags = {};
const args = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === '--no-reopen') flags.noReopen = true;
  else if (rest[i].startsWith('--')) flags[rest[i].slice(2)] = rest[++i];
  else args.push(rest[i]);
}
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const print = (v) => console.log(JSON.stringify(v, null, 2));

async function main() {
  if (command === 'check') {
    const plan = await json(args[0]);
    const errors = checkPlan(plan);
    if (errors.length || !flags.design) {
      print({ ok: !errors.length, errors });
      return errors.length ? 1 : 0;
    }
    const { results } = dryRun(plan, await json(flags.design));
    const ok = results.every((r) => !r.problems.length);
    print({ ok, results });
    return ok ? 0 : 1;
  }
  if (!['read', 'run', 'new', 'preview', 'delete'].includes(command) || !args[0]) {
    console.log(USAGE);
    return command ? 2 : 0;
  }

  const configPath = process.env.MAILCHIMP_OP_CONFIG || 'config/local.json';
  const config = await json(configPath).catch(() => {
    throw new Error(`cannot read ${configPath}: copy config/local.example.json and fill it in`);
  });
  if (!/^https:\/\/[a-z]+\d+\.admin\.mailchimp\.com$/.test(config.baseUrl || '')) {
    throw new Error('config baseUrl must look like https://us1.admin.mailchimp.com');
  }
  const transport = createAsideTransport(config.aside || {});
  const session = createSession({ transport, baseUrl: config.baseUrl, approvedDrafts: config.approvedDrafts, log: (m) => console.error(m) });
  session.screenshot = (path) => transport.screenshot(path);
  try {
    if (command === 'run') {
      const result = await runPlan(session, await json(args[0]), { reopen: !flags.noReopen, shot: flags.shot });
      print(result);
      return EXIT[result.verdict];
    }
    await session.start();
    if (command === 'new') print(await session.createDraft(args[0], flags.template));
    if (command === 'delete') print(await session.deleteDraft(args[0]));
    if (command === 'read') {
      const info = await session.info(args[0]);
      const { doc } = await session.design(args[0]);
      if (flags.out) await writeFile(flags.out, JSON.stringify(doc), { mode: 0o600 });
      print({ ...info, blocks: outline(doc) });
    }
    if (command === 'preview') {
      if (!flags.out) throw new Error('preview needs --out FILE.html');
      await writeFile(flags.out, await session.preview(args[0]), { mode: 0o600 });
      print({ saved: flags.out });
    }
    return 0;
  } finally {
    await transport.close().catch(() => {});
  }
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e.message);
    process.exit(1);
  },
);
