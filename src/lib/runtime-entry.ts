// Entry point bundled into public/runtime.js (`bun run build:runtime`).
import { runAudit, type AuditResult } from "./auditor";

declare global {
  interface Window {
    AgentCheckRuntime?: { version: string; audit: (url: string) => Promise<AuditResult> };
  }
}

window.AgentCheckRuntime = {
  version: "1.0",
  audit: (url: string) => runAudit(url),
};
