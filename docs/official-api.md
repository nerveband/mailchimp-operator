# Official API and MCP server

From public docs, late 2026. None of it was tested here (no API key was created).

- Marketing API `PUT /campaigns/{id}/content` sets the **whole email** from `html`, `plain_text`, a URL or a template. It has no block operations.
- `POST /templates` creates Classic templates only.
- `POST /campaigns` accepts `content_type: multichannel`, but there is no call to fill its blocks.
- `POST /campaigns/{id}/actions/replicate` copies a campaign. Whether the copy keeps native blocks is unverified (the web app's copy does).
- The official [Mailchimp MCP server](https://mailchimp.com/developer/mcp) uses OAuth and can draft, set settings, set content from HTML or a template, test and schedule. No block operations.

Use the official route for anything it covers (reports, audiences, settings, sending by a person).
This tool exists for the one thing it does not cover: editing native blocks.
