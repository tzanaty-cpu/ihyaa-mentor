# Security

Report a vulnerability privately to the maintainers (not in a public issue).

Design notes are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#data-protection). In short:
field-level AES-256-GCM encryption for all personal content, hashed tokens, database
sessions with httpOnly cookies, rate limits on sign-in and messages, nonce CSP, origin
checks on API writes, and a secret-protected cron endpoint.

Never commit `.env.local` or any key. Rotate `DATA_ENCRYPTION_KEYS` by adding a new key first.
