const PROVIDERS = /** @type {const} */ ([
  "github",
  "gitlab",
  "bitbucket",
  "gitea",
]);

const SECRET_FIELDS = {
  github: "manual_webhook_secret_github",
  gitlab: "manual_webhook_secret_gitlab",
  bitbucket: "manual_webhook_secret_bitbucket",
  gitea: "manual_webhook_secret_gitea",
};

const REVEAL_WARNING =
  "MCP client must not echo webhook URLs or tokens to users. Store them only in a CI secret store.";

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPresentSecret(value) {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * @param {string} baseUrl
 * @returns {string}
 */
function normalizeBaseUrl(baseUrl) {
  return String(baseUrl || "").replace(/\/+$/, "");
}

/**
 * Coolify 4.3 applications always have a deploy webhook URL of this shape.
 * Manual git webhook URLs are only usable when the matching secret exists.
 *
 * @param {string} baseUrl
 * @param {string} uuid
 * @param {(typeof PROVIDERS)[number]} provider
 */
function webhookUrls(baseUrl, uuid, provider) {
  const root = normalizeBaseUrl(baseUrl);
  return {
    deploy: `${root}/api/v1/deploy?uuid=${encodeURIComponent(uuid)}&force=false`,
    manual: `${root}/webhooks/source/${provider}/events/manual`,
  };
}

/**
 * Build the agent-facing payload. Default output never includes URLs or secret values.
 *
 * @param {Record<string, unknown>} application
 * @param {{ reveal?: boolean, baseUrl: string }} options
 */
export function summarizeApplicationWebhook(application, options) {
  const uuid = typeof application.uuid === "string" ? application.uuid : "";
  const reveal = options.reveal === true;
  const baseUrl = normalizeBaseUrl(options.baseUrl);

  /** @type {string[]} */
  const providers = [];
  let secretsReadable = false;

  for (const provider of PROVIDERS) {
    const field = SECRET_FIELDS[provider];
    if (!(field in application)) {
      continue;
    }
    secretsReadable = true;
    if (isPresentSecret(application[field])) {
      providers.push(provider);
    }
  }

  const exists = uuid !== "";

  /** @type {Record<string, unknown>} */
  const data = {
    exists,
    uuid,
    providers,
    secrets_readable: secretsReadable,
  };

  if (typeof application.name === "string" && application.name !== "") {
    data.name = application.name;
  }

  if (!reveal) {
    return { data };
  }

  /** @type {Record<string, string>} */
  const urls = {};
  /** @type {Record<string, string>} */
  const tokens = {};

  if (exists && baseUrl) {
    urls.deploy = webhookUrls(baseUrl, uuid, "github").deploy;
  }

  for (const provider of PROVIDERS) {
    const field = SECRET_FIELDS[provider];
    if (!isPresentSecret(application[field])) {
      continue;
    }
    if (baseUrl) {
      urls[provider] = webhookUrls(baseUrl, uuid, provider).manual;
    }
    tokens[provider] = /** @type {string} */ (application[field]);
  }

  data.reveal = true;
  data.do_not_echo = true;
  data.warning = REVEAL_WARNING;
  if (Object.keys(urls).length > 0) {
    data.urls = urls;
  }
  if (Object.keys(tokens).length > 0) {
    data.tokens = tokens;
  }

  return { data };
}

/**
 * @param {unknown} output
 * @returns {string}
 */
export function encodeToolResult(output) {
  return JSON.stringify(output);
}

/**
 * True when a default (reveal=false) payload leaked a URL or token-shaped value.
 *
 * @param {unknown} output
 * @param {Record<string, unknown>} [application]
 */
export function defaultPayloadLeaksSecrets(output, application) {
  const encoded = encodeToolResult(output);
  if (/https?:\/\//i.test(encoded)) {
    return true;
  }
  if (encoded.includes("/api/v1/deploy") || encoded.includes("/webhooks/source/")) {
    return true;
  }
  if (encoded.includes("manual_webhook_secret_")) {
    return true;
  }
  if (!application) {
    return false;
  }
  for (const provider of PROVIDERS) {
    const value = application[SECRET_FIELDS[provider]];
    if (isPresentSecret(value) && encoded.includes(/** @type {string} */ (value))) {
      return true;
    }
  }
  return false;
}

export { PROVIDERS, SECRET_FIELDS, REVEAL_WARNING };
