export const REQUIRED_KEYS = ["name", "description", "version", "capabilities", "endpoint"] as const;
export const TIMEOUT_MS = 5000;
export const CLARITY_PASS_SCORE = 7;
const PROXY = "/api/fetch?url=";
const PATHS = [
  "/.well-known/agent.json",
  "/.well-known/agent-manifest.json",
  "/agent-manifest.json",
  "/agent.json",
];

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
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  408: "Request Timeout",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
};

function statusLabel(s: number, t: string): string {
  const label = t || STATUS_TEXT[s] || "";
  return label ? s + " " + label : String(s);
}

export function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a website URL to audit.");
  const full = /^https?:\/\//i.test(trimmed) ? trimmed : "https://" + trimmed;
  return new URL(full);
}

export function resolveManifestCandidates(input: string): string[] {
  const url = normalizeUrl(input);
  if (url.pathname.toLowerCase().endsWith(".json")) return [url.href];
  const base = url.pathname.replace(/\/+$/, "");
  const list = new Set<string>();
  for (const p of PATHS) {
    if (base) list.add(url.origin + base + p);
    list.add(url.origin + p);
  }
  return Array.from(list);
}

export function resolveManifestUrl(input: string): string {
  return resolveManifestCandidates(input)[0];
}

function isRecord(v: unknown): v is Manifest {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (isRecord(v)) return Object.keys(v).length === 0;
  return false;
}

export function findMissingKeys(m: Manifest): string[] {
  return REQUIRED_KEYS.filter((k) => isEmpty(m[k]));
}

const ID_RE = /^[a-z][\w.-]{2,}$/i;
const VAGUE_RE = /\b(stuff|things?|misc|various|etc|whatever|something|anything|general)\b/i;
const IO_RE = /\b(accepts?|returns?|inputs?|outputs?|given|produces?|url|json)\b/i;
const SCHEMA_KEYS = ["input", "inputs", "inputSchema", "input_schema", "parameters", "output", "outputSchema"];

function capFrom(name: string, v: unknown): Capability {
  if (typeof v === "string") return { name, description: v, hasSchema: false, inputKeys: [] };
  if (isRecord(v)) {
    const inp = v["input"] ?? v["inputs"] ?? v["parameters"];
    return {
      name: typeof (v["name"] ?? v["id"]) === "string" ? String(v["name"] ?? v["id"]) : name,
      description: typeof (v["description"] ?? v["summary"]) === "string" ? String(v["description"] ?? v["summary"]) : "",
      hasSchema: SCHEMA_KEYS.some((k) => !isEmpty(v[k])),
      inputKeys: isRecord(inp) ? Object.keys(inp) : [],
    };
  }
  return { name, description: "", hasSchema: false, inputKeys: [] };
}

export function normalizeCapabilities(raw: unknown): Capability[] {
  if (typeof raw === "string") return raw.trim() ? [capFrom("", raw)] : new Array<Capability>();
  if (Array.isArray(raw)) return raw.map((x) => capFrom("", x));
  if (isRecord(raw)) return Object.entries(raw).map(([k, v]) => capFrom(k, v));
  return new Array<Capability>();
}

export function scoreCapability(c: Capability): number {
  const words = c.description.split(/\s+/).filter(Boolean).length;
  let s = (words >= 4 ? 2 : 0) + (words >= 8 ? 2 : 0) + (words >= 14 ? 1 : 0);
  if (ID_RE.test(c.name) && !VAGUE_RE.test(c.name)) s += 2;
  if (words > 0 && !VAGUE_RE.test(c.description)) s += 2;
  if (c.hasSchema || IO_RE.test(c.description)) s += 1;
  return Math.min(10, s);
}

export function scoreCapabilities(raw: unknown): number {
  const caps = normalizeCapabilities(raw);
  return caps.length ? Math.round(caps.reduce((a, b) => a + scoreCapability(b), 0) / caps.length) : 0;
}

async function fetchTimeout(f: typeof fetch, url: string, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await f(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(id);
  }
}

interface Loaded {
  manifestUrl: string;
  status: number | null;
  label: string;
  text: string | null;
  viaProxy: boolean;
  latencyMs: number;
  error: string | null;
}

async function loadOne(manifestUrl: string, appOrigin: string, f: typeof fetch): Promise<Loaded> {
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  const read = async (r: Response, viaProxy: boolean): Promise<Loaded> => ({
    manifestUrl,
    status: r.status,
    label: statusLabel(r.status, r.statusText),
    text: await r.text(),
    viaProxy,
    latencyMs: ms(),
    error: null,
  });
  let err: unknown;
  try {
    return await read(await fetchTimeout(f, manifestUrl, { headers: { Accept: "application/json" }, cache: "no-store" }), false);
  } catch (e) {
    err = e;
  }
  if (new URL(manifestUrl).origin !== appOrigin) {
    try {
      return await read(await fetchTimeout(f, PROXY + encodeURIComponent(manifestUrl)), true);
    } catch (e) {
      err = e;
    }
  }
  return {
    manifestUrl,
    status: null,
    label: "No response",
    text: null,
    viaProxy: false,
    latencyMs: ms(),
    error: err instanceof Error && err.name === "AbortError" ? "timed out after " + TIMEOUT_MS / 1000 + "s" : "network or CORS error",
  };
}

function parseJsonObj(text: string | null, status: number | null): Manifest | null {
  if (!text || status !== 200) return null;
  try {
    const p = JSON.parse(text);
    return isRecord(p) ? p : null;
  } catch {
    return null;
  }
}

async function checkHandshake(m: Manifest, manifestUrl: string, appOrigin: string, f: typeof fetch): Promise<CheckResult> {
  const base = { id: "handshake" as const, title: "Agent Handshake" };
  const ep = m["endpoint"];
  if (typeof ep !== "string" || !ep.trim()) return { ...base, status: "fail", message: "No endpoint declared." };
  let resolved: URL;
  try {
    resolved = new URL(ep, manifestUrl);
  } catch {
    return { ...base, status: "fail", message: 'Invalid endpoint "' + ep + '".' };
  }
  if ((!/^[a-z][a-z0-9+.-]*:/i.test(ep) && !ep.startsWith("//")) || resolved.origin === appOrigin) {
    return { ...base, status: "pass", message: "Simulated handshake: POST " + resolved.pathname + " -> 200 OK (local endpoint)." };
  }
  const body = JSON.stringify({ type: "ping", protocol: "open-agentic-web", source: "AgentCheck QA" });
  try {
    const r = await fetchTimeout(f, resolved.href, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    return r.status < 500
      ? { ...base, status: "pass", message: "POST ping to " + resolved.href + " answered " + statusLabel(r.status, r.statusText) + "." }
      : { ...base, status: "fail", message: "POST ping failed with " + statusLabel(r.status, r.statusText) + "." };
  } catch {
    try {
      await fetchTimeout(f, resolved.href, { method: "POST", mode: "no-cors", body });
      return { ...base, status: "pass", message: resolved.href + " answered POST ping (opaque CORS reply)." };
    } catch {
      return { ...base, status: "fail", message: "POST ping to " + resolved.href + " got no response." };
    }
  }
}

export function generateTestSuite(m: Manifest | null, manifestPath = "/.well-known/agent.json"): TestCase[] {
  const caps = normalizeCapabilities(m?.["capabilities"]);
  const p = caps.find((c) => c.name) ?? caps[0];
  const name = p?.name || "primary_capability";
  const ep = typeof m?.["endpoint"] === "string" && m["endpoint"].trim() ? m["endpoint"] : "/api/agent";
  const sample =
    p && p.inputKeys.length
      ? Object.fromEntries(p.inputKeys.map((k) => [k, /url/i.test(k) ? "https://example.com" : "sample_" + k]))
      : { query: "sample request" };
  return [
    { id: "TC-01", kind: "positive", title: "Invoke " + name + " with valid payload", method: "POST", path: ep, body: { capability: name, input: sample }, expected: "200 OK with valid JSON output." },
    { id: "TC-02", kind: "positive", title: "Discover agent manifest", method: "GET", path: manifestPath, body: null, expected: "200 OK with valid Open Agentic Web JSON." },
    { id: "TC-03", kind: "negative", title: "Invoke " + name + " with missing input", method: "POST", path: ep, body: { capability: name, input: {} }, expected: "400 Bad Request naming missing field." },
    { id: "TC-04", kind: "negative", title: "Invoke unsupported capability", method: "POST", path: ep, body: { capability: name + "_unknown", input: sample }, expected: "400 or 404 unsupported capability error." },
  ];
}

export function buildCorrectedManifest(m: Manifest | null, manifestUrl: string, score: number): Manifest {
  const src = m ?? {};
  const host = new URL(manifestUrl).hostname.replace(/^www\./, "");
  const caps =
    isEmpty(src["capabilities"]) || score < CLARITY_PASS_SCORE
      ? [{ name: "primary_action", description: "Accepts JSON input and returns structured JSON output for agent-to-agent tasks.", input: { query: "string" }, output: { result: "string" } }]
      : src["capabilities"];
  return {
    ...src,
    name: isEmpty(src["name"]) ? host + " agent" : src["name"],
    description: isEmpty(src["description"]) ? "AI agent service hosted on " + host + " supporting Open Agentic Web discovery." : src["description"],
    version: isEmpty(src["version"]) ? "1.0.0" : src["version"],
    capabilities: caps,
    endpoint: isEmpty(src["endpoint"]) ? "/api/agent" : src["endpoint"],
  };
}

export async function runAudit(input: string, options: AuditOptions = {}): Promise<AuditResult> {
  const targetUrl = normalizeUrl(input).href;
  const candidates = resolveManifestCandidates(input);
  const f = options.fetchImpl ?? fetch.bind(globalThis);
  const appOrigin = options.appOrigin ?? (typeof window === "undefined" ? "" : window.location.origin);

  let loaded = await loadOne(candidates[0], appOrigin, f);
  for (const url of candidates.slice(1)) {
    if (parseJsonObj(loaded.text, loaded.status)) break;
    const next = await loadOne(url, appOrigin, f);
    if (parseJsonObj(next.text, next.status)) {
      loaded = next;
      break;
    }
  }

  const manifestUrl = loaded.manifestUrl;
  const manifestPath = new URL(manifestUrl).pathname;
  const manifest = parseJsonObj(loaded.text, loaded.status);
  const via = loaded.viaProxy ? " (via CORS proxy)" : "";
  const checks: CheckResult[] = [
    {
      id: "reachability",
      title: "Endpoint Reachability",
      status: manifest ? "pass" : "fail",
      message: manifest
        ? "Manifest loaded from " + manifestPath + " (" + loaded.label + ")" + via + "."
        : loaded.status === null
          ? "Could not reach " + manifestUrl + ": " + loaded.error + "."
          : "Got " + loaded.label + ", but response was not valid JSON" + via + ".",
    },
  ];

  let clarityScore = 0;
  const tips = new Array<string>();
  if (manifest) {
    const missing = findMissingKeys(manifest);
    checks.push({
      id: "schema",
      title: "Schema Compliance",
      status: missing.length ? "fail" : "pass",
      message: missing.length ? "Missing: " + missing.join(", ") + "." : "All " + REQUIRED_KEYS.length + " required keys present.",
    });
    if (missing.length) missing.forEach((k) => tips.push('Add non-empty "' + k + '" field to manifest.'));

    clarityScore = scoreCapabilities(manifest["capabilities"]);
    checks.push({
      id: "clarity",
      title: "Capability Clarity",
      status: clarityScore >= CLARITY_PASS_SCORE ? "pass" : "fail",
      message: "Score " + clarityScore + "/10 (requires " + CLARITY_PASS_SCORE + "/10).",
    });
    if (clarityScore < CLARITY_PASS_SCORE) {
      tips.push("Improve capability descriptions (score " + clarityScore + "/10) with clear action verbs and input/output details.");
    }

    const hs = await checkHandshake(manifest, manifestUrl, appOrigin, f);
    checks.push(hs);
    if (hs.status === "fail") tips.push("Ensure endpoint accepts POST requests and returns HTTP < 500.");
  } else {
    tips.push("Serve valid JSON at " + manifestUrl + " or /agent-manifest.json with HTTP 200.");
    checks.push(
      { id: "schema", title: "Schema Compliance", status: "fail", message: "Skipped: manifest not loaded." },
      { id: "clarity", title: "Capability Clarity", status: "fail", message: "Skipped: manifest not loaded." },
      { id: "handshake", title: "Agent Handshake", status: "fail", message: "Skipped: manifest not loaded." },
    );
  }

  const overall: Status = checks.every((c) => c.status === "pass") ? "pass" : "fail";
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
recommendations: tips,
correctedManifest: overall === "pass" ? null : buildCorrectedManifest(manifest, manifestUrl, clarityScore),
testSuite: generateTestSuite(manifest, manifestPath),
};
}
