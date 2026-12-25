# Mailchimp terms: what we found

Read in late 2026: [Standard Terms of Use](https://mailchimp.com/legal/terms/),
[Acceptable Use Policy](https://mailchimp.com/legal/acceptable_use/),
[API Use Policy](https://mailchimp.com/legal/api_use/). This is not legal advice.

- We saw no sentence that bans browser automation or scripting of your own account by name.
- The Acceptable Use Policy says you may not "decipher, decompile, disassemble, or reverse engineer any of the Software". This project exists to make agents more efficient at using the editor in your own account. It contains no Mailchimp source code, but it does rely on the web app's undocumented requests and editor state, so read the clause and decide for yourself.
- The API Use Policy covers the public APIs: access them with OAuth or an API key, never by asking for a password, and do not reverse engineer. The private requests used here are not those APIs.
- Mailchimp can suspend an account at any time, with or without cause.

So the risk is real: an account could be limited. Decide with the account owner before using this on an account that matters.
