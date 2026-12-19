// Client-side audit engine for agent manifests. No backend needed.
// public/runtime.js is generated from this file: run bun run build:runtime after changing it.

export const REQUIRED_KEYS = ["name", "description", "version", "capabilities", "endpoint"] as const;
export const TIMEOUT_MS = 5000;
export const CLARITY_PASS_SCORE = 7;
const PROXY = "https://api.allorigins.win/raw?url=";

const CANDIDATE_MANIFEST_PATHS = [
  "/.well-known/agent.json",
  "/.well-known/agent-manifest.json",
  "/agent-manifest.json",
  "/agent.json",
] as const;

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
  return label ? ${status} ${label} : String(status);
}

export function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a website URL to audit.");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : https://${trimmed};
  try {
    return new URL(withScheme);
  } catch {
    throw new Error("That doesn't look like a valid URL.");
  }
}

/** Returns candidate manifest URLs in priority order (direct .json URLs are tested as-is). */
export function resolveManifestCandidates(input: string): string[] {
  const url = normalizeUrl(input);
  if (url.pathname.toLowerCase().endsWith(".json")) return [url.href];
  const basePath = url.pathname.replace(/\/+$/, "");
  const candidates = new Set<string>();
  for (const suffix of CANDIDATE_MANIFEST_PATHS) {
    if (basePath) candidates.add(${url.origin}${basePath}${suffix});
    candidates.add(${url.origin}${suffix});
  }
  return Array.from(candidates);
}

/** Primary manifest URL for backwards compatibility. */
export function resolveManifestUrl(input: string): string {
  return resolveManifestCandidates(input)[0];
}

function isRecord(value: unknown): value is Manifest {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tryParseManifest(text: string | null, status: number | null): Manifest | null {
  if (text === null || status !== 200) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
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
    return timed out after ${TIMEOUT_MS / 1000}s;
  }
  return "network error or blocked by the browser";
}

interface LoadedManifest {
  manifestUrl: string;
  status: number | null;
  label: string;
  text: string | null;
  viaProxy: boolean;
  latencyMs: number;
  error: string | null;
}

async function loadSingleManifest(
  manifestUrl: string,
  appOrigin: string,
  fetchImpl: typeof fetch,
): Promise<LoadedManifest> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const init: RequestInit = { headers: { Accept: "application/json" }, cache: "no-store" };
  const read = async (response: Response, viaProxy: boolean): Promise<LoadedManifest> => ({
    manifestUrl,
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
    manifestUrl,
    status: null,
    label: "No response",
    text: null,
    viaProxy: false,
    latencyMs: elapsed(),
    error: describeError(directError),
  };
}

/** Tries candidate manifest URLs in order and returns the first valid JSON manifest found. */
async function discoverManifest(
  candidates: string[],
  appOrigin: string,
  fetchImpl: typeof fetch,
): Promise<LoadedManifest> {
  let firstAttempt: LoadedManifest | null = null;
  for (const candidateUrl of candidates) {
    const attempt = await loadSingleManifest(candidateUrl, appOrigin, fetchImpl);
    if (!firstAttempt) firstAttempt = attempt;
    if (tryParseManifest(attempt.text, attempt.status)) {
      return attempt;
    }
    // If the host completely timed out or failed network-level, don't stall on remaining paths.
    if (attempt.status === null) break;
  }
  return firstAttempt!;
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
    return { ...base, status: "fail", message: Endpoint "${endpoint}" is not a valid URL or path. };
  }
