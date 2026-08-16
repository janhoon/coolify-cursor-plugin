---
name: coolify-deploy
description: Deploy one Coolify application or service by UUID, then prove public health. Never print secrets.
---

# Coolify deploy

1. Load the operate-coolify skill.
2. Need a Coolify UUID. If the user named a resource, list via MCP or `GET /api/v1/applications` (and services) and match by name.
3. Confirm the target UUID and name in one sentence, then `POST /api/v1/deploy` with `{"uuid":"<uuid>"}`.
4. Watch deployment status (`GET /api/v1/deployments` or application deployments). On failure, pull logs (`GET /api/v1/applications/{uuid}/logs`) and quote the error, not secrets.
5. Prove the public health URL for that resource. JSON or plain text is a pass; an unexpected SPA HTML 200 is a fail.
