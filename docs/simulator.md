# Incident Copilot · Simulator and offline review

[Portfolio overview](../README.md) · [Live OpenAI version](openai.md) · [Recorded OpenAI execution](openai-run.json)

This directory preserves the reproducible test versions. The separate OpenAI workflow completed a live GPT-5.4 mini run through engineer review.

**Can an on-call engineer trust an AI-generated status update during an outage?**

A checkout incident generates seven monitoring events in 67 seconds. One chat delivery remains unconfirmed. The workflow asks an agent to investigate the symptoms, verifies its references and puts a draft in front of an engineer. Approving the draft leaves the outstanding delivery untouched.

[Full workflow](assets/simulator-canvas.png) · [Engineer review form](assets/simulator-form.png) · [Agent JSON](../workflows/simulator.json) · [No-setup JSON](../workflows/offline.json)

![Agent, evidence checks and approval branch after a successful n8n execution](assets/simulator-agent.png)

## Review in 90 seconds

1. Import **workflows/offline.json** into a blank n8n workflow using **… → Import → From file**. Click **Execute**. This version uses a stored proposal and tool observations. It runs without a model, credentials or a separate process.
2. In the review form, compare the proposed diagnosis with the evidence. AL-103 reports an exhausted connection pool. A previous outage had similar symptoms. A read-only metrics check can test the hypothesis. Choose **Approve draft** or **Request revision** and submit. If the popup is blocked, open the form link on **Engineer review**.
3. Inspect **Approved draft** or **Keep on hold**. Both keep `sent = false` and `pending = ["AL-105"]`. Open **Verify replay** for the seven original decisions and chat receipts.

## Run the native AI Agent

**workflows/simulator.json** includes the entire incident workflow and the agent cluster. The included Node.js script plays the part of a chat model. Its tool calls and proposed answer are scripted for this fictional incident. n8n executes the agent loop, both lookups, memory, output parsing, evidence checks and review form. This exercises the integration without running inference.

For a local self-hosted n8n instance on the same host as Node.js, run the following command from the repository root with Node.js 22 or later. The [simulator](../simulator/replay-model.mjs) uses only built-in modules.

```sh
node simulator/replay-model.mjs
```

1. In n8n create an **Ollama** credential with Base URL `http://127.0.0.1:15939`. Leave the API key blank. The script binds to loopback and implements only the endpoints needed for this demo.
2. Import **workflows/simulator.json**. Select this credential in **Replay chat model** and **Repair JSON only**. Keep the model set to `incident-replay:demo`. Credential references are omitted from the export.
3. Click **Execute** and submit the review form. Inspect **Incident Copilot** for the tool calls and **Check evidence** for the accepted proposal. Stop the script with Ctrl+C after the walkthrough.

The loopback fixture requires a shared network namespace. For n8n Cloud or a separate container, use the self-contained walkthrough. For live inference, use the [OpenAI workflow](../workflows/openai.json). It has a dedicated OpenAI Chat Model node and a stricter identifier schema.

## Why these boundaries matter

| Decision | Owner | Failure behavior |
| --- | --- | --- |
| Register and deliver | Deterministic n8n branches | Deduplicate by alert ID, correlate by service and reconcile delivery by operation key. Never resend on timeout alone. |
| Investigate | Native AI Agent | Read selected facts, retrieve a runbook by service and search past incidents by symptom. Cap the loop at five iterations. Errors return the incident to manual triage. |
| Check the proposal | Structured Output Parser and Code | The parser can request a JSON repair. The independent check compares alert and source IDs with this execution's observations, checks service scope and rejects unsafe text. Missing evidence withholds the draft. |
| Decide | Engineer in an n8n Wait form | Only an explicit approval releases a preview. Revision or a missing decision keeps the draft on hold. The form has a 15-minute limit. |

Simple Memory uses a three-turn window keyed by workflow, execution and incident. Every manual replay starts with an empty history. The tools search small synthetic records by exact service and keyword overlap. Reference checks establish provenance. An engineer still needs to assess the proposed cause.

## Reproduce the failure paths

Stop the running fixture before changing modes, then execute the agent workflow again. These cases were exercised in the n8n 2.50.20 editor with the built-in JavaScript runner.

| Fixture command | Review choice | Observed state |
| --- | --- | --- |
| `node simulator/replay-model.mjs` | Approve draft | `approved_draft` |
| `node simulator/replay-model.mjs` | Request revision | `revision_requested` |
| `node simulator/replay-model.mjs bad-reference` | Form withheld because RB-999 was never returned | `evidence_hold` |
| `node simulator/replay-model.mjs unavailable` | Simulated provider error | `manual_triage` |

Both JSON files passed SDK validation and editor import. The connected test used a local credential. The offline version also completed an approval. The review timeout and automatic JSON repair are configured but were not separately exercised.

## Production considerations

This is a manual portfolio demo with synthetic data. Registration state lasts for one execution. Before deployment, use transactional claims and an outbox, authenticated reviewer identity, durable decision records, expiry checks, scoped retrieval and evaluation against real incident patterns. Keep sending and remediation behind independent authorization. The current workflow has no outbound chat or remediation action.
