#!/usr/bin/env node
import { Buffer } from "node:buffer";
import process from "node:process";
import { summarizeApplicationWebhook } from "./webhook.mjs";

const SERVER_NAME = "coolify-api";
const SERVER_VERSION = "0.3.0";
const PROTOCOL_VERSION = "2024-11-05";

const TOOL_NAME = "application_webhook";
const TOOL_DESCRIPTION =
  "List or get Coolify's built-in application deploy webhook via REST GET /api/v1/applications/{uuid}. Default: exists yes/no, resource uuid, provider names when manual_webhook_secret_* values are present. Never prints URL or token unless reveal=true. Even then the MCP client must not echo URL or token to users — CI secret stores only. Do not log secrets.";

/**
 * @param {string} message
 */
function logInfo(message) {
  process.stderr.write(`[${SERVER_NAME}] ${message}\n`);
}

/**
 * @returns {{ url: string, token: string }}
 */
function requireConfig() {
  const url = String(process.env.COOLIFY_URL || "").replace(/\/+$/, "");
  const token = String(process.env.COOLIFY_TOKEN || "");
  if (!url) {
    throw new Error("COOLIFY_URL is not set");
  }
  if (!token) {
    throw new Error("COOLIFY_TOKEN is not set");
  }
  return { url, token };
}

/**
 * @param {unknown} action
 * @returns {"get" | "list"}
 */
function parseAction(action) {
  if (action === undefined || action === null || action === "") {
    return "get";
  }
  if (action === "get" || action === "list") {
    return action;
  }
  throw new Error("action must be get or list");
}

/**
 * @param {unknown} reveal
 */
function parseReveal(reveal) {
  return reveal === true;
}

/**
 * @param {string} uuid
 * @param {string} baseUrl
 * @param {string} token
 * @returns {Promise<Record<string, unknown>>}
 */
async function fetchApplication(uuid, baseUrl, token) {
  const endpoint = `${baseUrl}/api/v1/applications/${encodeURIComponent(uuid)}`;
  const response = await fetch(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  if (response.status === 404) {
    throw new Error(`Application [${uuid}] not found.`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error("Coolify API authentication failed.");
  }
  if (!response.ok) {
    throw new Error(`Coolify API returned HTTP ${response.status}.`);
  }

  const body = await response.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Coolify API returned an unexpected application payload.");
  }
  return /** @type {Record<string, unknown>} */ (body);
}

/**
 * @param {Record<string, unknown>} args
 */
async function handleApplicationWebhook(args) {
  const uuid = typeof args.uuid === "string" ? args.uuid.trim() : "";
  if (!uuid) {
    throw new Error("uuid is required.");
  }

  const action = parseAction(args.action);
  const reveal = parseReveal(args.reveal);
  const { url, token } = requireConfig();
  const application = await fetchApplication(uuid, url, token);
  const result = summarizeApplicationWebhook(application, {
    reveal,
    baseUrl: url,
  });

  // list and get are the same resource: the built-in webhook(s) on one app.
  result.data.action = action;
  return result;
}

function toolsList() {
  return {
    tools: [
      {
        name: TOOL_NAME,
        description: TOOL_DESCRIPTION,
        inputSchema: {
          type: "object",
          properties: {
            uuid: {
              type: "string",
              description: "Application UUID.",
            },
            action: {
              type: "string",
              description: "get | list (default get). Both inspect one application uuid.",
              enum: ["get", "list"],
            },
            reveal: {
              type: "boolean",
              description:
                "If true, include webhook URL and token for CI secret storage. MCP clients must not echo these to users. Default false.",
            },
          },
          required: ["uuid"],
          additionalProperties: false,
        },
      },
    ],
  };
}

/**
 * @param {unknown} id
 * @param {unknown} result
 */
function ok(id, result) {
  return { jsonrpc: "2.0", id, result };
}

/**
 * @param {unknown} id
 * @param {number} code
 * @param {string} message
 */
function fail(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/**
 * @param {Record<string, unknown>} message
 */
async function handleMessage(message) {
  const method = message.method;
  const id = "id" in message ? message.id : undefined;

  if (method === "initialize") {
    return ok(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
    });
  }

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }

  if (method === "ping") {
    return ok(id, {});
  }

  if (method === "tools/list") {
    return ok(id, toolsList());
  }

  if (method === "tools/call") {
    const params = /** @type {Record<string, unknown>} */ (message.params || {});
    const name = params.name;
    const args =
      params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
        ? /** @type {Record<string, unknown>} */ (params.arguments)
        : {};

    if (name !== TOOL_NAME) {
      return fail(id, -32601, `Unknown tool: ${String(name)}`);
    }

    try {
      const result = await handleApplicationWebhook(args);
      return ok(id, {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
      });
    } catch (error) {
      const text = error instanceof Error ? error.message : "Webhook lookup failed.";
      logInfo(`tool error: ${text}`);
      return ok(id, {
        content: [{ type: "text", text }],
        isError: true,
      });
    }
  }

  if (id === undefined) {
    return null;
  }
  return fail(id, -32601, `Unknown method: ${String(method)}`);
}

/**
 * @param {unknown} payload
 */
function serializeMessage(payload) {
  const json = JSON.stringify(payload);
  return `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n${json}`;
}

class ReadBuffer {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  /**
   * @param {Buffer} chunk
   */
  append(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
  }

  /**
   * @returns {Record<string, unknown> | null}
   */
  read() {
    const headerEnd = this.buffer.indexOf("\r\n\r\n");
    if (headerEnd !== -1) {
      const header = this.buffer.subarray(0, headerEnd).toString("utf8");
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        throw new Error("Missing Content-Length header");
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) {
        return null;
      }
      const body = this.buffer.subarray(start, start + length).toString("utf8");
      this.buffer = this.buffer.subarray(start + length);
      return JSON.parse(body);
    }

    const nl = this.buffer.indexOf("\n");
    if (nl === -1) {
      return null;
    }
    const line = this.buffer.subarray(0, nl).toString("utf8").trim();
    this.buffer = this.buffer.subarray(nl + 1);
    if (!line) {
      return this.read();
    }
    return JSON.parse(line);
  }
}

async function main() {
  try {
    requireConfig();
  } catch (error) {
    logInfo(error instanceof Error ? error.message : "invalid config");
    process.exit(1);
  }

  const reader = new ReadBuffer();

  process.stdin.on("data", async (chunk) => {
    try {
      reader.append(chunk);
      for (;;) {
        const message = reader.read();
        if (!message) {
          break;
        }
        const response = await handleMessage(message);
        if (response) {
          process.stdout.write(serializeMessage(response));
        }
      }
    } catch (error) {
      logInfo(error instanceof Error ? error.message : "stdio parse error");
    }
  });

  process.stdin.on("end", () => {
    process.exit(0);
  });
}

main();
