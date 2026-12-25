# Private endpoints

Observed in one account, new builder, late 2026. Unstable. All paths are on
`https://<dc>.admin.mailchimp.com` and are only ever called from inside the signed-in page.

Writes need `X-CSRF-Token` and `X-CSRF-Source` (from the page's `window.getCsrfCredentials()`)
and `X-Requested-With: XMLHttpRequest`. Never read them out of the page.

Status: **used** (by this tool), **tried** (worked in a probe), **seen** (in page code only).

## Design

| Method and path | Payload / reply | Status |
| --- | --- | --- |
| GET `/email/editor/lazy?id=` | `{doc, hash, previewText}` | used |
| POST `/email/editor/edit?id=` | `{docId:1, document, html, hash, tabId, forceUpdate}` | tried |
| GET `/campaigns/preview-content-html?id=` | rendered HTML | used |

Saves are **whole-document**, not per-block patches. `hash` is the version field: a stale one
returns `{success:false, hasMismatch:true}`. `html` is rendered by the browser; the server stores
what you send and does not re-render, which is why this tool saves through the editor instead.
`forceUpdate` was not tried and is never set.

## Campaigns

| Method and path | Payload / reply | Status |
| --- | --- | --- |
| GET `/campaigns/edit/lazy?id=` | name, subject, previewText, status, audienceId, segments, ... | used |
| POST `/campaigns/edit/update-campaign-data?id=` | `{patch_data:{content:{title, subject, preview_text}}}` | used (title), tried |
| POST same | recipients: `{list_id, content:{to_email}, segments:{targets,excluded}}` | seen, not applied |
| GET `/campaigns/replicate?id=&co=campaigns` | redirects to the copy, blocks stay native | tried |
| POST `/editing-platform/templates/create-campaign` | `{id:"<templateId>", language:"en", html:"<html></html>"}` → 201, `Location` | used |
| GET `/editing-platform/templates/get-all-dds-templates?language=en` | stock templates | tried |
| `/editing-platform/templates/create-template`, `/templates/save-template` | saved templates | seen |
| POST `/autolyse/index.php/twirp/mailchimp.campaign.v1.CampaignService/ListCampaign` | page, filters, order | used |
| POST `.../CampaignService/DeleteCampaign` | `{unique_ids:[...]}` | used |

## Plain text, images

| Method and path | Payload / reply | Status |
| --- | --- | --- |
| GET `/campaigns/edit/get-text?id=` | `{status, content}` | tried |
| POST `/campaigns/edit/text-update` | multipart `id`, `text` | tried |
| POST `/content/upload` | form `data=<data URL>&name=&on_conflict=keep_both` → `{status, info:{url,width,height,content_id}}` | used |
| `/content/list`, `/content/search`, `/content/delete` | file manager | seen |

## Sending

This tool has no test-send, schedule or send calls. A person sends.

## Errors

4xx for bad payloads (for example `list_id:null`); 403 with an `errors` list on some saves;
a failed collision returns 200 with `success:false`. Signed out: redirect to `login.mailchimp.com`.
