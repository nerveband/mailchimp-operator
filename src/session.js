// One signed-in tab for one command: guard, open the builder once, apply, verify, close.
import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { pageRuntime } from './page.js';
import { SANDBOX_PREFIX, writeAllowed } from './plan.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inPage = ([method, args]) => window.__mcop[method](...args);
const LIST = '/autolyse/index.php/twirp/mailchimp.campaign.v1.CampaignService/ListCampaign';
const DELETE = '/autolyse/index.php/twirp/mailchimp.campaign.v1.CampaignService/DeleteCampaign';

export class Blocked extends Error {}
export class Uncertain extends Error {}

export function createSession({ transport, baseUrl, approvedDrafts = [], log = () => {} }) {
  async function call(method, ...args) {
    await transport.evaluate(pageRuntime);
    return transport.evaluate(inPage, [method, args]);
  }

  /** Open the campaigns list. The first load sometimes bounces to the login page, so retry. */
  async function start() {
    for (let attempt = 1; ; attempt++) {
      if (attempt === 1) await transport.open(`${baseUrl}/campaigns/`);
      else await transport.goto(`${baseUrl}/campaigns/`);
      await sleep(1500);
      const url = await transport.url();
      if (url.startsWith(`${baseUrl}/campaigns`)) return;
      if (attempt === 3) throw new Blocked('the browser is signed out of Mailchimp; sign in yourself and run again');
      log(`login bounce, retrying (${attempt})`);
      await sleep(3000);
    }
  }

  async function request(path, options) {
    const res = await call('request', path, options || {});
    if (res.status >= 400 || !res.json && res.status !== 201) throw new Error(`${path.split('?')[0]} returned ${res.status}`);
    return res;
  }

  async function info(id) {
    const d = (await request(`/campaigns/edit/lazy?id=${id}`)).json;
    return { id: String(id), title: d.campaignName, status: d.status, newBuilder: !!d.isMultichannelContent, subject: d.subject, previewText: d.previewText };
  }

  /** The saved design. A plain read: it does not open the builder. */
  async function design(id) {
    const d = (await request(`/email/editor/lazy?id=${id}`)).json;
    if (!d.doc) throw new Blocked(`campaign ${id} has no new-builder design`);
    return { doc: d.doc, hash: d.hash };
  }

  async function guard(id) {
    const meta = await info(id);
    const refusal = writeAllowed(meta, approvedDrafts) || (meta.newBuilder ? null : `campaign ${id} does not use the new builder`);
    if (refusal) throw new Blocked(refusal);
    return meta;
  }

  /** Poll the builder until `done(status)` is true. */
  async function waitFor(done, { timeoutMs = 45000, what }) {
    const end = Date.now() + timeoutMs;
    for (;;) {
      let status;
      try {
        status = await call('status');
      } catch (e) {
        status = { loading: e.message };
      }
      if (status.error) throw new Uncertain(`the builder could not save (${status.error}). Someone else may be editing. Nothing was forced.`);
      if (status.signedOut) throw new Blocked('signed out while waiting for the builder');
      if (done(status)) return status;
      if (Date.now() > end) throw new Uncertain(`timed out waiting for ${what}`);
      await sleep(300);
    }
  }

  const idle = (s) => s.store && s.canvas && !s.saving && s.saved >= s.patch;

  /** Open the builder. Opening it saves the design, so call guard() first. */
  async function openBuilder(id) {
    await transport.goto(`${baseUrl}/email/editor?id=${id}`);
    let quietSince = 0;
    await waitFor(
      (s) => {
        if (!idle(s)) return (quietSince = 0), false;
        quietSince ||= Date.now();
        return Date.now() - quietSince > 2500;
      },
      { timeoutMs: 90000, what: 'the builder to load' },
    );
  }

  async function upload(path) {
    const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif' };
    const type = types[extname(path).toLowerCase()];
    if (!type) throw new Blocked(`${basename(path)}: only png, jpg and gif images can be uploaded`);
    const data = await readFile(path);
    if (data.length > 10 * 1024 * 1024) throw new Blocked(`${basename(path)} is over 10 MB`);
    const res = await request('/content/upload', {
      method: 'POST',
      form: { data: `data:${type};base64,${data.toString('base64')}`, name: basename(path), on_conflict: 'keep_both' },
    });
    if (res.json.status !== 'success') throw new Uncertain(`upload of ${basename(path)} did not report success`);
    const { url, width, height, content_id } = res.json.info;
    return { url, width, height, contentId: content_id };
  }

  async function createDraft(title, templateId = '9') {
    const name = title.startsWith(SANDBOX_PREFIX) ? title : SANDBOX_PREFIX + title;
    const res = await request('/editing-platform/templates/create-campaign', {
      method: 'POST',
      json: { id: String(templateId), language: 'en', html: '<html></html>' },
    });
    const id = res.location?.match(/id=(\d+)/)?.[1];
    if (!id) throw new Uncertain('draft creation returned no id; check the campaigns list before trying again');
    await request(`/campaigns/edit/update-campaign-data?id=${id}`, { method: 'POST', json: { patch_data: { content: { title: name } } } });
    return { id, title: name };
  }

  async function deleteDraft(id) {
    const meta = await info(id);
    if (meta.status !== 'save' || !meta.title.startsWith(SANDBOX_PREFIX)) {
      throw new Blocked(`only drafts titled "${SANDBOX_PREFIX}..." can be deleted`);
    }
    const list = await request(LIST, {
      method: 'POST',
      json: {
        page: 1,
        page_size: 25,
        source: 'all_campaigns',
        filters: { audience_id: '', search_text: meta.title, types: ['all'], statuses: ['recent'], folder_id: '', date_filter_by: 'EDITED' },
        order: { order_field: 'updated_at', direction: 'DESC' },
      },
    });
    const hit = list.json.campaigns.find((c) => c.id === String(id));
    if (!hit) throw new Blocked(`campaign ${id} was not found in the list`);
    const res = await request(DELETE, { method: 'POST', json: { unique_ids: [hit.uniqueId] } });
    return { deleted: res.json.deleted };
  }

  const preview = async (id) => (await call('request', `/campaigns/preview-content-html?id=${id}`, {})).text || '';

  return { start, info, design, guard, openBuilder, waitFor, idle, upload, createDraft, deleteDraft, preview, call };
}
