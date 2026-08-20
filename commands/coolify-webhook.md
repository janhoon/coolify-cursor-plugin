---
name: coolify-webhook
description: Check whether a Coolify application's built-in deploy webhook exists. Never print the URL or token.
---

# Coolify webhook

1. Load the operate-coolify skill.
2. Need a Coolify application UUID. If the user named a resource, list via MCP or `GET /api/v1/applications` and match by name.
3. Call `application_webhook` with `{ "uuid": "<uuid>", "action": "get" }`. Leave `reveal` unset.
4. Reply with exists yes/no, the uuid, and provider names (github/gitlab/bitbucket/gitea) when secrets are present. No URL, no token, no `manual_webhook_secret_*` values.
5. Only pass `reveal=true` when the user explicitly needs the webhook URL for a CI secret store. Do not print that URL or token in chat.
