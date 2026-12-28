# Incident Copilot with OpenAI

[Case study](../README.md) · [Importable workflow](../workflows/openai.json) · [Executed agent branch](assets/openai-execution.png) · [Review form](assets/review-form.png) · [Run summary](openai-run.json)

## Run with your own API credential

1. In a blank n8n workflow, choose **… → Import → From file** and open `workflows/openai.json`. The export is inactive and contains no credentials.
2. Open **OpenAI Chat Model**. Select or create an **OpenAI** credential in n8n. Use an API project with available credits and access to `gpt-5.4-mini`. Keep **Use Responses API** enabled. This one model node serves the agent and the parser’s optional repair step.
3. Click **Execute** only when ready to use the API. Selected synthetic incident facts, model instructions and tool results are sent to OpenAI. Usage may incur charges. The [offline workflow](../workflows/offline.json) runs without an API account.
4. If the references match, the **Engineer review** form opens. Allow the local popup or follow the form link on the waiting node. Choose **Approve draft** or **Request revision** and submit. Both outcomes are previews. Approval produces a draft and leaves `sent` false.
5. Inspect **Verify replay**, **Incident Copilot**, **Check evidence** and the terminal node. The exact model output can vary. A held proposal is a valid outcome when the references fail verification.

## One completed run

Tested manually in n8n 2.50.20 using the built-in JavaScript runner. The [JSON summary](openai-run.json) contains selected output fields and per-call token counts, with no credential data, execution URLs or instance identifiers.

| Step | Evidence from the run |
| --- | --- |
| Intake | Seven events in 67 seconds, one incident, five unique registrations, one suppressed replay and one quarantined input |
| Delivery | Four confirmed operations. One safe retry after rejection and one recovered receipt. AL-105 remained unconfirmed. |
| Investigation | AL-103 reported an exhausted connection pool. `lookup_runbook` retrieved RB-17 by service. `find_precedent` matched INC-042 by symptom. |
| Model proposal | Medium confidence. Check pool utilization, wait time, database latency and deployment timing. |
| Independent verification | The cited alert existed. Both source IDs matched actual tool responses for the same service. No issues were recorded. |
| Human decision | The tester selected **Request revision**. The workflow ended at **Keep on hold** with `revision_requested`, `pending = ["AL-105"]` and `sent = false`. |

**Draft returned by the model**

> We’re investigating elevated checkout errors and slower order handling. Customers may see delays while we review the issue and its impact.

The three model calls used 953, 941 and 1,119 tokens according to n8n. The total of 3,013 covers this run only. It excludes earlier setup and failure tests.

## How failures shaped the workflow

- **API configuration.** A request using Chat Completions with low reasoning effort and function tools failed. I switched to the Responses API. Model errors route to **Model unavailable** and preserve the incident for manual triage.
- **Evidence quality.** A live response returned a list of IDs where one alert was required. The check blocked it before review. The schema now specifies a single identifier pattern, and the prompt asks for the most specific supporting symptom.
- **Review safety.** The structured parser validates shape. **Check evidence** compares tool names, IDs and service scope, then applies length and content checks. An engineer still decides whether the interpretation is plausible. The agent has no tool for publishing a message or changing infrastructure.

## Verification boundaries

Live inference was exercised through the revision path. The [simulator](simulator.md) separately covers approval, revision, an invented runbook and service failure. The offline workflow completed an approval. The 15-minute timeout and automatic JSON repair are configured but were not separately verified. The demo uses local synthetic records and a three-turn memory window scoped to the current workflow, execution and incident.
