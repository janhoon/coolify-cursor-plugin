import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.join(here, "server.mjs");

const FAKE_APP = {
  uuid: "cyyzbbzdkhimu2i6ajlwb6tp",
  name: "List API",
  manual_webhook_secret_github: "super-secret-github-token",
  manual_webhook_secret_gitlab: "super-secret-gitlab-token",
  manual_webhook_secret_bitbucket: "",
  manual_webhook_secret_gitea: null,
};

/**
 * @param {unknown} payload
 */
function encode(payload) {
  const json = JSON.stringify(payload);
  return `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n${json}`;
}

class Reader {
  constructor() {
    this.buffer = Buffer.alloc(0);
    this.messages = [];
  }

  /**
   * @param {Buffer} chunk
   */
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        return;
      }
      const header = this.buffer.subarray(0, headerEnd).toString("utf8");
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        return;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) {
        return;
      }
      const body = this.buffer.subarray(start, start + length).toString("utf8");
      this.buffer = this.buffer.subarray(start + length);
      this.messages.push(JSON.parse(body));
    }
  }
}

async function withFakeCoolify(run) {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith("/api/v1/applications/") && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(FAKE_APP));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("expected tcp address");
  }
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
  }
}

/**
 * @param {string} baseUrl
 * @param {unknown[]} requests
 */
async function rpc(baseUrl, requests) {
  const child = spawn(process.execPath, [serverPath], {
    env: {
      ...process.env,
      COOLIFY_URL: baseUrl,
      COOLIFY_TOKEN: "test-api-token",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const reader = new Reader();
  child.stdout.on("data", (chunk) => reader.push(chunk));
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });

  try {
    for (const request of requests) {
      child.stdin.write(encode(request));
    }
    const deadline = Date.now() + 4000;
    while (reader.messages.length < requests.filter((r) => r.id !== undefined).length) {
      if (Date.now() > deadline) {
        throw new Error(`timeout waiting for RPC. stderr=${stderr}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return { messages: reader.messages, stderr };
  } finally {
    child.kill("SIGTERM");
  }
}

test("tools/list exposes application_webhook", async () => {
  await withFakeCoolify(async (baseUrl) => {
    const { messages } = await rpc(baseUrl, [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
    ]);
    const listed = messages[1].result.tools.map((tool) => tool.name);
    assert.deepEqual(listed, ["application_webhook"]);
  });
});

test("default tool result contains no token or URL", async () => {
  await withFakeCoolify(async (baseUrl) => {
    const { messages, stderr } = await rpc(baseUrl, [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "application_webhook",
          arguments: { uuid: FAKE_APP.uuid, action: "get" },
        },
      },
    ]);
    const payload = messages[1].result;
    const text = payload.content[0].text;
    const parsed = JSON.parse(text);
    assert.equal(parsed.data.exists, true);
    assert.equal(parsed.data.uuid, FAKE_APP.uuid);
    assert.deepEqual(parsed.data.providers, ["github", "gitlab"]);
    assert.equal(text.includes("super-secret-github-token"), false);
    assert.equal(text.includes("super-secret-gitlab-token"), false);
    assert.equal(text.includes("/api/v1/deploy"), false);
    assert.equal(text.includes("/webhooks/source/"), false);
    assert.equal(text.includes("http://"), false);
    assert.equal(stderr.includes("super-secret-github-token"), false);
    assert.equal(stderr.includes("test-api-token"), false);
  });
});

test("reveal=true is documented as do-not-echo", async () => {
  await withFakeCoolify(async (baseUrl) => {
    const { messages } = await rpc(baseUrl, [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "application_webhook",
          arguments: { uuid: FAKE_APP.uuid, reveal: true },
        },
      },
    ]);
    const parsed = JSON.parse(messages[1].result.content[0].text);
    assert.equal(parsed.data.do_not_echo, true);
    assert.match(parsed.data.warning, /must not echo/);
    assert.equal(typeof parsed.data.urls.deploy, "string");
    assert.equal(parsed.data.tokens.github, FAKE_APP.manual_webhook_secret_github);
  });
});
