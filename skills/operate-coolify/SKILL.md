---
name: operate-coolify
description: Operate a self-hosted Coolify instance via built-in MCP and /api/v1. Use when listing apps, deploying, restarting, reading logs, checking health, checking deploy webhooks, or setting env vars (never print values).
---

# Operate Coolify

## Auth

- Base URL from plugin variable `COOLIFY_URL` (no trailing slash).
- Token from plugin variable `COOLIFY_TOKEN`. Header: `Authorization: Bearer <token>` and `Accept: application/json`.
- Never print the token, any env/OIDC secret, or webhook URLs/tokens.

## Read first

Prefer Coolify MCP tools on `${COOLIFY_URL}/mcp` for inventory (servers, projects, applications, services, databases).

If MCP is 404, it is disabled. Enable in Settings → Advanced, or `POST ${COOLIFY_URL}/api/v1/mcp/enable` with a root token. Then retry MCP.

REST fallbacks (official `/api/v1`):

- `GET /api/v1/version`
- `GET /api/v1/health` (public, often plain `OK`)
- `GET /api/v1/applications`
- `GET /api/v1/applications/{uuid}`
- `GET /api/v1/applications/{uuid}/envs` (names only in the reply)
- `GET /api/v1/applications/{uuid}/logs`
- `GET /api/v1/services`
- `GET /api/v1/projects`
- `GET /api/v1/deployments`

## Application deploy webhook

Coolify 4.3.x applications already have a built-in deploy webhook (`manual_webhook_secret_github|gitlab|bitbucket|gitea`). Built-in MCP `get_application` strips those fields. Do not scrape the dashboard.

Use MCP `application_webhook` on `coolify-api`:

- Required: `uuid`
- Optional: `action` = `get` | `list` (same resource: one application)
- Optional: `reveal` (default `false`)

Default reply to the user: exists yes/no, resource uuid, provider names when secrets are present. No URL, no token.

Set `reveal=true` only when the caller explicitly needs the URL for a CI secret. The tool still returns values to the MCP client; the client must not echo URL or token to the user. Do not log secrets.

## Writes

Use REST unless the live MCP already has the tool:

- Deploy: `POST /api/v1/deploy` with JSON `{"uuid":"<app-or-service-uuid>"}`
- Start / restart / stop app: `POST /api/v1/applications/{uuid}/start|restart|stop`
- Same verbs exist on `/api/v1/services/{uuid}/...`
- Create/update env: official application or service env endpoints. Send the value, then confirm only the key name and locked/unlocked. Never echo the value back.

After a deploy, wait and prove health on the resource's public URL. Do not trust the Coolify "Running" badge alone when Traefik path-stripping is in play.

## Health proof

- Prefer a JSON or plain-text health body over an HTML 200 (an SPA can steal `/` and `/health`).
- If the public path is `/api/...` and the proxy strips `/api`, the container route is the suffix. Prove it from the public URL, not an in-container path.

## Footguns

- Coolify UI "unsaved changes" + Save can restore a broken start command.
- PathPrefix(`/api`) may strip `/api` before the container.
- Do not write secrets to disk. Coolify unlocked env is the store.
