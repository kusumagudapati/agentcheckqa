# AgentCheck QA — Open Agentic Web Spec & API Health Auditor

An automated quality-assurance gatekeeper and manifest validator built for the *Open Agentic Web* protocol.

## Key Features
- *Endpoint Reachability:* Validates HTTP 200 status, latency, and JSON parsing for /.well-known/agent.json.
- *Schema Compliance:* Asserts mandatory protocol keys (name, description, version, capabilities, endpoint).
- *Capability Clarity Scoring:* Evaluates agent capability descriptions for AI-to-AI discoverability.
- *Agent Handshake Verification:* Tests endpoint availability and response formatting.
- *AI QA Recommendations & Auto-Fix:* Generates actionable fixes and valid JSON snippets for broken manifests.
- *Auto-Generated QA Test Suite:* Creates Positive and Negative API test cases from target capabilities.
- *Self-Compliant Agentic Site:* Exposes its own /.well-known/agent.json and /runtime.js browser runtime.
