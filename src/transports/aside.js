// Aside transport: one `aside mcp` process (local, or over ssh) gives one persistent
// scripting session, so tabs and variables live for the whole run.
//
// Every transport implements: open(url), goto(url), url(), evaluate(fn, arg),
// screenshot(path), close(). Functions passed to evaluate must be self-contained.
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const CHUNK = 20000;

export function createAsideTransport({ ssh, profile, command = 'aside' } = {}) {
  let proc;
  let buffer = '';
  let nextId = 0;
  const waiting = new Map();
  let opened = false;

  const rpc = (method, params, timeoutMs = 150000) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`aside: no reply to ${method} in ${timeoutMs} ms`));
      }, timeoutMs);
      waiting.set(id, { resolve: (m) => (clearTimeout(timer), resolve(m)), reject: (e) => (clearTimeout(timer), reject(e)) });
      proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  async function start() {
    if (proc) return;
    const args = ['mcp', ...(profile ? ['--profile', profile] : [])];
    proc = ssh
      ? spawn('ssh', ['-o', 'ServerAliveInterval=5', ssh, [command, ...args].join(' ')])
      : spawn(command, args);
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr = (stderr + d).slice(-500)));
    const die = (why) => {
      for (const w of waiting.values()) w.reject(new Error(`aside: ${why} ${stderr}`.trim()));
      waiting.clear();
    };
    proc.on('error', (e) => die(e.message));
    proc.on('exit', (code) => die(`process exited ${code}`));
    proc.stdout.on('data', (d) => {
      buffer += d;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        try {
          const message = JSON.parse(line);
          waiting.get(message.id)?.resolve(message);
          waiting.delete(message.id);
        } catch {}
      }
    });
    await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'mailchimp-op', version: '0.1' } }, 30000);
    proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  }

  /** Run REPL code; returns the content parts. */
  async function repl(code) {
    await start();
    const reply = await rpc('tools/call', { name: 'repl', arguments: { code, title: 'mailchimp-operator', agent: 'mailchimp-op' } });
    if (reply.error) throw new Error(`aside: ${reply.error.message}`);
    return reply.result.content;
  }

  const textOf = (parts) => parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n');

  /** Run an async JS expression in the REPL and return its JSON value, whatever its size. */
  async function value(expression) {
    const code = `await (async () => { try {
  const v = await (${expression});
  globalThis.__mcopOut = Buffer.from(JSON.stringify(v === undefined ? null : v)).toString('base64');
  console.log('@@OK' + __mcopOut.length + ':' + __mcopOut.slice(0, ${CHUNK}) + '@@');
} catch (e) { console.log('@@ERR' + String(e && e.message || e).split('\\n')[0] + '@@'); } })()`;
    const out = textOf(await repl(code));
    const error = out.match(/@@ERR([\s\S]*?)@@/);
    if (error) throw new Error(error[1]);
    const ok = out.match(/@@OK(\d+):([A-Za-z0-9+/=]*)@@/);
    if (!ok) throw new Error(`aside: unexpected reply: ${out.slice(0, 300)}`);
    let data = ok[2];
    for (let at = CHUNK; at < Number(ok[1]); at += CHUNK) {
      const part = textOf(await repl(`console.log('@@' + __mcopOut.slice(${at}, ${at + CHUNK}) + '@@')`)).match(/@@([A-Za-z0-9+/=]*)@@/);
      if (!part) throw new Error('aside: lost part of a large result');
      data += part[1];
    }
    return JSON.parse(Buffer.from(data, 'base64').toString('utf8'));
  }

  return {
    async open(url) {
      await start();
      if (opened) return this.goto(url);
      await value(`(async () => { globalThis.__mcopTab = await openTab(${JSON.stringify(url)}, { waitUntil: 'domcontentloaded' }); })()`);
      opened = true;
    },
    goto: (url) => value(`__mcopTab.goto(${JSON.stringify(url)}, { waitUntil: 'domcontentloaded' }).then(() => null)`),
    url: () => value('__mcopTab.url()'),
    evaluate: (fn, arg) => value(`__mcopTab.evaluate(${fn.toString()}, ${JSON.stringify(arg ?? null)})`),
    async screenshot(path) {
      const parts = await repl('display(await __mcopTab.screenshot())');
      const image = parts.find((p) => p.type === 'image');
      if (!image) throw new Error('aside: no screenshot returned');
      await writeFile(path, Buffer.from(image.data, 'base64'), { mode: 0o600 });
    },
    async close() {
      if (!proc) return;
      try {
        if (opened) await value('closeTab(__mcopTab).then(() => null)');
      } finally {
        opened = false;
        proc.stdin.end();
        proc.kill();
        proc = undefined;
      }
    },
  };
}
