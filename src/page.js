// Runs inside the signed-in Mailchimp tab. `pageRuntime` is serialized and evaluated there,
// so it must stay self-contained: no imports and no outer variables.
// CSRF values are read by the page's own helper and only ever put into request headers.

export function pageRuntime([method, args]) {
  const findStore = () => {
    const el = [...document.querySelectorAll('*')].find((e) => Object.keys(e).some((k) => k.startsWith('__reactContainer')));
    if (!el) return null;
    const key = Object.keys(el).find((k) => k.startsWith('__reactContainer'));
    const stack = [el[key].stateNode.current];
    while (stack.length) {
      const fiber = stack.pop();
      let hook = fiber.memoizedState;
      while (hook && typeof hook === 'object' && 'next' in hook) {
        const s = hook.memoizedState;
        if (s?.editor?.doc && s.history && hook.queue?.dispatch) return { state: s, dispatch: hook.queue.dispatch };
        hook = hook.next;
      }
      if (fiber.sibling) stack.push(fiber.sibling);
      if (fiber.child) stack.push(fiber.child);
    }
    return null;
  };
  const canvas = () => [...document.querySelectorAll('iframe')].map((f) => f.contentDocument).find((d) => d?.querySelector('[data-block-id]'));
  const need = () => {
    const store = findStore();
    if (!store) throw new Error('editor store not found: the builder is not loaded or has changed');
    return store;
  };

  async function request(path, { method = 'GET', json, form, multipart } = {}) {
    const headers = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };
    let body;
    if (method !== 'GET') {
      const c = window.getCsrfCredentials?.();
      if (!c?.token) throw new Error('the page has no CSRF helper (signed out, or the site changed)');
      headers['X-CSRF-Token'] = c.token;
      headers['X-CSRF-Source'] = c.source;
    }
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    } else if (multipart) {
      body = new FormData();
      for (const [k, v] of Object.entries(multipart)) body.append(k, v);
    }
    const res = await fetch(path, { method, headers, body });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: res.status, location: res.headers.get('Location'), json: data, text: data ? undefined : text };
  }

  const runtime = {
    status() {
      const store = findStore();
      const signedOut = location.hostname.startsWith('login.') || location.pathname.startsWith('/login');
      if (!store) return { signedOut, store: false };
      const h = store.state.history;
      return {
        signedOut,
        store: true,
        canvas: !!canvas(),
        saving: !!h.isSaving,
        saved: h.lastSavedTime || 0,
        patch: h.lastPatchTime || 0,
        error: h.saveError ? String(h.saveError.type || h.saveError.error || h.saveError) : null,
      };
    },
    doc: () => need().state.editor.doc,
    reopened() {
      return { doc: this.doc(), canvasIds: this.canvasIds() };
    },
    /** Dispatch one builder action and report the block ids that appeared. */
    async dispatch(action) {
      const before = new Set(Object.keys(need().state.editor.doc));
      const was = need().state.editor.doc;
      need().dispatch(action);
      for (let i = 0; i < 40 && need().state.editor.doc === was; i++) await new Promise((r) => setTimeout(r, 50));
      const now = need().state.editor.doc;
      return { changed: now !== was, added: Object.keys(now).filter((k) => !before.has(k)).map(Number) };
    },
    canvasIds: () => [...(canvas()?.querySelectorAll('[data-block-id]') || [])].map((e) => Number(e.getAttribute('data-block-id'))),
    scrollTo(id) {
      canvas()?.querySelector(`[data-block-id="${id}"]`)?.scrollIntoView({ block: 'center' });
    },
    request,
  };
  return runtime[method](...args);
}
