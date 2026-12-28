import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const load = path => JSON.parse(read(path));
const report = load('docs/openai-run.json');
const variants = ['openai', 'simulator', 'offline'];
const workflows = Object.fromEntries(variants.map(id => [id, load('workflows/' + id + '.json')]));
const params = (w, name) => w.nodes.find(n => n.name === name).parameters;
const sample = (w, name) => JSON.parse(params(w, name).jsonOutput);
const targets = (w, name, port = 'main') =>
  w.connections[name][port].flat().map(edge => edge.node);

// Run the repository's own Code node bodies with just the n8n inputs they use.
// This is a unit test, not a workflow importer or an interpreter for external files.
function execute(w, name, context) {
  const code = params(w, name).jsCode;
  const result = runInNewContext('(function () {\n' + code + '\n})()', context, { timeout: 1000 });
  return JSON.parse(JSON.stringify(result));
}

for (const [id, w] of Object.entries(workflows)) {
  test(id + ' has a complete manual graph and no saved credentials', () => {
    assert.equal(w.active, false);
    assert.deepEqual(w.pinData, {});
    assert.equal(new Set(w.nodes.map(n => n.id)).size, w.nodes.length);
    const names = new Set(w.nodes.map(n => n.name));
    assert.equal(names.size, w.nodes.length);
    assert.equal(w.nodes.filter(n => n.type.endsWith('.manualTrigger')).length, 1);
    const linked = new Set();
    for (const [from, ports] of Object.entries(w.connections)) {
      assert(names.has(from), from);
      linked.add(from);
      for (const [port, outputs] of Object.entries(ports)) {
        for (const edge of outputs.flat()) {
          assert.equal(port, edge.type);
          assert(names.has(edge.node), edge.node);
          linked.add(edge.node);
        }
      }
    }
    for (const n of w.nodes) {
      assert(!n.credentials, n.name);
      if (!n.type.endsWith('.stickyNote')) assert(linked.has(n.name), n.name);
    }
    assert.deepEqual(targets(w, 'References match?'), ['Engineer review', 'Withhold proposal']);
    assert.deepEqual(targets(w, 'Approved?'), ['Approved draft', 'Keep on hold']);
    for (const name of ['Approved draft', 'Keep on hold']) {
      const fields = params(w, name).assignments.assignments;
      assert.equal(fields.find(f => f.name === 'sent').value, false);
      assert(!w.connections[name]);
    }
    if (id !== 'offline') {
      assert.deepEqual(targets(w, 'Incident Copilot'), ['Check evidence', 'Model unavailable']);
      assert.deepEqual(w.nodes.filter(n => n.type.endsWith('.toolCode')).map(n => n.name).sort(),
        ['find_precedent', 'lookup_runbook']);
    }
  });

  test(id + ' registers one incident and ignores the duplicate and invalid input', () => {
    const { deliveries } = sample(w, 'Load seven events');
    const register = batch => execute(w, 'Register alerts', {
      $input: { all: () => batch.map(json => ({ json })) },
    }).map(item => item.json);
    const rows = register(deliveries);
    assert.deepEqual(rows.map(r => r.status), [202, 200, 202, 202, 202, 202, 400]);
    assert.deepEqual(rows.map(r => r.incident), report.timeline.map(r => r.incident));
    assert.equal(rows[1].intake, 'duplicate');
    assert.equal(rows[6].intake, 'invalid');
    const other = register([...deliveries, { ...deliveries[0], id: 'AL-106', service: 'catalog-api' }]);
    assert.equal(other.at(-1).incident, 'INC-002');
  });
}

const live = workflows.openai;
const alerts = report.timeline.filter(r => !['suppressed', 'quarantined'].includes(r.action));
const scope = { incident: report.result.incident, service: 'checkout-api', pending: ['AL-105'], alerts };
const assess = (w, data) => execute(w, 'Check evidence', {
  $json: data,
  $: name => {
    assert.equal(name, 'Select incident facts');
    return { first: () => ({ json: scope }) };
  },
})[0].json;

function capturedAnswer() {
  const steps = Object.entries(report.sources).map(([tool, row]) => ({
    action: { tool },
    observation: JSON.stringify([{ response: JSON.stringify(row) }]),
  }));
  return { output: { ...report.review.proposal }, intermediateSteps: steps };
}

test('the OpenAI model powers both the agent and JSON repair', () => {
  const m = params(live, 'OpenAI Chat Model');
  assert.equal(m.model.value, report.model);
  assert.equal(m.responsesApiEnabled, true);
  assert.deepEqual(targets(live, 'OpenAI Chat Model', 'ai_languageModel'),
    ['Incident Copilot', 'Proposal schema']);
  assert.equal(params(live, 'Proposal schema').autoFix, true);
});

test('both read-only tools reproduce the recorded sources', () => {
  const inputs = { lookup_runbook: { service: 'checkout-api' }, find_precedent: { symptom: 'connection pool' } };
  for (const [name, query] of Object.entries(inputs)) {
    assert.deepEqual(JSON.parse(execute(live, name, { query })), report.sources[name]);
  }
});

test('the captured answer and the offline fixture both reach review', () => {
  assert.equal(assess(live, capturedAnswer()).evidence, 'matched');
  const w = workflows.offline;
  assert.equal(assess(w, sample(w, 'Load sample proposal')).evidence, 'matched');
});

for (const [description, change] of [
  ['multiple alert IDs', data => { data.output.signal = 'AL-101, AL-103'; }],
  ['an invented citation', data => { data.output.runbook = 'RB-999'; }],
  ['missing tool evidence', data => { data.intermediateSteps = []; }],
  ['a reference from another service', data => {
    data.intermediateSteps[0].observation = JSON.stringify({ id: 'RB-17', service: 'catalog-api' });
  }],
]) {
  test('the evidence check withholds a draft with ' + description, () => {
    const data = capturedAnswer();
    change(data);
    const decision = assess(live, data);
    assert.equal(decision.evidence, 'hold');
    assert.equal(decision.proposal, null);
    assert.deepEqual(decision.pending, ['AL-105']);
  });
}

test('the recorded outcome and the standalone page agree', () => {
  const [recovered, pending] = report.timeline.slice(4, 6);
  assert.equal(recovered.operationKey, recovered.historyKey);
  assert.equal(pending.historyKey, recovered.operationKey);
  assert.notEqual(pending.operationKey, pending.historyKey);
  assert.equal(pending.receipt, null);
  assert.deepEqual(report.result.pending, [pending.id]);
  assert.equal(report.result.sent, false);
  assert.equal(report.tokenTotal, report.calls.reduce((sum, call) => sum + call.totalTokens, 0));
  const embedded = read('index.html').match(/const run=(.+);\n/);
  assert.deepEqual(JSON.parse(embedded[1]), report);
});

test('local walkthrough and documentation links resolve', () => {
  for (const file of ['README.md', 'docs/openai.md', 'docs/simulator.md', 'index.html']) {
    const pattern = file.endsWith('.html') ? /(?:src|href)="([^"]+)"/g : /\]\(([^)]+)\)/g;
    for (const [, path] of read(file).matchAll(pattern)) {
      const url = new URL(path, new URL(file, root));
      assert(url.href.startsWith(root.href) && existsSync(url), file + ' → ' + path);
    }
  }
});
