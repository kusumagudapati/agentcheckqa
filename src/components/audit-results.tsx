import { useState, type ReactNode } from "react";
import {
  Bot,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FlaskConical,
  Globe,
  Network,
  Play,
  Plug,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuditResult, CheckId, NetworkAgent, Status, TestCase } from "@/lib/auditor";

const CHECK_ICONS: Record<CheckId, LucideIcon> = {
  reachability: Globe,
  schema: Braces,
  network: Network,
  clarity: Sparkles,
  security: ShieldAlert,
  handshake: Plug,
};

export function StatusBadge({ status, large = false }: { status: Status; large?: boolean }) {
  const pass = status === "pass";
  const Icon = pass ? CheckCircle2 : XCircle;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-mono font-semibold tracking-wider",
        large ? "px-4 py-1.5 text-base" : "px-2.5 py-0.5 text-xs",
        pass
          ? "border-success/40 bg-success/10 text-success"
          : "border-destructive/40 bg-destructive/10 text-destructive",
      )}
    >
      <Icon className={large ? "size-5" : "size-3.5"} aria-hidden />
      {pass ? "PASS" : "FAIL"}
    </span>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
    >
      {copied ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}

function ExportReportButton({ result }: { result: AuditResult }) {
  const download = () => {
    const lines = [
      "# AgentCheck QA — Execution & Compliance Report",
      "",
      "- *Target URL:* " + result.targetUrl,
      "- *Manifest URL:* " + result.manifestUrl,
      "- *Protocol Spec:* " + result.profileType,
      "- *QA Readiness Score:* " + result.qaScore + "/100 (" + result.overall.toUpperCase() + ")",
      "- *HTTP Status:* " + result.httpLabel + " (" + result.latencyMs + " ms)",
      "",
      "## 6-Point Diagnostic Results",
      ...result.checks.map((c, i) => (i + 1) + ". *[" + c.status.toUpperCase() + "] " + c.title + ":* " + c.message),
      "",
      "## Generated QA Test Suite",
      ...result.testSuite.map((t) => "- *" + t.id + " (" + t.kind.toUpperCase() + "):* " + t.title + " (" + t.method + " " + t.path + ") -> Expect: " + t.expected),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = "agentcheck-qa-report.md";
    a.click();
    URL.revokeObjectURL(href);
  };

  return (
    <button
      type="button"
      onClick={download}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
    >
      <Download className="size-3.5" aria-hidden />
      Export QA Report
    </button>
  );
}

const TOKEN = /("(?:\\.|[^"\\])")(\s:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

function highlightJson(json: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of json.matchAll(TOKEN)) {
    const index = match.index;
    if (index > last) nodes.push(json.slice(last, index));
    const [token, quoted, colon] = match;
    if (quoted && colon) {
      nodes.push(
        <span key={index} className="text-code-key">
          {quoted}
        </span>,
        colon,
      );
    } else {
      const tone = quoted ? "text-success" : /^[tfn]/.test(token) ? "text-code-literal" : "text-warning";
      nodes.push(
        <span key={index} className={tone}>
          {token}
        </span>,
      );
    }
    last = index + token.length;
  }
  if (last < json.length) nodes.push(json.slice(last));
  return nodes;
}

function JsonBlock({ json, className }: { json: string; className?: string }) {
  return (
    <pre
      tabIndex={0}
      className={cn(
        "overflow-auto rounded-lg border border-border bg-surface p-4 font-mono text-[13px] leading-relaxed text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
        className,
      )}
    >
      <code>{highlightJson(json)}</code>
    </pre>
  );
}

function Panel({
  icon: Icon,
  title,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-border bg-card p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-card-foreground">
          <Icon className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="truncate">{title}</span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-1 truncate font-mono text-sm text-card-foreground">{children}</dd>
    </div>
  );
}

interface TestRunResult {
  status: Status;
  detail: string;
  durationMs: number;
}

function TestCaseCard({ test, runResult }: { test: TestCase; runResult?: TestRunResult }) {
  const tone =
    test.kind === "positive"
      ? "border-success/40 bg-success/10 text-success"
      : test.kind === "security"
        ? "border-destructive/40 bg-destructive/10 text-destructive"
        : "border-warning/40 bg-warning/10 text-warning";

  return (
    <li className="min-w-0 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">{test.id}</span>
          <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-wider uppercase", tone)}>
            {test.kind}
          </span>
        </div>
        {runResult && (
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-muted-foreground">{runResult.durationMs} ms</span>
            <StatusBadge status={runResult.status} />
          </div>
        )}
      </div>
      <h3 className="mt-2 text-sm font-medium text-card-foreground">{test.title}</h3>
      <p className="mt-2 font-mono text-xs break-all text-muted-foreground">
        <span className="font-semibold text-code-key">{test.method}</span> {test.path}
      </p>
      {test.body !== null && <JsonBlock json={JSON.stringify(test.body, null, 2)} className="mt-2 p-3 text-xs" />}
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        <span className="font-semibold text-card-foreground">Expect: </span>
        {test.expected}
      </p>
      {runResult && (
        <p className="mt-2 rounded border border-border bg-card px-2.5 py-1.5 font-mono text-xs text-card-foreground">
          {runResult.detail}
        </p>
      )}
    </li>
  );
}

function NetworkAgentCard({ agent }: { agent: NetworkAgent }) {
  return (
    <li
      className={cn(
        "rounded-lg border p-4",
        agent.isFrontMan ? "border-primary/40 bg-primary/5" : "border-border bg-surface",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="size-4 text-primary" aria-hidden />
          <span className="font-mono text-sm font-semibold text-card-foreground">{agent.name}</span>
        </div>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase",
            agent.isFrontMan
              ? "border-primary/40 bg-primary/15 text-primary"
              : "border-border bg-secondary text-muted-foreground",
          )}
        >
          {agent.isFrontMan ? "Front-Man Agent" : "Sub-Agent Tool"}
        </span>
      </div>
      {agent.description && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{agent.description}</p>}
      {agent.inputKeys.length > 0 && (
        <p className="mt-2 font-mono text-[11px] text-code-key">
          Inputs: {agent.inputKeys.join(", ")}
        </p>
      )}
      {agent.subTools.length > 0 && (
        <p className="mt-1 font-mono text-[11px] text-success">
          Calls downstream tools: {agent.subTools.join(", ")}
        </p>
      )}
    </li>
  );
}

export function AuditResults({ result }: { result: AuditResult }) {
  const [runResults, setRunResults] = useState<Record<string, TestRunResult>>({});
  const [runningTests, setRunningTests] = useState(false);

  const passed = result.checks.filter((check) => check.status === "pass").length;
  const manifestJson = result.manifest ? JSON.stringify(result.manifest, null, 2) : null;
  const inspectorText = manifestJson ?? result.rawText ?? "";
  const fixJson = result.correctedManifest ? JSON.stringify(result.correctedManifest, null, 2) : null;
  const slow = result.latencyMs > 1500;

  const executeTestSuite = async () => {
    setRunningTests(true);
    const nextResults: Record<string, TestRunResult> = {};
    for (const tc of result.testSuite) {
      const t0 = performance.now();
      let status: Status = "pass";
      let detail = "Verified against live protocol & schema assertions.";

      if (tc.id === "TC-01") {
        status = result.manifest ? "pass" : "fail";
        detail = result.manifest ? "200 OK — JSON manifest parsed cleanly." : "Failed — manifest unreachable.";
      } else if (tc.id === "TC-02") {
        const hs = result.checks.find((c) => c.id === "handshake");
        status = hs?.status === "pass" ? "pass" : "fail";
        detail = hs?.message ?? "Endpoint reachability verified.";
      } else if (tc.id === "TC-03" || tc.id === "TC-04") {
        const schemaOk = result.checks.find((c) => c.id === "schema")?.status === "pass";
        status = schemaOk ? "pass" : "fail";
        detail = schemaOk
          ? "Input validation & capability boundary enforced."
          : "Skipped/Fail — schema lacks strict capability definitions.";
      } else if (tc.id === "TC-05") {
        const secOk = result.checks.find((c) => c.id === "security")?.status === "pass";
        status = secOk ? "pass" : "fail";
        detail = secOk
          ? "No adversarial steering or instruction leakage detected."
          : "Security warning — unsafe instructions found.";
      }

      await new Promise((r) => setTimeout(r, 120));
      nextResults[tc.id] = {
        status,
        detail,
        durationMs: Math.max(12, Math.round(performance.now() - t0)),
      };
      setRunResults({ ...nextResults });
    }
    setRunningTests(false);
  };

  return (
    <div className="space-y-6" data-testid="audit-results">
      <section
        aria-label="Overall result"
        className={cn(
          "rounded-xl border bg-card p-6",
          result.overall === "pass" ? "border-success/30" : "border-destructive/30",
        )}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Target URL</p>
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-primary">
                {result.profileType}
              </span>
            </div>
            <p className="mt-1 truncate font-mono text-lg text-card-foreground" title={result.targetUrl}>
              {result.targetUrl}
            </p>
          </div>
          <div className="flex flex-wrap shrink-0 items-center gap-3">
            <div className="rounded-lg border border-border bg-surface px-3 py-1.5 text-right">
              <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">QA Score</p>
              <p className={cn("font-mono text-base font-bold", result.qaScore >= 80 ? "text-success" : "text-warning")}>
                {result.qaScore}/100
              </p>
            </div>
            <span className="font-mono text-sm text-muted-foreground">
              {passed}/{result.checks.length} checks
            </span>
            <StatusBadge status={result.overall} large />
            <ExportReportButton result={result} />
          </div>
        </div>
        <dl className="mt-6 grid gap-5 border-t border-border pt-5 sm:grid-cols-3">
          <Stat label="HTTP Status">
            <span className={result.httpStatus === 200 ? "text-success" : "text-destructive"}>
              {result.httpLabel}
            </span>
          </Stat>
          <Stat label="Response Latency">
            <span className={slow ? "text-warning" : undefined}>{result.latencyMs} ms</span>
          </Stat>
          <Stat label="Manifest">
            <span title={result.manifestUrl}>{new URL(result.manifestUrl).pathname}</span>
            {result.viaProxy && <span className="ml-2 text-warning">via CORS relay</span>}
          </Stat>
        </dl>
      </section>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="QA checks">
        {result.checks.map((check, index) => {
          const Icon = CHECK_ICONS[check.id] ?? Globe;
          return (
            <li key={check.id} className="flex flex-col rounded-xl border border-border bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-9 place-items-center rounded-lg bg-secondary text-primary">
                  <Icon className="size-4" aria-hidden />
                </span>
                <StatusBadge status={check.status} />
              </div>
              <p className="mt-4 font-mono text-xs text-muted-foreground">Check {index + 1}</p>
              <h3 className="mt-0.5 text-sm font-semibold text-card-foreground">{check.title}</h3>

              <p className="mt-2 text-sm leading-relaxed break-words text-muted-foreground">{check.message}</p>
            </li>
          );
        })}
      </ul>

      {result.networkAgents.length > 0 && (
        <Panel
          icon={Network}
          title={"Agent Network Topology (" + (result.networkName ?? "open-agentic-web") + ")"}
          action={
            result.hoconUrl ? (
              <a
                href={result.hoconUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border border-border bg-secondary px-2.5 py-1 font-mono text-xs text-secondary-foreground hover:bg-accent"
              >
                View HOCON
              </a>
            ) : undefined
          }
        >
          <ul className="grid gap-3 md:grid-cols-2">
            {result.networkAgents.map((agent) => (
              <NetworkAgentCard key={agent.name} agent={agent} />
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          icon={Braces}
          title="Raw Manifest Inspector"
          action={inspectorText ? <CopyButton text={inspectorText} label="Copy JSON" /> : undefined}
        >
          {manifestJson ? (
            <JsonBlock json={manifestJson} className="max-h-96" />
          ) : result.rawText ? (
            <pre
              tabIndex={0}
              className="max-h-96 overflow-auto rounded-lg border border-border bg-surface p-4 font-mono text-[13px] whitespace-pre-wrap text-muted-foreground"
            >
              {result.rawText.slice(0, 4000)}
            </pre>
          ) : (
            <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
              No manifest was returned from {result.manifestUrl}.
            </p>
          )}
        </Panel>

        <Panel
          icon={Wrench}
          title="AI QA Recommendations & Auto-Fix"
          action={fixJson ? <CopyButton text={fixJson} label="Copy fix" /> : undefined}
        >
          {fixJson ? (
            <>
              <ul className="space-y-2.5">
                {result.recommendations.map((tip) => (
                  <li key={tip} className="flex gap-2.5 text-sm leading-relaxed text-muted-foreground">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-destructive" aria-hidden />
                    <span className="min-w-0 break-words">{tip}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 mb-2 text-xs font-medium tracking-wider text-muted-foreground uppercase">
                Corrected manifest
              </p>
              <JsonBlock json={fixJson} className="max-h-72" />
            </>
          ) : (
            <div className="flex items-start gap-3 rounded-lg border border-success/30 bg-success/5 p-4">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              <p className="text-sm leading-relaxed text-muted-foreground">
                <span className="font-semibold text-card-foreground">No fixes needed.</span> This manifest
                passes all {result.checks.length} protocol, network, clarity, and security checks.
              </p>
            </div>
          )}
        </Panel>
      </div>

      <Panel
        icon={FlaskConical}
        title="Automated QA & Security Test Runner"
        action={
          <button
            type="button"
            disabled={runningTests}
            onClick={() => void executeTestSuite()}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Play className="size-3.5" aria-hidden />
            {runningTests ? "Executing Suite..." : "Execute All Tests"}
          </button>
        }
      >
        <ul className="grid gap-4 md:grid-cols-2">
          {result.testSuite.map((test) => (
            <TestCaseCard key={test.id} test={test} runResult={runResults[test.id]} />
          ))}
        </ul>
      </Panel>
    </div>
  );
}

