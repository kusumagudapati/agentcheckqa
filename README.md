# AgentCheck QA — Automated Protocol, Security & Manifest Auditor

An automated Quality Assurance, compliance, and security workbench built for the *Open Agentic Web* protocol (supporting both *Standard Agent Spec* and *Cognizant MVP Profile 0.2*).

🔗 *Live Application:* (https://agentcheckqa.vercel.app/)  
📄 *Self-Manifest (MVP 0.2):* (https://agentcheckqa.vercel.app/agent-manifest.json)  
🕸️ *Network Definition (HOCON):* (https://agentcheckqa.vercel.app/network.hocon)

---

## Key Features

### 1. 6-Point Automated QA & Security Diagnostics (0–100 QA Score)
- *Multi-Path Endpoint Reachability:* Automatically discovers and validates manifests across /.well-known/agent.json, /.well-known/agent-manifest.json, /agent-manifest.json, and /agent.json with HTTP status and millisecond latency tracking.
- *Dual Protocol Schema Validation:* Validates both *Standard Agent Spec* (name, description, version, capabilities, endpoint) and *Cognizant MVP Profile 0.2* (networks, llm_router, peer_policy).
- *HOCON Network Topology Inspection:* Fetches linked .hocon network files, verifies front_man agent alignment, and renders a visual *Agent Network Topology* card of front-man and downstream sub-agent tools.
- *NLP Capability & Prompt Clarity Scoring:* Evaluates agent descriptions and parameter schemas on a 0–10 quality rubric to prevent vague agent-to-agent routing.
- *Security & Prompt-Injection Scanner:* Audits public manifests and HOCON instructions for leaked API credentials/tokens and adversarial prompt-injection steering phrases.
- *Agent Handshake & Runtime Verification:* Tests live endpoint responsiveness and declarative MVP 0.2 runtime readiness.

### 2. Interactive QA Engineering Workbench
- *AI QA Recommendations & Auto-Fix Generator:* Diagnoses failing manifests and generates a copy-pasteable, schema-compliant JSON fix.
- *Live QA & Security Test Runner (TC-01 to TC-05):* Auto-generates positive, negative boundary, and prompt-injection security test cases and executes them live with PASS/FAIL assertions and execution timers.
- *1-Click QA Report Export:* Downloads a structured Markdown compliance report (agentcheck-qa-report.md) ready for CI/CD documentation.
- *Developer-First UX:* Includes Light & Dark Mode switching, 1-click valid/broken test presets, and local audit run history.

---

## Tech Stack

- *Frontend:* React, TypeScript, TanStack Router, Tailwind CSS, Lucide Icons
- *Audit & CORS Proxy Engine:* Custom TypeScript protocol parser, HOCON agent extractor, and serverless CORS relay (/api/fetch)
- *Deployment:* Vercel CI/CD

---

## Run Locally

bash
# Install dependencies
bun install

# Start local development server
bun run dev


---

## Author

Built by *Gudapati Kusuma Latha Devi* — QA Automation Engineer.
