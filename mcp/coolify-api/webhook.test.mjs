import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultPayloadLeaksSecrets,
  encodeToolResult,
  summarizeApplicationWebhook,
} from "./webhook.mjs";

const APP = {
  uuid: "app-uuid-1",
  name: "List API",
  manual_webhook_secret_github: "gh-secret-token-value",
  manual_webhook_secret_gitlab: "gl-secret-token-value",
  manual_webhook_secret_bitbucket: "",
  manual_webhook_secret_gitea: null,
};

const BASE = "https://coolify.example.com";

test("default get omits URL and token", () => {
  const result = summarizeApplicationWebhook(APP, { reveal: false, baseUrl: BASE });
  assert.equal(result.data.exists, true);
  assert.equal(result.data.uuid, "app-uuid-1");
  assert.deepEqual(result.data.providers, ["github", "gitlab"]);
  assert.equal(result.data.secrets_readable, true);
  assert.equal("urls" in result.data, false);
  assert.equal("tokens" in result.data, false);
  assert.equal(defaultPayloadLeaksSecrets(result, APP), false);
  const encoded = encodeToolResult(result);
  assert.equal(encoded.includes("gh-secret-token-value"), false);
  assert.equal(encoded.includes("https://"), false);
});

test("list-shaped default still has no secrets when action is attached by the server", () => {
  const result = summarizeApplicationWebhook(APP, { reveal: false, baseUrl: BASE });
  result.data.action = "list";
  assert.equal(defaultPayloadLeaksSecrets(result, APP), false);
});

test("missing secret fields means secrets are not readable", () => {
  const result = summarizeApplicationWebhook(
    { uuid: "app-uuid-1", name: "Hidden" },
    { reveal: false, baseUrl: BASE },
  );
  assert.equal(result.data.exists, true);
  assert.deepEqual(result.data.providers, []);
  assert.equal(result.data.secrets_readable, false);
  assert.equal(defaultPayloadLeaksSecrets(result), false);
});

test("reveal includes URLs and tokens plus a do-not-echo warning", () => {
  const result = summarizeApplicationWebhook(APP, { reveal: true, baseUrl: BASE });
  assert.equal(result.data.reveal, true);
  assert.equal(result.data.do_not_echo, true);
  assert.match(String(result.data.warning), /must not echo/i);
  assert.equal(
    result.data.urls.deploy,
    "https://coolify.example.com/api/v1/deploy?uuid=app-uuid-1&force=false",
  );
  assert.equal(
    result.data.urls.github,
    "https://coolify.example.com/webhooks/source/github/events/manual",
  );
  assert.equal(result.data.tokens.github, "gh-secret-token-value");
  assert.equal(result.data.tokens.gitlab, "gl-secret-token-value");
  assert.equal("bitbucket" in result.data.urls, false);
  assert.equal("gitea" in result.data.tokens, false);
});

test("empty uuid is exists=false", () => {
  const result = summarizeApplicationWebhook({}, { reveal: false, baseUrl: BASE });
  assert.equal(result.data.exists, false);
  assert.equal(result.data.uuid, "");
});
