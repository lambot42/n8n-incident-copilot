# Incident Copilot for n8n

**Seven monitoring events. One checkout outage. Two chat timeouts.** A delivery receipt turns up in the history of both requests, but its key matches only one. While an AI Agent investigates the outage, n8n keeps the other delivery open for an operator.

I adapted the intake logic of a Python incident bot into three runnable n8n workflows. The primary version uses GPT-5.4 mini, two read-only tools and an engineer review form. The other two let reviewers explore the same incident without an OpenAI account.

[OpenAI workflow](workflows/openai.json) · [Run notes](docs/openai.md) · [Review form](docs/assets/review-form.png) · [Offline workflow](workflows/offline.json)

![Executed n8n agent branch with read-only tools, a structured output parser, evidence checks and a human revision decision](docs/assets/openai-execution.png)

## Try it in 90 seconds

1. Download the repository ZIP from **Code → Download ZIP** and extract it. Open `index.html` locally to compare a live run, a rejected answer and a simulated outage. The walkthrough makes no API calls.
2. In a blank n8n workflow, choose **… → Import → From file**, select [workflows/offline.json](workflows/offline.json) and click **Execute**. This path uses a stored model proposal. The incident logic, evidence check and review form run in n8n.
3. Choose **Approve draft** or **Request revision**. Inspect the final node. In both cases `sent` stays false and `pending` still contains `AL-105`. If the popup is blocked, open the form from **Engineer review**.

## What the live run revealed

An early model response put five alert IDs into a field reserved for one supporting signal. The answer was valid JSON. **Check evidence** withheld it because no individual alert matched that string. I tightened the schema and prompt, and kept the independent check against the actual tool results.

In the next run the model chose **AL-103**, an exhausted connection pool. The agent retrieved runbook **RB-17** and previous incident **INC-042**. Both pointed to database wait times as a useful diagnostic. The reviewer still needed metrics to establish cause.

| Decision | Recorded result |
| --- | --- |
| Register alerts | One incident, five unique alerts, one suppressed replay and one invalid input |
| Reconcile chat delivery | Four confirmed operations. MSG-20 matched AL-104. AL-105 stayed pending. |
| Investigate | Two local lookups and three GPT-5.4 mini calls via the Responses API. n8n recorded 3,013 tokens for this run. |
| Review the draft | I selected **Request revision**. The workflow ended in `revision_requested` without sending a message. |

[Inspect the recorded inputs and outputs](docs/openai-run.json) · [Read the integration and failure notes](docs/openai.md)

## Choose a workflow

Each file is a complete, inactive workflow with a manual trigger. Import only the version you want to run.

| Version | What it exercises | Requirements |
| --- | --- | --- |
| [OpenAI](workflows/openai.json) | Native AI Agent, live model calls, two tools, structured output, reference checks and review | [One OpenAI credential](docs/openai.md). Sends synthetic facts and tool results to OpenAI. API charges may apply. |
| [Simulator](workflows/simulator.json) | Native agent and tools with scripted responses. Inject an unknown reference or a model outage. | [Local Node.js simulator](docs/simulator.md) and an Ollama connection to it. No API key or model download. |
| [Offline](workflows/offline.json) | Incident processing and a human decision using a stored proposal and tool observations | n8n only. No credentials. |

## How the workflow makes decisions

- **Registration** uses the alert ID to suppress a repeat and the affected service to group new symptoms under an open incident. A 202 records intake only.
- **Delivery** assigns a stable key to each operation. A proven rejection before commit allows one retry. A timeout requires an exact receipt match or manual review.
- **Investigation** gives the model selected facts and two local lookup tools. The parser checks structure. A separate node verifies the alert, source IDs and service against this execution. A provider error routes to manual triage.
- **Review** gives the engineer 15 minutes to decide on a draft. The agent has no tool for sending messages or changing infrastructure.

## Verification and limits

I tested all three exports in the n8n 2.50.20 editor. Live inference reached the revision path. The simulator covered approval, revision, an invented citation and a provider failure. The [test matrix](docs/simulator.md#reproduce-the-failure-paths) explains how to reproduce these cases.

Run the dependency-free local checks with Node.js 24 from the repository root.

```sh
node --check simulator/replay-model.mjs
node --test
```

The tests exercise the exported registration and evidence code with local fixtures, check graph wiring and compare the captured run with the walkthrough. They use no API keys and do not start n8n.

**Scope.** The incident, chat receipts, runbooks and historical records are synthetic. State resets on every run. Production use would require transactional alert claims, a durable outbox, authenticated review, scoped retrieval and evaluation against labelled incidents. The demo has no outbound chat or remediation action.
