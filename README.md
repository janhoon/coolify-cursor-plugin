# Coolify

Cursor plugin for a self-hosted [Coolify](https://coolify.io) instance. Talks to Coolify's built-in MCP at `/mcp`, adds a small REST helper for application deploy webhooks, and keeps writes on the official `/api/v1` REST surface.

## Install

### Marketplace

1. Install **Coolify** from the Cursor Marketplace.
2. Open **Plugins → Coolify → Configure**.
3. Set `COOLIFY_URL` (instance base URL, no trailing slash) and `COOLIFY_TOKEN` (Keys & Tokens / API).
4. Reload the window if MCP tools do not appear.

### Local (development)

```
git clone https://github.com/janhoon/coolify-cursor-plugin.git ~/.cursor/plugins/local/coolify
```

Then **Developer: Reload Window** and configure the same two variables.

Do not paste the token into chat or commit it.

## Enable Coolify MCP

Built-in MCP is off until you turn it on:

1. Coolify → Settings → Advanced → enable MCP, or
2. Root token: `POST /api/v1/mcp/enable`

A 404 on `/mcp` usually means it is still disabled.

On Coolify 4.3 the built-in MCP is mostly read-only (apps, servers, projects, services). Deploy, restart, env create/update, and logs go through `/api/v1` as described in the operate-coolify skill. Later Coolify versions expose more MCP tools; use whatever the live `/mcp` actually lists.

## Components

| Kind | Name | What it does |
| :--- | :--- | :--- |
| MCP | `coolify` | Streamable HTTP to `${COOLIFY_URL}/mcp` |
| MCP | `coolify-api` | Local stdio REST helper: `application_webhook` |
| Skill | `operate-coolify` | List, deploy, restart, set env, webhooks, and read logs without leaking secrets |
| Rule | `coolify-ops` | Always-on house rules |
| Command | `coolify-status` | Instance version plus application/service health |
| Command | `coolify-deploy` | Deploy one resource by UUID |
| Command | `coolify-webhook` | Check whether an app's built-in deploy webhook exists |

## Secrets

Never print token values, OIDC client secrets, env values, or webhook URLs/tokens. Report key names, locked/unlocked, webhook exists yes/no, and git provider names only.

Use `application_webhook` (not `get_application`, not the dashboard) to see if Coolify's built-in deploy webhook is present. Built-in MCP redacts `manual_webhook_secret_*`. Pass `reveal=true` only when the caller must put the URL in a CI secret; even then do not echo URL or token in chat.
