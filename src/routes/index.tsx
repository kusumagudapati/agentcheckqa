import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, History, Loader2, Moon, Play, ShieldCheck, Sun } from "lucide-react";
import { AuditResults } from "@/components/audit-results";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { runAudit, type AuditResult } from "@/lib/auditor";

const DESCRIPTION =
  "Audit any agentic website's manifest: endpoint reachability, schema compliance, HOCON network topology, capability clarity, security, and agent handshake.";

const HISTORY_KEY = "agentcheck_qa_history_v1";
const THEME_KEY = "agentcheck_qa_theme_v1";

interface HistoryEntry {
  url: string;
  score: number;
  overall: "pass" | "fail";
}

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
  const [history, setHistory] = useState<HistoryEntry[]>(new Array<HistoryEntry>());
  const [isDark, setIsDark] = useState(true);
  const latestRun = useRef(0);

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem(THEME_KEY);
      if (savedTheme === "light") {
        document.documentElement.classList.remove("dark");
        setIsDark(false);
      } else {
        document.documentElement.classList.add("dark");
        setIsDark(true);
      }
      const saved = window.localStorage.getItem(HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setHistory(parsed.slice(0, 5));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    try {
      window.localStorage.setItem(THEME_KEY, nextDark ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  };

  const saveHistory = (next: AuditResult) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.url !== next.targetUrl);
      const updated: HistoryEntry[] = [
        { url: next.targetUrl, score: next.qaScore, overall: next.overall },
        ...filtered,
      ].slice(0, 5);
      try {
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      return updated;
    });
  };

  const audit = async (target: string) => {
    const run = ++latestRun.current;
    setUrl(target);
    setError(null);
    setLoading(true);
    try {
      const next = await runAudit(target);
      if (run === latestRun.current) {
        setResult(next);
        saveHistory(next);
      }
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
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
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
          <div className="flex shrink-0 items-center gap-2.5">
            <a
              href="/agent-manifest.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-success/30 bg-success/10 px-3 py-1 font-mono text-xs text-success transition-colors hover:bg-success/15"
            >
              <span className="size-1.5 rounded-full bg-success" aria-hidden />
              <span className="hidden sm:inline">Self-Manifest: MVP 0.2 (100/100)</span>
              <span className="sm:hidden">MVP 0.2</span>
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-accent"
            >
              {isDark ? <Sun className="size-4 text-warning" aria-hidden /> : <Moon className="size-4 text-primary" aria-hidden />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <section className="mx-auto max-w-3xl pt-16 pb-12 text-center sm:pt-24">
          <p className="font-mono text-xs tracking-[0.2em] text-primary uppercase">Open Agentic Web · Spec &amp; API Health</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Is your site ready for other AI agents?
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-pretty text-muted-foreground">
            Point AgentCheck at any website. It discovers the agent manifest and runs six live protocol,
            topology, clarity, and security checks in your browser.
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
              placeholder="Enter any live agentic website URL (e.g., https://your-agent-site.com)"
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
              onClick={() => void audit("https://github.io")}
              className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
            >
              Test Live Cognizant MVP
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void audit(window.location.origin + "/broken-agent.json")}
              className="rounded-full border border-destructive/30 bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50"
            >
              Test Broken Sample
            </button>
          </div>

          {history.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <History className="size-3.5" aria-hidden />
                Recent runs:
              </span>
              {history.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  disabled={loading}
                  onClick={() => void audit(item.url)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-card-foreground disabled:opacity-50"
                >
                  <span className="max-w-[180px] truncate">{item.url.replace(/^https?:\/\//, "")}</span>
                  <span className={item.overall === "pass" ? "font-semibold text-success" : "font-semibold text-destructive"}>
                    {item.score}%
                  </span>
                </button>
              ))}
            </div>
          )}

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
