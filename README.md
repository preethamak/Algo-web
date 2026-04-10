## Algo Secure Web App

Next.js app for contract scanning, CLI-assisted analysis, and report tracking.

## Local Development

1. Install dependencies:

```bash
npm install
```

2. Configure environment:

```bash
cp .env.example .env.local
```

3. Run dev server:

```bash
npm run dev
```

## Production Requirements

The `/api/cli-scan` route executes the `algosec` CLI on the server. Production must provide a runnable CLI binary.

- Install `algo-secure` in the production host environment.
- Set `ALGOSEC_CLI_CMD` to the absolute binary path (recommended).

Example:

```bash
ALGOSEC_CLI_CMD=/opt/algo-secure/.venv/bin/algosec
```

If `ALGOSEC_CLI_CMD` is not set, the server tries:

1. `$VIRTUAL_ENV/bin/algosec`
2. `./.venv/bin/algosec` (from app root)
3. `../.venv/bin/algosec`
4. `algosec` from `PATH`

If none are available, the API returns internal fallback scan output.

## Vercel Deployment Checklist

1. Set these environment variables in Vercel project settings:

```bash
ALGOSEC_CLI_CMD=algosec
```

Optional (for writable runtime data file location):

```bash
ALGOSEC_DATA_FILE=/tmp/algosec-db.json
```

2. Billing + entitlement flow:
- `/api/entitlement/verify` validates paid tiers using on-chain local state.
- Billing page issues a CLI API key for paid tiers (Auditor/Developer).

3. CLI integration:
- `POST /api/cli-scan` supports API key auth via `Authorization: Bearer <key>` or `x-api-key`.
- Billing page shows the issued key after purchase.

4. Important persistence note:
- Default server data store is file-based and uses `/tmp` at runtime.
- On Vercel serverless, `/tmp` is ephemeral. For durable multi-instance persistence, migrate to a hosted DB/KV.

## Build

```bash
npm run build
npm run start
```
