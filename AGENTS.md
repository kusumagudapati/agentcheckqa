# AGENTS.md — AgentCheck QA Protocol & Agent Documentation

## Overview
*AgentCheck QA* is an automated Spec & API Health Auditor built for the *Open Agentic Web* protocol. It validates public agent manifests (/.well-known/agent.json), verifies endpoint availability, evaluates capability clarity, and generates remediation snippets and API test suites.

## Self-Compliance & Discovery Endpoints
- *Agent Manifest:* /.well-known/agent.json
- *Browser Runtime:* /runtime.js (exposes window.AgentCheckRuntime.audit(url))
- *Sample Broken Fixture:* /broken-agent.json (used to verify schema failure detection)

## Supported Agent Capabilities
1. *audit_agentic_manifest*
   - *Input:* { "url": "https://example.com" }
   - *Behavior:* Fetches the target domain's /.well-known/agent.json manifest (with CORS proxy fallback), validates HTTP reachability, checks mandatory schema keys (name, description, version, capabilities, endpoint), scores capability descriptions, and verifies agent endpoint responsiveness.
   - *Output:* Structured JSON audit report containing overall PASS/FAIL status, latency metrics, check diagnostics, auto-fix JSON suggestions, and generated positive/negative API test cases.

## Programmatic Browser Usage
External browser agents can invoke the auditor directly via the exposed runtime:

\\\`javascript
const report = await window.AgentCheckRuntime.audit("https://example.com");
console.log(report.overallStatus, report.checks);
\\\`

## Local Development & Deployment
- *Install dependencies:* npm install
- *Run locally:* npm run dev
- *Build for production:* npm run build
