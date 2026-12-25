# mailchimp-operator

Edit emails in Mailchimp's new builder from a plan file. Every block stays a normal
drag-and-drop block that a person can keep editing.

The purpose is to make AI agents quicker and more reliable at editing emails in an account you
already have access to, instead of clicking and dragging through the page one step at a time.

**Read this first**

- It uses Mailchimp's **private web requests and editor internals**. They can change at any time without notice.
- You are responsible for following Mailchimp's terms. See [docs/terms.md](docs/terms.md).
- It is **not affiliated with, or endorsed by, Mailchimp or Intuit**.
- It has no send, test-send or schedule command. A person sends.

## How it works

One command opens one tab in a browser you are already signed in to, loads the builder
once, applies every change through the builder's own editor actions, waits for its
autosave, reads the saved design back, then reopens the builder and checks again.
The builder renders the email HTML itself, so the design and the HTML cannot drift.

## Setup

Needs Node 20+ and [Aside](https://aside.com) signed in to Mailchimp. No packages to install.

```sh
cp config/local.example.json config/local.json   # set baseUrl to your data center
npm test                                         # no Mailchimp account needed
```

`aside.ssh` runs Aside on another machine over SSH. `config/local.json` is not committed.

## Use

```sh
node bin/mailchimp-op.js new "spring test"               # sandbox draft
node bin/mailchimp-op.js read 1000001 --out design.json  # list blocks, save a snapshot
node bin/mailchimp-op.js check plan.json --design design.json   # offline
node bin/mailchimp-op.js run plan.json --shot result.jpg
```

See [examples/](examples) for plans and [docs/plan.md](docs/plan.md) for every command, op and field.
Agents should start with [skill/mailchimp-operator/SKILL.md](skill/mailchimp-operator/SKILL.md).

| Op | Does |
| --- | --- |
| `replaceText` | find and replace inside a text, button or code block |
| `setText` | replace a text block's paragraphs (`**bold**`, `[link](url)`) |
| `setButton` | label, link, style, spacing |
| `setStyle` | style and link of any block |
| `setSpacing` | block padding |
| `setImage` | new image from a URL or a local file (uploaded) |
| `addBlock` | TEXT, BUTTON, IMAGE, DIVIDER, SPACER, CODE |
| `moveBlock`, `deleteBlock` | move or remove a block |

Blocks are selected by `{"type","text","nth","id","uniqueId"}` and must match exactly one.

## Verdicts

| Verdict | Exit | Meaning |
| --- | --- | --- |
| `accepted` | 0 | saved, and still right after reopening |
| `rejected` | 1 | an op or a check failed; **earlier ops may already be saved**, so read the draft first |
| `blocked` | 4 | refused before any change from the plan |
| `outcome-unknown` | 5 | something was written but not confirmed: **do not rerun**, read the draft |

Each run keeps a journal and the design as it was before, in `runs/` (not committed; it holds your email copy).

## Safety

- Writes only to drafts titled `Agent Testing - ...` or listed in `approvedDrafts`.
- The whole plan is rehearsed against the saved design before the builder opens.
- If the builder and the server disagree, or a save collides, it stops. It never forces a save.
- There is no presence detection: **do not run it on a draft someone has open**.
- Opening the builder can itself save the draft, so treat it as a write.

## Docs

[commands and plans](docs/plan.md) · [endpoints](docs/endpoints.md) · [blocks](docs/blocks.md) · [quirks](docs/quirks.md) ·
[transports](docs/transports.md) · [official API and MCP](docs/official-api.md) · [terms](docs/terms.md)

MIT license.
