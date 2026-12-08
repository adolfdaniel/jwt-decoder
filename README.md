# Offline JWT decoder

A single-file JWT inspector. Open `index.html` directly in your browser;
no server, installation, internet connection, or build step is needed.

## Features

- Decode JWT headers and payloads, including Unicode.
- Accept a token with or without a `Bearer` prefix.
- Inspect expiration, not-before, issued-at, issuer, subject, and audience claims.
- Clear the input and results, or load a built-in dummy example.
- Use on desktop or mobile with no external assets or dependencies.

## Privacy and limitations

The application makes no network requests and uses no cookies, browser storage,
analytics, remote fonts, or external scripts. A Content Security Policy blocks
network connections and external resources. It never follows token-supplied URLs
or fetches public keys. Tokens are held in page memory; the application clears
its input and results on page hide/show, including back/forward navigation.

This is **decoding, not signature verification**. Displayed claims are untrusted,
even when the token is not expired. Time annotations use your computer's clock.
Encrypted JWTs (JWE) and unencoded JWS payloads are not supported. Input is limited
to 100,000 token characters.

These controls do not protect against a compromised browser, extensions that can
read pages, OS-level monitoring, or a modified copy of this file. Browser
autocomplete is disabled as a hint, not a guarantee. Clear sensitive data when
finished, including your clipboard if appropriate. Clearing does not guarantee
secure erasure from memory.

## Development

Edit `index.html` and reopen or reload it. There are no runtime dependencies.
Node.js 22 or later is needed only to run the tests:

```sh
npm test
```

WASM is unnecessary: decoding uses native Base64URL conversion, `TextDecoder`,
and `JSON.parse`. Signature verification could later use the browser's Web Crypto
API for supported algorithms, without introducing a server.
