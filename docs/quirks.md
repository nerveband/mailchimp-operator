# Quirks

- The first page load can bounce to the login page even when signed in. Open the campaigns list first and retry.
- The editor state is found by walking React internals for a reducer with `editor.doc` and `history`. A Mailchimp release can break this; the tool then fails before writing.
- The builder takes 9 s or more to load. Load it once per run.
- It stamps `ROOT.metadata` and measures `outlookWidth/outlookHeight` on buttons by itself. Comparisons ignore them.
- A direct save while the builder is open makes that tab fail with "We were unable to save at this time".
- New blocks copy the style of the first block of the same type (or `like`). Logo blocks keep their own slot fields, which are not copied.
- The canvas is an `about:srcdoc` iframe; blocks carry `data-block-id` (sometimes on two nested elements).
- A copied campaign keeps the original's audience. Check recipients by hand before anyone sends it.
- Uploaded images stay in the content library, even if the draft is deleted.
- A stock template can be made into a campaign through `create-campaign`; the URL `/campaigns/create?...multichannel_template=` returned a 500 and left an untitled draft behind.
- On load the builder adds empty `href` fields that are not saved until the next change.
- A draft made from a stock template starts with the whole audience selected. Treat every draft as sendable and delete test drafts when done.
