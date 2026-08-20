# Changelog

## 0.3.0 — 2026-08-20

- Add `coolify-api` stdio MCP with `application_webhook` (REST `GET /api/v1/applications/{uuid}`).
- Default webhook output is exists / uuid / provider names only. `reveal=true` is for CI secret storage; clients must not echo URL or token.

## 0.2.0 — 2026-08-16

- Genericize for marketplace: no instance URL default, no host-specific inventory.
- Add homepage and repository metadata.
- README covers marketplace install plus local clone.

## 0.1.0 — 2026-08-16

- Initial scaffold: Coolify MCP, operate-coolify skill, house rules, status and deploy commands.
