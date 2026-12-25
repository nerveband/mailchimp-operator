# Commands and plan reference

## Commands

Run from the repo root. `runs/` and `config/local.json` are found relative to the current folder.

| Command | Does | Notes |
| --- | --- | --- |
| `check PLAN [--design FILE]` | offline check | with `--design`, also rehearses every op against a snapshot. Exit 0 or 1 |
| `read ID [--out FILE]` | title, status, subject, preview text and block list | works on any new-builder campaign, approved or not. `--out` saves the full design |
| `run PLAN [--shot FILE] [--no-reopen]` | applies the plan | `--no-reopen` skips the reopen, canvas and button-label checks, **and the screenshot** |
| `new TITLE [--template ID]` | makes a sandbox draft | adds `Agent Testing - ` to the title. Default template is `9`. Whole audience is preselected |
| `preview ID --out FILE` | saves the rendered HTML | read only |
| `delete ID` | deletes a draft | only titles starting `Agent Testing - `, even if the id is in `approvedDrafts` |

`check`, `read`, `new`, `preview` and `delete` exit 1 on an error; wrong usage exits 2. `run` exits with the verdict's code (see the README).

## Config

`config/local.json`, or the path in `MAILCHIMP_OP_CONFIG`.

| Key | Meaning |
| --- | --- |
| `baseUrl` | `https://<dc>.admin.mailchimp.com`, taken from your address bar |
| `aside.profile` | Aside profile to use; `null` for the default |
| `aside.ssh` | SSH host that runs Aside; `null` for this machine. Files are still read and saved locally |
| `approvedDrafts` | ids of real drafts the tool may write to |

## Selectors

An object that must match exactly one content block, or `"$name"` for a block added earlier in the plan.

| Key | Matches |
| --- | --- |
| `id` | the number from `read` |
| `uniqueId` | the builder's own id, in the saved snapshot |
| `type` | upper case, for example `TEXT` |
| `text` | case-sensitive part of the block's text. For images and video it is the alt text; for code, the HTML without tags |
| `nth` | position among the matches, from 0, applied last |

Unknown keys are **ignored**, not refused: `{"typ":"BUTTON","nth":0}` selects the first block of any type.

## Ops

Ops run in order. Each sees the result of the one before.

| Op | Fields | Notes |
| --- | --- | --- |
| `replaceText` | `block`, `find`, `replace` | TEXT, BUTTON or CODE. Case-sensitive, every match in the block. Works across bold or linked words; the first part's style wins. Does not change link addresses, except in CODE |
| `setText` | `block`, `paragraphs` | TEXT only. Replaces the whole block |
| `setButton` | `block`, `text`, `href`, `style`, `padding` | give at least one |
| `setStyle` | `block`, `style`, `href` | `href` on BUTTON, IMAGE or EMAIL_VIDEO |
| `setSpacing` | `block`, `padding` | sides you leave out keep their value |
| `setImage` | `block`, `src` or `file`, `alt`, `href`, `width`, `height`, `displayWidth` | see Images |
| `addBlock` | `type`, one of `after`/`before`, optional `like`, `name`, `style`, `padding`, and content | TEXT needs `paragraphs`, BUTTON `text` and `href`, IMAGE `src` or `file`, CODE `html`. SPACER takes `height` |
| `moveBlock` | `block`, one of `after`/`before` | |
| `deleteBlock` | `block` | |

### Text

Each string in `paragraphs` is one paragraph. `**bold**` and `[label](url)` work; nothing else does (no italics, lists, headings or line breaks). A bold link does not work: `**[label](url)**` comes out as literal text. New paragraphs copy the font of the old paragraph in the same position, or the last one. Links open in a new tab. Merge tags such as `*|FNAME|*` pass through as typed.

### Links

`href` and `src` must start with `http://`, `https://`, `mailto:`, `tel:` or a merge tag (`*|`). They cannot be cleared with an empty string. Links written inside `paragraphs` are **not** checked.

### Style

Keys: `backgroundColor`, `color`, `borderColor`, `borderRadius`, `alignSelf`, `textAlign`, `height`, `style`.

They are written to the block as given. Values are not checked, and a key the block type does not use may do nothing. Only `backgroundColor` and `color` on buttons were tested in Mailchimp. Look at the screenshot after using any other.

### Spacing

`padding` takes `top`, `bottom`, `left`, `right`, from 0 to 200.

### Images

- `file` is a path relative to the current folder: png, jpg or gif, up to 10 MB. It goes to the content library under its own name and stays there. A plan run twice uploads twice.
- `width` and `height` are the file's real size. An upload fills them in; with `src`, give them yourself.
- `displayWidth` is the width shown in the email.
- Replacing an image keeps the old alt text and link unless you give new ones.

### New blocks

A new block copies the first block of its type, or the one in `like`, including padding, color and link. An IMAGE therefore inherits the old `alt` and `href` unless you set them.

## What a run writes

In `runs/`: `<time>.jsonl` (a journal, written before each change) and `<time>.before.json` (the design before the run). There is no restore command. Images upload as their op runs, so a failed run can leave files in the content library.

**The builder saves while a run is in progress.** If op 4 is `rejected`, ops 1 to 3 may already be saved. Read the draft before writing the next plan.

## Not covered

Subject, preview text, audience, plain-text version, email-wide styles, columns, sections, saved templates, undo, and social, video, survey or product blocks. Whether Mailchimp refreshes the plain-text version after a run was not tested, so check it by hand.
