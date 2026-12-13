// Testes do msstore-cli.mjs — Microsoft Store submission API CLÁSSICA
// (manage.devcenter.microsoft.com). Fetch mockado por endpoint: sem rede.
// Contrato: SPEC frozen 1.0.0 (msstore-automation) §10.
import { test, beforeEach, describe } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { runCommand, CliError } from './msstore-cli.mjs';
import { guardCommitReady, pickSingleAssetEntry, zipStoredSingleFile, redactUrl, assertStorePackageExtension } from './msstore-release-helpers.mjs';

const ENV = {
  MSSTORE_TENANT_ID: '7010ea00-1029-49a4-9ff7-ca91746fcf56',
  MSSTORE_CLIENT_ID: 'f7d4c612-fdf3-4191-a59d-167bd309cdd7',
  MSSTORE_CLIENT_SECRET: 'segredo-super-secreto',
  MSSTORE_PRODUCT_ID: '9N1WPDQKFLR9',
};

const TOKEN_URL = `https://login.microsoftonline.com/${ENV.MSSTORE_TENANT_ID}/oauth2/v2.0/token`;
const API = (path) => `https://manage.devcenter.microsoft.com/v1.0/my/applications/9N1WPDQKFLR9${path}`;

const APP_RESOURCE = {
  id: '9N1WPDQKFLR9',
  primaryName: 'LouvorJA - PIANO',
  lastPublishedApplicationSubmission: { id: '1152921504621086517', resourceLocation: 'applications/9N1WPDQKFLR9/submissions/1152921504621086517' },
  pendingApplicationSubmission: null,
};

const SUBMISSION_RESOURCE = {
  id: '1152921504621243540',
  status: 'PendingCommit',
  applicationCategory: 'Music',
  visibility: 'Public',
  targetPublishMode: 'Manual',
  listings: { 'pt-BR': { baseListing: { description: 'desc' } } },
  pricing: { trialPeriod: 'NoTrial', priceId: 'free' },
  fileUploadUrl: 'https://productingestionbin1.blob.core.windows.net/ingestion/3f2e1d00-1111-2222-3333-444444444444?sv=SECRET&sas=signature-NAO-LOGAR',
  applicationPackages: [
    { fileName: 'LouvorJA-PIANO-1.29.1-x64.appx', fileStatus: 'Uploaded', id: '1152921504620138797', version: '1.29.1.0' },
  ],
  packageDeliveryOptions: { packageRollout: { isPackageRollout: false } },
};

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  };
}

// fetch mockado: routes {chave: resp | fn(req)} — chave exata OU regex-literal
// em string ("/padrão/" vira RegExp).
function mockFetch(routes) {
  const entries = Object.entries(routes).map(([key, resp]) => {
    let pattern = key;
    if (key.length > 2 && key.startsWith('/') && key.endsWith('/')) pattern = new RegExp(key.slice(1, -1));
    return [pattern, resp];
  });
  const calls = [];
  const impl = async (url, opts = {}) => {
    const u = String(url);
    calls.push({ url: u, method: opts.method ?? 'GET', headers: opts.headers ?? {}, body: opts.body });
    for (const [pattern, resp] of entries) {
      if (u === pattern || (pattern instanceof RegExp && pattern.test(u))) {
        return typeof resp === 'function' ? resp({ url: u, opts }) : resp;
      }
    }
    return jsonResponse({ message: 'rota não mockada: ' + u }, 500);
  };
  impl.calls = calls;
  return impl;
}

const logs = [];
const log = (m) => logs.push(String(m));
beforeEach(() => { logs.length = 0; });

describe('status (GET /applications/{id})', () => {
  test('retorna ids de published e pending', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse({ ...APP_RESOURCE, pendingApplicationSubmission: { id: '1152921504621243487' } }),
    });
    const out = await runCommand('status', [], { env: ENV, fetchImpl: fetchMock, log });
    assert.deepEqual(out, {
      applicationId: '9N1WPDQKFLR9',
      primaryName: 'LouvorJA - PIANO',
      lastPublishedSubmissionId: '1152921504621086517',
      pendingSubmissionId: '1152921504621243487',
    });
    assert.ok(fetchMock.calls.some((c) => c.url === API('') && c.method === 'GET'));
    assert.ok(fetchMock.calls[0].url.startsWith('https://login.microsoftonline.com/'));
    // Sem header de seller (não existe na API clássica) e scope correto:
    assert.equal(fetchMock.calls[0].headers['X-Seller-Account-Id'], undefined);
    assert.ok(String(fetchMock.calls[0].body).includes('scope=https%3A%2F%2Fmanage.devcenter.microsoft.com%2F.default'));
    assert.equal(fetchMock.calls[1].headers.Authorization, 'Bearer tok');
  });

  test('404 vira store_api_error com http_status', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse({ message: 'resource not found' }, 404),
    });
    await assert.rejects(() => runCommand('status', [], { env: ENV, fetchImpl: fetchMock, log }), (e) => {
      assert.equal(e.code, 'store_api_error');
      assert.equal(e.extra.http_status, 404);
      return true;
    });
  });

  test('credencial ausente → missing_credentials', async () => {
    await assert.rejects(() => runCommand('status', [], { env: {}, fetchImpl: mockFetch({}), log }), (e) => e.code === 'missing_credentials');
  });

  test('401 em GET re-obtém token UMA vez e repete a leitura', async () => {
    let counter = 0;
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok2', expires_in: 3600 }),
      [API('')]: () => { counter++; return counter === 1 ? jsonResponse({ message: 'expired' }, 401) : jsonResponse(APP_RESOURCE); },
    });
    const out = await runCommand('status', [], { env: ENV, fetchImpl: fetchMock, log });
    assert.equal(out.applicationId, '9N1WPDQKFLR9');
    assert.equal(fetchMock.calls.filter((c) => c.url === TOKEN_URL).length, 2);
    assert.equal(counter, 2);
  });
});

describe('create-submission', () => {
  test('com pending e sem flag → pending_submission_exists', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse({ ...APP_RESOURCE, pendingApplicationSubmission: { id: 's-pending' } }),
    });
    await assert.rejects(() => runCommand('create-submission', [], { env: ENV, fetchImpl: fetchMock, log }), (e) => {
      assert.equal(e.code, 'pending_submission_exists');
      assert.equal(e.extra.pendingSubmissionId, 's-pending');
      return true;
    });
    // nenhuma mutação na API da Store aconteceu (POST do token não conta):
    const hostname = (u) => { try { return new URL(u).hostname; } catch { return '<inválida>'; } };
    assert.ok(!fetchMock.calls.some((c) => c.method !== 'GET' && hostname(c.url) === 'manage.devcenter.microsoft.com'));
  });

  test('com --delete-pending deleta a pending, nunca a published, e cria draft', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse({ ...APP_RESOURCE, pendingApplicationSubmission: { id: 's-pending' } }),
      [API('/submissions/s-pending')]: jsonResponse({}, 204),
      [API('/submissions')]: () => {
        const body = { ...SUBMISSION_RESOURCE, id: 's-nova' };
        return jsonResponse(body);
      },
    });
    const out = await runCommand('create-submission', ['--delete-pending'], { env: ENV, fetchImpl: fetchMock, log });
    assert.equal(out.submissionId, 's-nova');
    assert.equal(out.deletedPendingSubmissionId, 's-pending');
    assert.equal(out.status, 'PendingCommit');
    const del = fetchMock.calls.find((c) => c.method === 'DELETE');
    assert.ok(del, 'DELETE chamado');
    assert.equal(del.url, API('/submissions/s-pending'));
  });

  test('recusa deletar quando pending == lastPublished', async () => {
    const same = '1152921504621086517';
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse({ ...APP_RESOURCE, pendingApplicationSubmission: { id: same } }),
    });
    await assert.rejects(() => runCommand('create-submission', ['--delete-pending'], { env: ENV, fetchImpl: fetchMock, log }), (e) => e.code === 'delete_refused');
    assert.ok(!fetchMock.calls.some((c) => c.method === 'DELETE'));
  });
});

describe('upload-package + SAS', () => {
  test('PUT do ZIP ao blob com header BlockBlob e SAS nunca logada', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'upl-'));
    try {
      const zipPath = join(tmp, 'p.zip');
      writeFileSync(zipPath, Buffer.from('zip-bytes'));
      const fetchMock = mockFetch({
        [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
        [API('/submissions/s-1')]: jsonResponse(SUBMISSION_RESOURCE),
        [/^https:\/\/[a-z0-9-]*\.blob\.core\.windows\.net\/ingestion\//]: jsonResponse({}, 201),
      });
      const out = await runCommand('upload-package', ['s-1', zipPath], { env: ENV, fetchImpl: fetchMock, log });
      assert.equal(out.submissionId, 's-1');
      assert.equal(out.uploadedBytes, 9);
      const put = fetchMock.calls.find((c) => c.method === 'PUT' && c.url.includes('blob.core'));
      assert.ok(put, 'PUT ao blob feito');
      assert.equal(put.headers['x-ms-blob-type'], 'BlockBlob');
      assert.equal(put.headers['Content-Length'], '9');
      // SAS nunca aparece inteira em log:
      for (const l of logs) assert.ok(!l.includes('sv=SECRET'), 'SAS vazou em log: ' + l);
      assert.ok(logs.some((l) => l.includes('(redigida)')), 'log menciona SAS redigida');
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });
});

describe('submission-status / commit', () => {
  test('mapeia status, errors, warnings e certificationReports', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('/submissions/s-1/status')]: jsonResponse({
        status: 'CertificationFailed',
        statusDetails: {
          errors: [{ code: 'PackageValidationFailed' }],
          warnings: [{ code: 'ListingOptOutWarning' }],
          certificationReports: [{ reportUrl: 'https://example.com/report.pdf' }],
        },
      }),
    });
    const out = await runCommand('submission-status', ['s-1'], { env: ENV, fetchImpl: fetchMock, log });
    assert.equal(out.status, 'CertificationFailed');
    assert.deepEqual(out.errors, ['PackageValidationFailed']);
    assert.deepEqual(out.warnings, ['ListingOptOutWarning']);
    assert.deepEqual(out.certificationReportUrls, ['https://example.com/report.pdf']);
  });

  test('commit faz POST único sem body', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('/submissions/s-1/commit')]: jsonResponse({ status: 'CommitStarted' }),
    });
    const out = await runCommand('commit', ['s-1'], { env: ENV, fetchImpl: fetchMock, log });
    assert.deepEqual(out, { submissionId: 's-1', status: 'CommitStarted' });
    assert.equal(fetchMock.calls.filter((c) => c.url === API('/submissions/s-1/commit')).length, 1);
  });
});

describe('submit (Gate D: guard + commit + poll)', () => {
  const okEnv = { ...ENV };
  test('guard rejeita sem pending, com id divergente e com status != PendingCommit', async () => {
    const cases = [
      { app: APP_RESOURCE, status: { status: 'PendingCommit' }, expected: 's-1' }, // sem pending
      { app: { ...APP_RESOURCE, pendingApplicationSubmission: { id: 's-2' } }, status: { status: 'PendingCommit' }, expected: 's-1' }, // divergente
      { app: { ...APP_RESOURCE, pendingApplicationSubmission: { id: 's-1' } }, status: { status: 'CommitStarted' }, expected: 's-1' }, // status errado
    ];
    for (const { app, status, expected } of cases) {
      const fetchMock = mockFetch({
        [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
        [API('')]: jsonResponse(app),
        [API(`/submissions/${expected}/status`)]: jsonResponse(status),
      });
      await assert.rejects(() => runCommand('submit', [expected], { env: okEnv, fetchImpl: fetchMock, log }), (e) => {
        assert.equal(e.code, 'submit_refused');
        assert.ok(e.message.includes('submit recusado'));
        assert.equal(e.extra.expectedSubmissionId, expected);
        return true;
      });
      assert.ok(!fetchMock.calls.some((c) => c.url.includes('/commit')), 'commit não pode rodar com guard vermelho');
    }
  });

  test('guard verde → commit único → poll até Published', async () => {
    let polls = 0;
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse({ ...APP_RESOURCE, pendingApplicationSubmission: { id: 's-1' } }),
      [API('/submissions/s-1/status')]: () => {
        polls++;
        return jsonResponse(polls === 1 ? { status: 'PendingCommit' } : { status: 'Published' });
      },
      [API('/submissions/s-1/commit')]: jsonResponse({ status: 'CommitStarted' }),
    });
    const out = await runCommand('submit', ['s-1'], { env: okEnv, fetchImpl: fetchMock, log, sleep: async () => {} });
    assert.equal(out.finalPollStatus, 'Published');
    assert.equal(out.submissionId, 's-1');
    assert.equal(fetchMock.calls.filter((c) => c.url === API('/submissions/s-1/commit')).length, 1);
  });

  test('poll termina em falha com errors + certificationReports no erro', async () => {
    let polls = 0;
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse({ ...APP_RESOURCE, pendingApplicationSubmission: { id: 's-1' } }),
      [API('/submissions/s-1/status')]: () => {
        polls++;
        return jsonResponse(polls === 1
          ? { status: 'PendingCommit' }
          : { status: 'CertificationFailed', statusDetails: { errors: [{ code: 'PackageValidationFailed' }], certificationReports: [{ reportUrl: 'https://x/r.pdf' }] } });
      },
      [API('/submissions/s-1/commit')]: jsonResponse({ status: 'CommitStarted' }),
    });
    await assert.rejects(() => runCommand('submit', ['s-1'], { env: okEnv, fetchImpl: fetchMock, log, sleep: async () => {} }), (e) => {
      assert.equal(e.code, 'submission_failed');
      assert.deepEqual(e.extra.errors, ['PackageValidationFailed']);
      assert.deepEqual(e.extra.certificationReportUrls, ['https://x/r.pdf']);
      return true;
    });
  });
});

describe('sync-draft (Gate C: draft completo, SEM commit)', () => {
  const TMP = mkdtempSync(join(tmpdir(), 'sync-'));
  const APPX_NAME = 'LouvorJA-PIANO-2.0.0-x64.appx';
  const APPX_BYTES = Buffer.from('conteudo-do-appx-para-teste');
  const APPX_SHA = createHash('sha256').update(APPX_BYTES).digest('hex');

  test('fluxo completo: asset → delete pending → POST → download → PUT → upload; SEM commit', { timeout: 30_000 }, async () => {
    const appxPath = join(TMP, APPX_NAME);
    writeFileSync(appxPath, APPX_BYTES);
    // package.json fake com versão 2.0.0
    const pkgPath = join(TMP, 'package.json');
    writeFileSync(pkgPath, JSON.stringify({ version: '2.0.0' }));

    let putBody = null;
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      'https://api.github.com/repos/Piano-Louvor-JA/app/releases/tags/v2.0.0': jsonResponse({
        assets: [
          { name: APPX_NAME, browser_download_url: `https://github.com/Piano-Louvor-JA/app/releases/download/v2.0.0/${APPX_NAME}`, digest: `sha256:${APPX_SHA}`, size: APPX_BYTES.length },
          { name: 'LouvorJA-PIANO-2.0.0-x64.exe', browser_download_url: 'https://github.com/x.exe' },
        ],
      }),
      [`https://github.com/Piano-Louvor-JA/app/releases/download/v2.0.0/${APPX_NAME}`]: {
        ok: true, status: 200, body: null,
        text: async () => APPX_BYTES.toString(),
        json: async () => { throw new Error('não é json'); },
      },
      [API('')]: jsonResponse({ ...APP_RESOURCE, pendingApplicationSubmission: { id: 's-old' } }),
      [API('/submissions/s-old')]: jsonResponse({}, 204),
      [API('/submissions')]: jsonResponse(SUBMISSION_RESOURCE),
      [API(`/submissions/${SUBMISSION_RESOURCE.id}`)]: (req) => { putBody = JSON.parse(req.opts.body); return jsonResponse({ ...SUBMISSION_RESOURCE, applicationPackages: putBody.applicationPackages }); },
      [/^https:\/\/[a-z0-9-]*\.blob\.core\.windows\.net\/ingestion\//]: jsonResponse({}, 201),
    });
    // fetch de download precisa devolver stream: usa Response real para o body
    const realDownload = `https://github.com/Piano-Louvor-JA/app/releases/download/v2.0.0/${APPX_NAME}`;
    const baseImpl = fetchMock;
    const fetchWithStream = async (url, opts) => {
      if (String(url) === realDownload) return new Response(APPX_BYTES, { status: 200 });
      return baseImpl(url, opts);
    };

    const out = await runCommand('sync-draft', ['v2.0.0', '-x64.appx'], { env: ENV, fetchImpl: fetchWithStream, log, packageJsonPath: pkgPath });

    assert.equal(out.submissionId, SUBMISSION_RESOURCE.id);
    assert.equal(out.packageFileName, APPX_NAME);
    assert.equal(out.packageSha256, APPX_SHA);
    assert.equal(out.status, 'PendingCommit');
    assert.equal(out.deletedPendingSubmissionId, 's-old');
    assert.equal(out.version, '2.0.0');

    // NEGATIVO DE COMMIT (SPEC §10): nenhuma chamada de commit.
    assert.ok(!fetchMock.calls.some((c) => c.url.includes('/commit')), 'sync-draft NUNCA chama commit');

    // DEEP-EQUAL (SPEC §10): body do PUT == resource do POST, exceto applicationPackages.
    assert.ok(putBody, 'PUT feito');
    const expected = JSON.parse(JSON.stringify(SUBMISSION_RESOURCE));
    delete expected.applicationPackages;
    const actual = JSON.parse(JSON.stringify(putBody));
    delete actual.applicationPackages;
    assert.deepEqual(actual, expected);
    assert.deepEqual(putBody.applicationPackages, [{ fileName: APPX_NAME, fileStatus: 'PendingUpload', minimumDirectXVersion: 'None', minimumSystemRam: 'None' }]);

    // Upload com BlockBlob e Content-Length > 0
    const put = fetchMock.calls.find((c) => c.method === 'PUT' && c.url.includes('blob.core'));
    assert.ok(put);
    assert.equal(put.headers['x-ms-blob-type'], 'BlockBlob');
    assert.ok(Number(put.headers['Content-Length']) > APPX_BYTES.length, 'ZIP maior que o .appx (headers do zip)');

    // Segredo/token nunca em stdout (logs):
    for (const l of logs) { assert.ok(!l.includes('segredo-super-secreto')); assert.ok(!l.includes('sv=SECRET')); }
  });

  test('digest divergente → asset_digest_mismatch, sem mutação de Store', async () => {
    const pkgPath = join(TMP, 'package.json');
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      'https://api.github.com/repos/Piano-Louvor-JA/app/releases/tags/v2.0.0': jsonResponse({
        assets: [{ name: APPX_NAME, browser_download_url: `https://github.com/Piano-Louvor-JA/app/releases/download/v2.0.0/${APPX_NAME}`, digest: `sha256:${'0'.repeat(64)}` }],
      }),
      [`https://github.com/Piano-Louvor-JA/app/releases/download/v2.0.0/${APPX_NAME}`]: { ok: true, status: 200, text: async () => APPX_BYTES.toString() },
      [API('')]: jsonResponse(APP_RESOURCE),
      [API('/submissions')]: jsonResponse(SUBMISSION_RESOURCE),
    });
    const fetchWithStream = async (url, opts) => {
      if (String(url).endsWith(APPX_NAME)) return new Response(APPX_BYTES, { status: 200 });
      return fetchMock(url, opts);
    };
    await assert.rejects(
      () => runCommand('sync-draft', ['v2.0.0', '-x64.appx'], { env: ENV, fetchImpl: fetchWithStream, log, packageJsonPath: pkgPath }),
      (e) => e.code === 'asset_digest_mismatch',
    );
    assert.ok(!fetchMock.calls.some((c) => c.url.includes('blob.core')), 'upload não pode ocorrer com digest errado');
  });

  test('asset .exe → invalid_package_input com mensagem instrutiva', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      'https://api.github.com/repos/Piano-Louvor-JA/app/releases/tags/v2.0.0': jsonResponse({
        assets: [{ name: 'LouvorJA-PIANO-2.0.0-x64.exe', browser_download_url: 'https://github.com/x.exe' }],
      }),
    });
    await assert.rejects(
      () => runCommand('sync-draft', ['v2.0.0', '-x64.exe'], { env: ENV, fetchImpl: fetchMock, log }),
      (e) => { assert.equal(e.code, 'invalid_package_input'); assert.ok(e.message.includes('download alternativo')); return true; },
    );
  });
});

describe('helpers puros', () => {
  test('guardCommitReady aceita pending+id+PendingCommit', () => {
    const app = { pendingApplicationSubmission: { id: 's-1' } };
    assert.equal(guardCommitReady(app, 's-1', { status: 'PendingCommit' }), true);
  });

  test('guardCommitReady rejeita pending ausente / id divergente / status errado', () => {
    assert.throws(() => guardCommitReady({ pendingApplicationSubmission: null }, 's-1', { status: 'PendingCommit' }), /sem pending/i);
    assert.throws(() => guardCommitReady({ pendingApplicationSubmission: { id: 's-2' } }, 's-1', { status: 'PendingCommit' }), /divergente/i);
    assert.throws(() => guardCommitReady({ pendingApplicationSubmission: { id: 's-1' } }, 's-1', { status: 'CommitStarted' }), /PendingCommit/i);
    assert.throws(() => guardCommitReady({ pendingApplicationSubmission: { id: 's-1' } }, '', { status: 'PendingCommit' }), /esperado informado/i);
  });

  test('pickSingleAssetEntry expõe name, url, digest, size; filtro literal', () => {
    const e = pickSingleAssetEntry('v2.0.0', '-x64.appx', [
      { name: 'LouvorJA-PIANO-2.0.0-x64.appx', browser_download_url: 'https://github.com/d/a.appx', digest: 'sha256:abc', size: 10 },
      { name: 'LouvorJA-PIANO-2.0.0-x64.exe', browser_download_url: 'https://github.com/d/a.exe' },
    ]);
    assert.equal(e.name, 'LouvorJA-PIANO-2.0.0-x64.appx');
    assert.equal(e.digest, 'sha256:abc');
    assert.equal(e.size, 10);
    // literal, nunca regex:
    assert.throws(() => pickSingleAssetEntry('v2.0.0', '.*', [{ name: 'x.appx', browser_download_url: 'https://g/x.appx' }]), /nenhum asset/i);
  });

  test('assertStorePackageExtension aceita appx/msix e recusa exe', () => {
    assert.equal(assertStorePackageExtension('a.appx'), true);
    assert.equal(assertStorePackageExtension('a.msixupload'), true);
    assert.throws(() => assertStorePackageExtension('a.exe'), /invalid_package_input/i);
  });

  test('redactUrl esconde query da SAS', () => {
    const r = redactUrl('https://blob.core.windows.net/ingestion/3f2e1d00-1111-2222-3333-444444444444?sv=SECRET');
    assert.ok(!r.includes('SECRET'));
    assert.ok(r.includes('3f2e1d00-1111-2222-3333-444444444444'));
    assert.ok(r.includes('(redigida)'));
  });

  test('zipStoredSingleFile gera ZIP STORED válido (entry na raiz, bytes intactos, crc correto)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'zip-'));
    try {
      const data = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
      const inPath = join(tmp, 'in.appx');
      writeFileSync(inPath, data);
      const zipPath = join(tmp, 'out.zip');
      const res = await zipStoredSingleFile(inPath, zipPath, 'pacote.appx', { fileSize: data.length });
      assert.equal(res.bytes, data.length);
      assert.equal(res.sha256, createHash('sha256').update(data).digest('hex'));

      const zip = readFileSync(zipPath);
      // assinatura local file header
      assert.equal(zip.readUInt32LE(0), 0x04034b50);
      // método stored
      assert.equal(zip.readUInt16LE(8), 0);
      // nome da entry
      const nameLen = zip.readUInt16LE(26);
      assert.equal(zip.slice(30, 30 + nameLen).toString(), 'pacote.appx');
      // conteúdo cru (stored = bytes originais) e crc do data descriptor
      const raw = zip.slice(30 + nameLen, 30 + nameLen + data.length);
      assert.ok(raw.equals(data));
      const crc = zip.readUInt32LE(30 + nameLen + data.length);
      assert.equal(crc, res.crc);
      // EOCD presente
      assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
      // tamanho do arquivo no disco
      assert.equal(statSync(zipPath).size, 30 + nameLen + data.length + 16 + 46 + nameLen + 22);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });
});

describe('apps (GET /applications — coleção, read-only)', () => {
  const COLLECTION = 'https://manage.devcenter.microsoft.com/v1.0/my/applications';

  test('retorna array mapeado por app (id, nome, published/pending)', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [COLLECTION]: jsonResponse({
        value: [
          { ...APP_RESOURCE },
          { id: '9NZZZZZZZZZ', primaryName: 'Outro App', lastPublishedApplicationSubmission: { id: 'p-2' }, pendingApplicationSubmission: { id: 'pd-2' } },
        ],
      }),
    });
    const out = await runCommand('apps', [], { env: ENV, fetchImpl: fetchMock, log });
    assert.deepEqual(out, [
      {
        applicationId: '9N1WPDQKFLR9',
        primaryName: 'LouvorJA - PIANO',
        lastPublishedSubmissionId: '1152921504621086517',
        pendingSubmissionId: null,
      },
      {
        applicationId: '9NZZZZZZZZZ',
        primaryName: 'Outro App',
        lastPublishedSubmissionId: 'p-2',
        pendingSubmissionId: 'pd-2',
      },
    ]);
    // GET único na coleção; nenhum acesso ao resource individual:
    assert.ok(fetchMock.calls.some((c) => c.url === COLLECTION && c.method === 'GET'));
    assert.ok(!fetchMock.calls.some((c) => c.url === API('')));
  });

  test('resposta como array puro (sem envelope value) também é aceita', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [COLLECTION]: jsonResponse([{ id: '9N1WPDQKFLR9', primaryName: 'LouvorJA - PIANO' }]),
    });
    const out = await runCommand('apps', [], { env: ENV, fetchImpl: fetchMock, log });
    assert.equal(out.length, 1);
    assert.equal(out[0].applicationId, '9N1WPDQKFLR9');
    assert.equal(out[0].lastPublishedSubmissionId, null);
  });

  test('404/500 → store_api_error com http_status (mesmo mapeamento do status)', async () => {
    for (const [status, msg] of [[404, 'not found'], [500, 'InternalServerError']]) {
      const fetchMock = mockFetch({
        [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
        [COLLECTION]: jsonResponse({ message: msg, code: 'InvalidRequest' }, status),
      });
      await assert.rejects(() => runCommand('apps', [], { env: ENV, fetchImpl: fetchMock, log }), (e) => {
        assert.equal(e.code, 'store_api_error');
        assert.equal(e.extra.http_status, status);
        return true;
      });
    }
  });

  test('ZERO mutação: todas as chamadas à API clássica são GET', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [COLLECTION]: jsonResponse({ value: [APP_RESOURCE] }),
    });
    await runCommand('apps', [], { env: ENV, fetchImpl: fetchMock, log });
    const hostname = (u) => { try { return new URL(u).hostname; } catch { return '<inválida>'; } };
    for (const c of fetchMock.calls) {
      if (hostname(c.url) === 'manage.devcenter.microsoft.com') {
        assert.equal(c.method, 'GET', 'apps só faz GET: ' + c.url);
      }
    }
    assert.equal(fetchMock.calls.filter((c) => c.url === COLLECTION).length, 1);
  });

  test('401 em GET re-obtém token UMA vez e repete a leitura (paridade com status)', async () => {
    let counter = 0;
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok2', expires_in: 3600 }),
      [COLLECTION]: () => { counter++; return counter === 1 ? jsonResponse({ message: 'expired' }, 401) : jsonResponse({ value: [APP_RESOURCE] }); },
    });
    const out = await runCommand('apps', [], { env: ENV, fetchImpl: fetchMock, log });
    assert.equal(out[0].applicationId, '9N1WPDQKFLR9');
    assert.equal(fetchMock.calls.filter((c) => c.url === TOKEN_URL).length, 2);
  });
});

describe('regressão de API', () => {
  test('nenhuma rota da API nova (api.store.microsoft.com) é usada', async () => {
    const fetchMock = mockFetch({
      [TOKEN_URL]: jsonResponse({ access_token: 'tok', expires_in: 3600 }),
      [API('')]: jsonResponse(APP_RESOURCE),
    });
    await runCommand('status', [], { env: ENV, fetchImpl: fetchMock, log });
    for (const c of fetchMock.calls) {
      const h = (() => { try { return new URL(c.url).hostname; } catch { return '<inválida>'; } })();
      assert.ok(h !== 'api.store.microsoft.com', 'resquício da API nova: ' + c.url);
    }
  });
});
