import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Play, ShieldCheck } from "lucide-react";
import { AuditResults } from "@/components/audit-results";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { runAudit, type AuditResult } from "@/lib/auditor";

const DESCRIPTION =
  "Audit any agentic website's agent.json: endpoint reachability, schema compliance, capability clarity and agent handshake, with auto-fix suggestions.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AgentCheck QA — Protocol & Manifest Auditor for Agentic Websites" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "AgentCheck QA — Protocol & Manifest Auditor" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latestRun = useRef(0);

  const audit = async (target: string) => {
    const run = ++latestRun.current;
    setUrl(target);
    setError(null);
    setLoading(true);
    try {
      const next = await runAudit(target);
      if (run === latestRun.current) setResult(next);
    } catch (caught) {
      if (run === latestRun.current) {
        setResult(null);
        setError(caught instanceof Error ? caught.message : "The audit could not be run.");
      }
    } finally {
      if (run === latestRun.current) setLoading(false);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void audit(url);
  };

  return (
    <div className="min-h-screen bg-grid">
      <header className="border-b border-border bg-background/70 backdrop-blur-md">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-lg leading-tight font-semibold tracking-tight">AgentCheck QA</p>
              <p className="truncate text-xs text-muted-foreground sm:text-sm">
                Automated Protocol &amp; Manifest Auditor for Agentic Websites
              </p>
            </div>
          </div>
          <a
            href="/.well-known/agent.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-success/30 bg-success/10 px-3 py-1 font-mono text-xs text-success transition-colors hover:bg-success/15"
          >
            <span className="size-1.5 rounded-full bg-success" aria-hidden />
            <span className="hidden sm:inline">Self-Manifest: Active (v1.0)</span>
            <span className="sm:hidden">Active v1.0</span>
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <section className="mx-auto max-w-3xl pt-16 pb-12 text-center sm:pt-24">
          <p className="font-mono text-xs tracking-[0.2em] text-primary uppercase">Open Agentic Web · Spec &amp; API Health</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Is your site ready for other AI agents?
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-pretty text-muted-foreground">
            Point AgentCheck at any website. It fetches the agent manifest and runs four live checks in your
            browser.
          </p>

          <form onSubmit={onSubmit} className="mt-10 flex flex-col gap-3 sm:flex-row">
            <label htmlFor="audit-url" className="sr-only">
              Website URL to audit
            </label>
            <Input
              id="audit-url"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="Enter an agentic website URL (e.g., https://example.com)"
              className="h-12 flex-1 bg-card px-4 font-mono text-sm md:text-sm"
            />
            <Button type="submit" disabled={loading} className="h-12 shrink-0 px-6 text-sm font-semibold shadow-glow">
              {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
              {loading ? "Auditing…" : "Run QA Audit"}
            </Button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-muted-foreground">Quick tests:</span>
            <button
              type="button"
              disabled={loading}
              onClick={() => void audit(window.location.origin)}
              className="rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs font-medium text-success transition-colors hover:bg-success/20 disabled:opacity-50"
            >
              Test Valid Sample
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void audit(`${window.location.origin}/broken-agent.json`)}
              className="rounded-full border border-destructive/30 bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50"
            >
              Test Broken Sample
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-5 inline-flex items-center gap-2 text-sm text-warning">
              <AlertTriangle className="size-4" aria-hidden />
              {error}
            </p>
          )}
        </section>

        <div aria-live="polite">{result && <AuditResults result={result} />}</div>
      </main>
    </div>
  );
}
