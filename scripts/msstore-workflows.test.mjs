import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const wf = (name) => readFileSync(join(root, '.github/workflows', name), 'utf8');

const parseYaml = (text) => {
  const dir = execFileSync('mktemp', ['-d']).toString().trim();
  const path = join(dir, 'w.yml');
  writeFileSyncSafe(path, text);
  const out = execFileSync('python3', ['-c', PY_PARSE, path]).toString();
  return JSON.parse(out);
};
import { writeFileSync as writeFileSyncSafe } from 'node:fs';

const triggersOf = (parsed) => parsed.on ?? parsed.true ?? parsed['true'];

const PY_PARSE = `
import json, sys
try:
    import yaml
except ImportError:
    sys.exit(3)
with open(sys.argv[1]) as f:
    print(json.dumps(yaml.safe_load(f)))
`;

test('all workflow YAML files parse', () => {
  for (const name of ['build-windows.yml', 'sync-msstore-draft.yml', 'submit-msstore-certification.yml']) {
    const parsed = parseYaml(wf(name));
    assert.ok(parsed.name, `${name} deve ter name`);
  }
});

// ---------------- Gate B: workflow de tag sem segredo Store ----------------

test('build-windows (tag) não referencia segredos de submissão da Store', () => {
  const text = wf('build-windows.yml');
  for (const banned of ['AZURE_AD_APPLICATION_SECRET', 'SELLER_ID', 'MS_STORE_PRODUCT_ID',
    'api.store.microsoft.com', 'msstore publish', 'login.microsoftonline.com']) {
    assert.ok(!text.includes(banned), `build-windows.yml não deve conter ${banned}`);
  }
});

test('build-windows não dispara workflow de Store automaticamente', () => {
  const text = wf('build-windows.yml');
  assert.ok(!text.includes('msstore-release.yml'), 'sem dispatch encadeado de workflow Store');
  assert.ok(!text.includes('sync-msstore-draft'), 'sem dispatch encadeado de sync draft');
  assert.ok(!text.includes('submit-msstore-certification'), 'sem dispatch encadeado de submit');
});

test('msstore-release.yml legado não existe mais (substituído por sync/submit dispatch)', () => {
  assert.throws(() => wf('msstore-release.yml'), 'msstore-release.yml deve ter sido removido');
});

// ---------------- Gate C: sync-msstore-draft ----------------

test('sync-msstore-draft só dispara via workflow_dispatch', () => {
  const parsed = parseYaml(wf('sync-msstore-draft.yml'));
  assert.deepEqual(Object.keys(triggersOf(parsed)), ['workflow_dispatch']);
});

test('sync-msstore-draft usa environment microsoft-store-draft', () => {
  const parsed = parseYaml(wf('sync-msstore-draft.yml'));
  const jobs = Object.values(parsed.jobs);
  const storeJobs = jobs.filter(j => JSON.stringify(j.steps ?? []).includes('msstore-cli'));
  assert.ok(storeJobs.length > 0, 'existe job que chama msstore-cli');
  for (const job of storeJobs) {
    assert.equal(job.environment, 'microsoft-store-draft');
  }
});

test('sync-msstore-draft exige input tag', () => {
  const parsed = parseYaml(wf('sync-msstore-draft.yml'));
  const inputs = triggersOf(parsed).workflow_dispatch.inputs;
  assert.ok(inputs.tag?.required === true, 'input tag obrigatório');
});

// ---------------- t_02069f8f: probe API nova MSIX (read-only) ----------------

const probeStep = () => {
  const parsed = parseYaml(wf('sync-msstore-draft.yml'));
  const steps = Object.values(parsed.jobs)[0].steps;
  return steps.find((s) => (s.name ?? '').includes('API nova MSIX'));
};

test('t_02069f8f: input partner_center_id é opcional (default vazio)', () => {
  const parsed = parseYaml(wf('sync-msstore-draft.yml'));
  const input = triggersOf(parsed).workflow_dispatch.inputs.partner_center_id;
  assert.ok(input, 'input partner_center_id existe');
  assert.notEqual(input.required, true, 'partner_center_id NÃO é obrigatório');
});

test('t_02069f8f: probe API nova é GET-only (zero mutação)', () => {
  const step = probeStep();
  assert.ok(step, 'step do probe API nova existe');
  const run = step.run ?? '';
  assert.ok(run.includes('method: "GET"') || run.includes("method: 'GET'"), 'fetch do probe usa GET');
  // Mutações proibidas: a partir do fetch do product (api.store) em diante —
  // só GET. POST existe apenas no fetch do token (login.microsoftonline).
  const productIdx = run.indexOf('const url =');
  assert.ok(productIdx > 0, 'probe monta URL do product');
  const productPart = run.slice(productIdx);
  assert.ok(!/method:\s*["'](POST|PUT|PATCH|DELETE)["']/.test(productPart), 'probe do product é GET-only (zero mutação)');
});

test('t_02069f8f: probe API nova usa continue-on-error e env (sem interpolação em run:)', () => {
  const step = probeStep();
  assert.equal(step['continue-on-error'], true, 'probe é diagnóstico: não derruba o job');
  assert.ok(step.env?.PARTNER_CENTER_ID, 'input vai via env:');
  assert.ok(!step.run.includes('${{'), 'run: não interpola expressões GH (anti-injeção)');
});

test('t_02069f8f: probe API nova manda token v2 + X-Seller-Account-Id', () => {
  const run = probeStep().run ?? '';
  assert.ok(run.includes('https://api.store.microsoft.com/.default'), 'scope v2 da API nova');
  assert.ok(run.includes('X-Seller-Account-Id'), 'header de seller presente');
  assert.ok(run.includes('/submission/v1/product/'), 'endpoint product da API nova');
});


// ---------------- Gate D: submit-msstore-certification ----------------

test('submit-msstore-certification só workflow_dispatch e exige expected_submission_id', () => {
  const parsed = parseYaml(wf('submit-msstore-certification.yml'));
  const triggers = triggersOf(parsed);
  assert.deepEqual(Object.keys(triggers), ['workflow_dispatch']);
  const inputs = triggers.workflow_dispatch.inputs;
  assert.ok(inputs.expected_submission_id?.required === true);
});

test('submit-msstore-certification usa environment separado microsoft-store-certification', () => {
  const parsed = parseYaml(wf('submit-msstore-certification.yml'));
  const jobs = Object.values(parsed.jobs);
  assert.ok(jobs.length > 0);
  for (const job of jobs) {
    assert.equal(job.environment, 'microsoft-store-certification');
  }
});

test('nenhum workflow automático referencia POST /submit', () => {
  for (const name of ['build-windows.yml', 'release.yml', 'board-sync.yml', 'ci.yml']) {
    const text = wf(name).replace(/#.*$/gm, '');
    assert.ok(!text.includes('/submit'), `${name} não pode chamar /submit`);
    assert.ok(!text.includes('submit-msstore-certification'), `${name} não pode despachar certificação`);
  }
});
