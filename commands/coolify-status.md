---
name: coolify-status
description: Snapshot Coolify version plus application and service health. Never print secrets.
---

# Coolify status

1. Load the operate-coolify skill.
2. `GET ${COOLIFY_URL}/api/v1/version` and `GET ${COOLIFY_URL}/api/v1/health`.
3. Prefer MCP to list applications/services and their status. Fall back to `GET /api/v1/applications` and `GET /api/v1/services`.
4. For each resource that has a public FQDN, hit its health URL. Report status and body kind (JSON / text / HTML) only.
5. Reply in a few lines: Coolify version, each host's status, any failed deploys. No tokens, no env values.
