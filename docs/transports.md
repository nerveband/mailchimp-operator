# Transports

A transport is six methods: `open(url)`, `goto(url)`, `url()`, `evaluate(fn, arg)`,
`screenshot(path)`, `close()`. `evaluate` functions are self-contained. Nothing else in the
tool knows which browser it is.

## Aside (included)

Runs one `aside mcp` process (locally or over SSH) and uses its `repl` tool, so a run is one
persistent session in your signed-in profile. Large results are fetched in chunks. It opens its own tab and closes it.

## cloak-agent (not included)

Checked on a public login page only: named sessions keep a browser alive, `open` and `eval`
work, and `eval` took about 50 ms. It would fit the same six methods. It would need its own
Mailchimp sign-in, which was not tried, so editor behaviour under it is unverified.
