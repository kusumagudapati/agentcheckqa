import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  findMissingKeys,
  generateTestSuite,
  resolveManifestUrl,
  runAudit,
  scoreCapabilities,
  type Manifest,
} from "@/lib/auditor";

const load = (path: string) => readFileSync(path, "utf8");
const selfText = load("public/.well-known/agent.json");
const brokenText = load("public/broken-agent.json");
const self = JSON.parse(selfText) as Manifest;
const broken = JSON.parse(brokenText) as Manifest;

const ORIGIN = "https://app.test";
const serve = (body: string, status = 200) =>
  (async () => new Response(body, { status })) as unknown as typeof fetch;

describe("resolveManifestUrl", () => {
  it("resolves a site to its well-known manifest", () => {
    expect(resolveManifestUrl("https://example.com/docs")).toBe(
      "https://example.com/.well-known/agent.json",
    );
  });
  it("uses a direct .json URL as given", () => {
    expect(resolveManifestUrl("https://example.com/broken-agent.json")).toBe(
      "https://example.com/broken-agent.json",
    );
  });
});

describe("schema compliance", () => {
  it("requires name, description, version, capabilities and endpoint", () => {
    expect(findMissingKeys(self)).toEqual([]);
    expect(findMissingKeys(broken)).toEqual(["version", "endpoint"]);
    expect(findMissingKeys({ ...self, name: "  " })).toEqual(["name"]);
  });
});

describe("capability clarity", () => {
  it("passes at 7 or more out of 10 and fails vague descriptions", () => {
    expect(scoreCapabilities(self["capabilities"])).toBeGreaterThanOrEqual(7);
    expect(scoreCapabilities(broken["capabilities"])).toBeLessThan(7);
    expect(scoreCapabilities([])).toBe(0);
  });
});

describe("runAudit", () => {
  it("passes all four checks for this app's own manifest", async () => {
    const result = await runAudit(ORIGIN, { fetchImpl: serve(selfText), appOrigin: ORIGIN });
    expect(result.manifestUrl).toBe(`${ORIGIN}/.well-known/agent.json`);
    expect(result.checks.map((check) => check.status)).toEqual(["pass", "pass", "pass", "pass"]);
    expect(result.overall).toBe("pass");
    expect(result.httpLabel).toBe("200 OK");
    expect(result.correctedManifest).toBeNull();
  });

  it("fails the broken sample and proposes a corrected manifest", async () => {
    const result = await runAudit(`${ORIGIN}/broken-agent.json`, {
      fetchImpl: serve(brokenText),
      appOrigin: ORIGIN,
    });
    expect(result.checks.map((check) => check.status)).toEqual(["pass", "fail", "fail", "fail"]);
    expect(result.overall).toBe("fail");
    expect(findMissingKeys(result.correctedManifest ?? {})).toEqual([]);
    expect(result.recommendations.length).toBeGreaterThan(0);
  });

  it("fails reachability when the manifest is not 200 with valid JSON", async () => {
    const notFound = await runAudit(ORIGIN, { fetchImpl: serve("nope", 404), appOrigin: ORIGIN });
    expect(notFound.checks[0]?.status).toBe("fail");
    const html = await runAudit(ORIGIN, { fetchImpl: serve("<html></html>"), appOrigin: ORIGIN });
    expect(html.checks[0]?.status).toBe("fail");
    expect(html.overall).toBe("fail");
  });
});

describe("generateTestSuite", () => {
  it("creates two positive and two negative cases from the capabilities", () => {
    const suite = generateTestSuite(self);
    expect(suite.map((test) => test.kind)).toEqual(["positive", "positive", "negative", "negative"]);
    expect(suite[0]?.title).toContain("audit_agentic_manifest");
    expect(suite[0]?.path).toBe("/api/agent");
  });
});
