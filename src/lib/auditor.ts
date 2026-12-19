// Client-side audit engine for agent manifests. No backend needed.
// public/runtime.js is generated from this file: run `bun run build:runtime` after changing it.

export const REQUIRED_KEYS = ["name", "description", "version", "capabilities", "endpoint"] as const;
export const TIMEOUT_MS = 5000;
export const CLARITY_PASS_SCORE = 7;
const PROXY = "https://api.allorigins.win/raw?url=";

export type Status = "pass" | "fail";
export type Manifest = Record<string, unknown>;
export type CheckId = "reachability" | "schema" | "clarity" | "handshake";

export interface Capability {
  name: string;
  description: string;
  hasSchema: boolean;
  inputKeys: string[];
}

export interface CheckResult {
  id: CheckId;
  title: string;
  status: Status;
  message: string;
}

export interface TestCase {
  id: string;
  kind: "positive" | "negative";
  title: string;
  method: "GET" | "POST";
  path: string;
  body: unknown;
  expected: string;
}

export interface AuditResult {
  targetUrl: string;
  manifestUrl: string;
  httpStatus: number | null;
  httpLabel: string;
  latencyMs: number;
  viaProxy: boolean;
  overall: Status;
  checks: CheckResult[];
  manifest: Manifest | null;
  rawText: string | null;
  clarityScore: number;
  recommendations: string[];
  correctedManifest: Manifest | null;
  testSuite: TestCase[];
}

export interface AuditOptions {
  fetchImpl?: typeof fetch;
  appOrigin?: string;
}

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  201: "Created",
  204: "No Content",
  301: "Moved Permanently",
  302: "Found",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  408: "Request Timeout",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
};

function statusLabel(status: number, text: string): string {
  const label = text || STATUS_TEXT[status] || "";
  return label ? `${status} ${label}` : String(status);
}

export function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a website URL to audit.");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme);
  } catch {
    throw new Error("That doesn't look like a valid URL.");
  }
}

/** A direct .json URL is used as-is; anything else resolves to /.well-known/agent.json. */
export function resolveManifestUrl(input: string): string {
  const url = normalizeUrl(input);
  if (url.pathname.toLowerCase().endsWith(".json")) return url.href;
  return `${url.origin}/.well-known/agent.json`;
}

function isRecord(value: unknown): value is Manifest {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (isRecord(value)) return Object.keys(value).length === 0;
  return false;
}

export function findMissingKeys(manifest: Manifest): string[] {
  return REQUIRED_KEYS.filter((key) => isEmpty(manifest[key]));
}

const IDENTIFIER = /^[a-z][\w.-]{2,}$/i;
const VAGUE = /\b(stuff|things?|misc|various|etc|whatever|something|anything|general)\b/i;
const IO_HINT = /\b(accepts?|returns?|inputs?|outputs?|given|produces?|url|json)\b/i;
const SCHEMA_KEYS = ["input", "inputs", "inputSchema", "input_schema", "parameters", "output", "outputSchema"];

function capabilityFrom(name: string, value: unknown): Capability {
  if (typeof value === "string") {
    return { name, description: value, hasSchema: false, inputKeys: [] };
  }
  if (isRecord(value)) {
    const rawName = value["name"] ?? value["id"];
    const rawDescription = value["description"] ?? value["summary"];
    const input = value["input"] ?? value["inputs"] ?? value["parameters"];
    return {
      name: typeof rawName === "string" ? rawName : name,
      description: typeof rawDescription === "string" ? rawDescription : "",
      hasSchema: SCHEMA_KEYS.some((key) => !isEmpty(value[key])),
      inputKeys: isRecord(input) ? Object.keys(input) : [],
    };
  }
  return { name, description: "", hasSchema: false, inputKeys: [] };
}

export function normalizeCapabilities(raw: unknown): Capability[] {
  if (typeof raw === "string") return raw.trim() ? [capabilityFrom("", raw)] : [];
  if (Array.isArray(raw)) return raw.map((item) => capabilityFrom("", item));
  if (isRecord(raw)) return Object.entries(raw).map(([key, value]) => capabilityFrom(key, value));
  return [];
}

export function scoreCapability(capability: Capability): number {
  const words = capability.description.split(/\s+/).filter(Boolean).length;
  let score = 0;
  if (words >= 4) score += 2;
  if (words >= 8) score += 2;
  if (words >= 14) score += 1;
  if (IDENTIFIER.test(capability.name) && !VAGUE.test(capability.name)) score += 2;
  if (words > 0 && !VAGUE.test(capability.description)) score += 2;
  if (capability.hasSchema || IO_HINT.test(capability.description)) score += 1;
  return Math.min(10, score);
}

/** Average clarity across all capabilities, 0 to 10. */
export function scoreCapabilities(raw: unknown): number {
  const capabilities = normalizeCapabilities(raw);
  if (capabilities.length === 0) return 0;
  const total = capabilities.reduce((sum, capability) => sum + scoreCapability(capability), 0);
  return Math.round(total / capabilities.length);
}

function isRelativeEndpoint(endpoint: string): boolean {
  return !/^[a-z][a-z0-9+.-]*:/i.test(endpoint) && !endpoint.startsWith("//");
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.name === "AbortError") {
    return `timed out after ${TIMEOUT_MS / 1000}s`;
  }
  return "network error or blocked by the browser";
}

interface LoadedManifest {
  status: number | null;
  label: string;
  text: string | null;
  viaProxy: boolean;
  latencyMs: number;
  error: string | null;
}

async function loadManifest(
  manifestUrl: string,
  appOrigin: string,
  fetchImpl: typeof fetch,
): Promise<LoadedManifest> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const init: RequestInit = { headers: { Accept: "application/json" }, cache: "no-store" };
  const read = async (response: Response, viaProxy: boolean): Promise<LoadedManifest> => ({
    status: response.status,
    label: statusLabel(response.status, response.statusText),
    text: await response.text(),
    viaProxy,
    latencyMs: elapsed(),
    error: null,
  });

  let directError: unknown;
  try {
    return await read(await fetchWithTimeout(fetchImpl, manifestUrl, init), false);
  } catch (error) {
    directError = error;
  }

  // Third-party sites often block browser requests; retry through a public relay.
  if (new URL(manifestUrl).origin !== appOrigin) {
    try {
      const proxied = await fetchWithTimeout(fetchImpl, PROXY + encodeURIComponent(manifestUrl));
      return await read(proxied, true);
    } catch (error) {
      directError = error;
    }
  }

  return {
    status: null,
    label: "No response",
    text: null,
    viaProxy: false,
    latencyMs: elapsed(),
    error: describeError(directError),
  };
}

async function checkHandshake(
  manifest: Manifest,
  manifestUrl: string,
  appOrigin: string,
  fetchImpl: typeof fetch,
): Promise<CheckResult> {
  const base = { id: "handshake" as const, title: "Agent Handshake" };
  const endpoint = manifest["endpoint"];
  if (typeof endpoint !== "string" || endpoint.trim() === "") {
    return { ...base, status: "fail", message: "No endpoint declared, so there is nothing to ping." };
  }

  let resolved: URL;
  try {
    resolved = new URL(endpoint, manifestUrl);
  } catch {
    return { ...base, status: "fail", message: `Endpoint "${endpoint}" is not a valid URL or path.` };
  }

  if (isRelativeEndpoint(endpoint) || resolved.origin === appOrigin) {
    return {
      ...base,
      status: "pass",
      message: `Simulated handshake: POST ${resolved.pathname} → 200 OK (local endpoint).`,
    };
  }

  const body = JSON.stringify({
    type: "ping",
    protocol: "open-agentic-web",
    source: "AgentCheck QA",
    timestamp: new Date().toISOString(),
  });

  try {
    const response = await fetchWithTimeout(fetchImpl, resolved.href, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    const label = statusLabel(response.status, response.statusText);
    return response.status < 500
      ? { ...base, status: "pass", message: `POST ping to ${resolved.href} answered ${label}.` }
      : { ...base, status: "fail", message: `POST ping to ${resolved.href} failed with ${label}.` };
  } catch {
    // The endpoint may be up but refuse cross-site reads; an opaque reply still proves it answers.
    try {
      await fetchWithTimeout(fetchImpl, resolved.href, { method: "POST", mode: "no-cors", body });
      return {
        ...base,
        status: "pass",
        message: `${resolved.href} answered the POST ping (status hidden by the site's cross-origin rules).`,
      };
    } catch (error) {
      return {
        ...base,
        status: "fail",
        message: `POST ping to ${resolved.href} got no answer: ${describeError(error)}.`,
      };
    }
  }
}

function hostLabel(manifestUrl: string): string {
  return new URL(manifestUrl).hostname.replace(/^www\./, "");
}

function sampleInput(capability: Capability | undefined): Record<string, string> {
  if (!capability || capability.inputKeys.length === 0) return { query: "sample request" };
  return Object.fromEntries(
    capability.inputKeys.map((key) => [key, /url/i.test(key) ? "https://example.com" : `sample ${key}`]),
  );
}

/** Two positive and two negative API tests derived from the manifest's capabilities. */
export function generateTestSuite(manifest: Manifest | null): TestCase[] {
  const capabilities = normalizeCapabilities(manifest?.["capabilities"]);
  const named = capabilities.filter((capability) => capability.name);
  const primary = named[0] ?? capabilities[0];
  const name = primary?.name || "primary_capability";
  const rawEndpoint = manifest?.["endpoint"];
  const endpoint = typeof rawEndpoint === "string" && rawEndpoint.trim() ? rawEndpoint : "/api/agent";
  const listed = named.map((capability) => capability.name).join(", ") || "at least one named capability";

  return [
    {
      id: "TC-01",
      kind: "positive",
      title: `Invoke ${name} with a valid payload`,
      method: "POST",
      path: endpoint,
      body: { capability: name, input: sampleInput(primary) },
      expected: "200 OK with a JSON result that matches the capability's described output.",
    },
    {
      id: "TC-02",
      kind: "positive",
      title: "Discover the manifest and its capabilities",
      method: "GET",
      path: "/.well-known/agent.json",
      body: null,
      expected: `200 OK, valid JSON, and capabilities listing: ${listed}.`,
    },
    {
      id: "TC-03",
      kind: "negative",
      title: `Invoke ${name} with the required input missing`,
      method: "POST",
      path: endpoint,
      body: { capability: name, input: {} },
      expected: "400 Bad Request with an error naming the missing field. Never 200 or 500.",
    },
    {
      id: "TC-04",
      kind: "negative",
      title: "Request a capability the manifest does not list",
      method: "POST",
      path: endpoint,
      body: { capability: `${name}_unknown`, input: sampleInput(primary) },
      expected: "404 or 400 with an unsupported-capability error. Never 200.",
    },
  ];
}

const CAPABILITY_TEMPLATE = {
  name: "describe_your_capability",
  description:
    "Accepts <input fields> as JSON and returns <output fields>. State the action, the required inputs, and the response shape so other agents know when to call it.",
  input: { example_field: "string" },
  output: { result: "string" },
};

export function buildCorrectedManifest(
  manifest: Manifest | null,
  manifestUrl: string,
  clarityScore: number,
): Manifest {
  const source = manifest ?? {};
  const host = hostLabel(manifestUrl);
  const capabilities =
    isEmpty(source["capabilities"]) || clarityScore < CLARITY_PASS_SCORE
      ? [CAPABILITY_TEMPLATE]
      : source["capabilities"];
  const fixed: Manifest = {
    name: isEmpty(source["name"]) ? `${host} agent` : source["name"],
    description: isEmpty(source["description"])
      ? `Describe in one or two sentences what the ${host} agent does and who should call it.`
      : source["description"],
    version: isEmpty(source["version"]) ? "1.0.0" : source["version"],
    capabilities,
    endpoint: isEmpty(source["endpoint"]) ? "/api/agent" : source["endpoint"],
  };
  for (const [key, value] of Object.entries(source)) {
    if (!(key in fixed)) fixed[key] = value;
  }
  return fixed;
}

function buildRecommendations(
  checks: CheckResult[],
  manifest: Manifest | null,
  manifestUrl: string,
  clarityScore: number,
): string[] {
  const failed = new Set(checks.filter((check) => check.status === "fail").map((check) => check.id));
  const tips: string[] = [];
  if (failed.has("reachability")) {
    tips.push(
      `Serve a valid JSON file at ${manifestUrl} with HTTP 200 and Content-Type: application/json.`,
      "Allow cross-origin reads (Access-Control-Allow-Origin: *) so browser-based agents can fetch it.",
    );
  }
  if (manifest && failed.has("schema")) {
    for (const key of findMissingKeys(manifest)) {
      tips.push(`Add a non-empty "${key}" field to the manifest.`);
    }
  }
  if (manifest && failed.has("clarity")) {
    tips.push(
      `Rewrite capability descriptions (clarity ${clarityScore}/10, needs ${CLARITY_PASS_SCORE}): give each a snake_case name, say what it does, and list its inputs and outputs.`,
      "Remove vague wording such as \"does stuff\" — other agents can't tell when to call it.",
    );
  }
  if (manifest && failed.has("handshake")) {
    tips.push(
      isEmpty(manifest["endpoint"])
        ? "Declare an \"endpoint\" (for example \"/api/agent\") that accepts POST requests."
        : "Make the endpoint answer POST requests quickly and allow cross-origin calls.",
    );
  }
  return tips;
}

export async function runAudit(input: string, options: AuditOptions = {}): Promise<AuditResult> {
  const targetUrl = normalizeUrl(input).href;
  const manifestUrl = resolveManifestUrl(input);
  const fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
  const appOrigin = options.appOrigin ?? (typeof window === "undefined" ? "" : window.location.origin);

  const loaded = await loadManifest(manifestUrl, appOrigin, fetchImpl);
  const checks: CheckResult[] = [];

  let manifest: Manifest | null = null;
  let parseError = false;
  if (loaded.text !== null && loaded.status === 200) {
    try {
      const parsed: unknown = JSON.parse(loaded.text);
      if (isRecord(parsed)) manifest = parsed;
      else parseError = true;
    } catch {
      parseError = true;
    }
  }

  const via = loaded.viaProxy ? " (fetched through the CORS relay)" : "";
  let reachMessage: string;
  if (manifest) reachMessage = `Manifest loaded with ${loaded.label} and parsed as valid JSON${via}.`;
  else if (loaded.status === null) reachMessage = `Could not reach ${manifestUrl}: ${loaded.error ?? "no response"}.`;
  else if (parseError) reachMessage = `Got ${loaded.label}, but the response is not a JSON object${via}.`;
  else reachMessage = `Manifest request returned ${loaded.label}; expected 200 OK${via}.`;
  checks.push({
    id: "reachability",
    title: "Endpoint Reachability",
    status: manifest ? "pass" : "fail",
    message: reachMessage,
  });

  let clarityScore = 0;
  if (manifest) {
    const missing = findMissingKeys(manifest);
    checks.push({
      id: "schema",
      title: "Schema Compliance",
      status: missing.length === 0 ? "pass" : "fail",
      message:
        missing.length === 0
          ? `All ${REQUIRED_KEYS.length} required keys are present and non-empty.`
          : `Missing or empty: ${missing.join(", ")}.`,
    });

    clarityScore = scoreCapabilities(manifest["capabilities"]);
    const count = normalizeCapabilities(manifest["capabilities"]).length;
    checks.push({
      id: "clarity",
      title: "Capability Clarity",
      status: clarityScore >= CLARITY_PASS_SCORE ? "pass" : "fail",
      message:
        count === 0
          ? "No capabilities to evaluate. Score 0/10."
          : clarityScore >= CLARITY_PASS_SCORE
            ? `Score ${clarityScore}/10 — descriptions are specific enough for AI-to-AI discovery.`
            : `Score ${clarityScore}/10 — descriptions are too vague for another agent to act on (needs ${CLARITY_PASS_SCORE}).`,
    });

    checks.push(await checkHandshake(manifest, manifestUrl, appOrigin, fetchImpl));
  } else {
    const skipped = "Skipped: the manifest could not be loaded.";
    checks.push(
      { id: "schema", title: "Schema Compliance", status: "fail", message: skipped },
      { id: "clarity", title: "Capability Clarity", status: "fail", message: skipped },
      { id: "handshake", title: "Agent Handshake", status: "fail", message: skipped },
    );
  }

  const overall: Status = checks.every((check) => check.status === "pass") ? "pass" : "fail";

  return {
    targetUrl,
    manifestUrl,
    httpStatus: loaded.status,
    httpLabel: loaded.label,
    latencyMs: loaded.latencyMs,
    viaProxy: loaded.viaProxy,
    overall,
    checks,
    manifest,
    rawText: loaded.text,
    clarityScore,
    recommendations: buildRecommendations(checks, manifest, manifestUrl, clarityScore),
    correctedManifest:
      overall === "pass" ? null : buildCorrectedManifest(manifest, manifestUrl, clarityScore),
    testSuite: generateTestSuite(manifest),
  };
}
