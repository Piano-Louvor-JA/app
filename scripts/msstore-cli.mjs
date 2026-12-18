#!/usr/bin/env node
// CLI dos workflows Microsoft Store (Gates C/D) — Microsoft Store submission
// API CLÁSSICA (manage.devcenter.microsoft.com), para apps MSIX.
//
// Contrato: SPEC frozen 1.0.0 (vault 01-Public/01-Projects/msstore-automation/SPEC.md).
//
// Comandos:
//   status                                 → GET /applications/{id}
//   create-submission [--delete-pending]   → DELETE pending (opc.) + POST /submissions
//   upload-package <submissionId> <zip>    → GET submission (SAS) + PUT ao blob
//   commit <submissionId>                  → POST .../commit (diagnóstico)
//   submission-status <submissionId>       → GET .../status
//   submit <expectedSubmissionId>          → guard + commit + poll (Gate D)
//   sync-draft <tag> [assetSuffix]         → draft completo, PARA antes do commit (Gate C)
//
// Env obrigatório: MSSTORE_TENANT_ID, MSSTORE_CLIENT_ID, MSSTORE_CLIENT_SECRET,
// MSSTORE_PRODUCT_ID (Store ID, ex 9N1WPDQKFLR9). MSSTORE_SELLER_ID é aceito
// e ignorado (não existe na API clássica). Opcional: MSSTORE_GITHUB_REPO
// (default Piano-Louvor-JA/app), GITHUB_TOKEN.
//
// Mutações (POST/PUT/DELETE) nunca são repetidas automaticamente. Segredos,
// tokens e SAS nunca são impressos (SAS redigida ao host+guid).

import { createReadStream, createWriteStream, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import {
  pickSingleAssetEntry,
  assertTagMatchesVersion,
  guardCommitReady,
  assertStorePackageExtension,
  redactUrl,
  zipStoredSingleFile,
  sha256File,
} from './msstore-release-helpers.mjs';

const API_BASE = 'https://manage.devcenter.microsoft.com/v1.0/my';
const TOKEN_URL = (tenant) => `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`;
const SCOPE = 'https://manage.devcenter.microsoft.com/.default';

const REQUIRED = ['MSSTORE_TENANT_ID', 'MSSTORE_CLIENT_ID', 'MSSTORE_CLIENT_SECRET', 'MSSTORE_PRODUCT_ID'];

const POLL_INTERVAL_MS = 15_000;
const POLL_TIMEOUT_MS = 10 * 60_000;
const TERMINAL_OK = new Set(['Published', 'PendingPublication']);
const TERMINAL_FAIL = new Set(['CommitFailed', 'PreProcessingFailed', 'CertificationFailed', 'PublishFailed', 'Canceled']);

export class CliError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

function fail(code, message, extra = {}) {
  throw new CliError(code, message, extra);
}

function creds(env) {
  const missing = REQUIRED.filter((k) => !(env[k] ?? '').trim());
  if (missing.length) fail('missing_credentials', `Variáveis ausentes: ${missing.join(', ')}`);
  return Object.fromEntries(REQUIRED.map((k) => [k, env[k]]));
}

// ---- camada de API (fetch injetável p/ testes) ----

function makeApi(c, { fetchImpl, log }) {
  let tokenCache = { token: null, exp: 0 };

  async function getToken() {
    if (tokenCache.token && Date.now() < tokenCache.exp - 5 * 60_000) return tokenCache.token;
    const resp = await fetchImpl(TOKEN_URL(c.MSSTORE_TENANT_ID), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: c.MSSTORE_CLIENT_ID,
        client_secret: c.MSSTORE_CLIENT_SECRET,
        scope: SCOPE,
      }),
    });
    if (!resp.ok) fail('store_api_error', `Token recusado (HTTP ${resp.status})`, { http_status: resp.status });
    const data = await resp.json();
    tokenCache = { token: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return tokenCache.token;
  }

  async function rawApi(method, path, body) {
    const token = await getToken();
    return fetchImpl(`${API_BASE}/applications/${c.MSSTORE_PRODUCT_ID}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function api(method, path, body) {
    let resp = await rawApi(method, path, body);
    // 401 em GET: re-obtém o token UMA vez e repete apenas leitura.
    if (resp.status === 401 && method === 'GET') {
      tokenCache = { token: null, exp: 0 };
      resp = await rawApi(method, path, body);
    }
    const text = await resp.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!resp.ok) {
      const code = data.code ?? data.errorCode;
      fail('store_api_error', String(data.message ?? data.errorMessage ?? `HTTP ${resp.status}`), {
        http_status: resp.status,
        ...(code ? { error_code: code } : {}),
      });
    }
    log(`INFO: ${method} /applications/{id}${path} ok (HTTP ${resp.status})`);
    return data;
  }

  return { api, token: getToken };
}

async function releaseAssets(repo, tag, { fetchImpl }) {
  const headers = { Accept: 'application/vnd.github+json' };
  if ((process.env.GITHUB_TOKEN ?? '').trim()) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const resp = await fetchImpl(`https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`, { headers });
  if (resp.status === 404) fail('github_asset_not_found', `Release ${tag} não encontrada em ${repo}`);
  if (!resp.ok) fail('github_asset_not_found', `GitHub API HTTP ${resp.status}`);
  return (await resp.json()).assets ?? [];
}

async function downloadTo(url, destPath, { fetchImpl, log, timeoutMs = 15 * 60_000 }) {
  const resp = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!resp.ok || !resp.body) fail('asset_download_failed', `Download do asset falhou (HTTP ${resp.status})`);
  const hash = createHash('sha256');
  const started = Date.now();
  await pipeline(
    resp.body,
    async function* (source) {
      for await (const chunk of source) {
        hash.update(chunk);
        yield chunk;
      }
    },
    createWriteStream(destPath),
  );
  const sha = hash.digest('hex');
  log(`INFO: download ${url.split('/').pop()} ok em ${((Date.now() - started) / 1000).toFixed(1)}s (sha256 ${sha.slice(0, 12)}…)`);
  return sha;
}

async function uploadZip(sasUrl, zipPath, { fetchImpl, log, timeoutMs = 15 * 60_000 }) {
  const size = statSync(zipPath).size;
  const stream = createReadStream(zipPath);
  const resp = await fetchImpl(sasUrl, {
    method: 'PUT',
    headers: { 'x-ms-blob-type': 'BlockBlob', 'Content-Length': String(size) },
    body: Readable.toWeb(stream),
    duplex: 'half',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) fail('zip_upload_failed', `Upload do ZIP falhou (HTTP ${resp.status}) para ${redactUrl(sasUrl)}`, { http_status: resp.status });
  log(`INFO: upload ZIP ok (${size} bytes → ${redactUrl(sasUrl)})`);
  return size;
}

// ---- comandos ----

// Coleção GET /applications (sem id). Retorna o array cru de Application.
async function collectionEntries(c, ctx) {
  const { fetchImpl, log } = ctx;
  const token = await makeApi(c, ctx).token();
  const resp = await fetchImpl(`${API_BASE}/applications`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await resp.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!resp.ok) {
    fail('store_api_error', String(data.message ?? data.errorMessage ?? `HTTP ${resp.status}`), {
      http_status: resp.status,
      ...(data.code ? { error_code: data.code } : {}),
    });
  }
  const value = Array.isArray(data.value) ? data.value : (Array.isArray(data) ? data : []);
  log(`INFO: ${value.length} app(s) listados pela API clássica`);
  return value;
}

// App resource com fallback: o GET individual (/applications/{id}) devolve
// 500 determinístico quando a última submission publicada contém campos que
// a API não serializa (padrão StoreBroker #153). A coleção devolve o MESMO
// resource Application sem estourar — usamos ela quando o individual falha
// com 5xx.
async function fetchAppResource(c, ctx) {
  const { api } = makeApi(c, ctx);
  const { log } = ctx;
  try {
    return await api('GET', '');
  } catch (e) {
    if (!(e instanceof CliError) || e.code !== 'store_api_error' || (e.extra?.http_status ?? 0) < 500) throw e;
    log('WARN: GET individual 5xx — fallback para a coleção /applications');
    const entries = await collectionEntries(c, ctx);
    const found = entries.find((a) => String(a.id) === String(c.MSSTORE_PRODUCT_ID));
    if (!found) {
      fail('app_not_in_collection', 'app não aparece na coleção da API clássica', {
        applicationId: c.MSSTORE_PRODUCT_ID,
        collectionSize: entries.length,
      });
    }
    return found;
  }
}

async function cmdStatus(c, ctx) {
  const data = await fetchAppResource(c, ctx);
  return {
    applicationId: data.id ?? null,
    primaryName: data.primaryName ?? null,
    lastPublishedSubmissionId: data.lastPublishedApplicationSubmission?.id ?? null,
    pendingSubmissionId: data.pendingApplicationSubmission?.id ?? null,
  };
}

// Probe diagnóstico read-only: lista TODOS os apps da conta na API clássica
// (GET /v1.0/my/applications — coleção). Se a coleção também falhar, a API
// clássica não está provisionada para a conta (onboarding novo).
async function cmdApps(c, ctx) {
  const { fetchImpl, log } = ctx;
  // makeApi montaria o path /applications/{productId}; a coleção não leva id.
  const token = await makeApi(c, ctx).token();
  const resp = await fetchImpl(`${API_BASE}/applications`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await resp.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!resp.ok) {
    fail('store_api_error', String(data.message ?? data.errorMessage ?? `HTTP ${resp.status}`), {
      http_status: resp.status,
      ...(data.code ? { error_code: data.code } : {}),
    });
  }
  const value = Array.isArray(data.value) ? data.value : (Array.isArray(data) ? data : []);
  log(`INFO: ${value.length} app(s) listados pela API clássica`);
  return {
    count: value.length,
    apps: value.map((a) => ({
      applicationId: a.id ?? null,
      primaryName: a.primaryName ?? null,
      pendingSubmissionId: a.pendingApplicationSubmission?.id ?? null,
      lastPublishedSubmissionId: a.lastPublishedApplicationSubmission?.id ?? null,
    })),
  };
}

async function cmdCreateSubmission(c, ctx, args) {
  const { api } = makeApi(c, ctx);
  const deletePending = args.includes('--delete-pending');
  const app = await fetchAppResource(c, ctx);
  const pendingId = app.pendingApplicationSubmission?.id;
  let deleted = null;
  if (pendingId) {
    if (!deletePending) {
      fail('pending_submission_exists', 'Já existe submission em progress; use --delete-pending para substituí-la', { pendingSubmissionId: pendingId });
    }
    if (String(pendingId) === String(app.lastPublishedApplicationSubmission?.id)) {
      fail('delete_refused', 'recusa deletar o id da última submission PUBLICADA', { submissionId: pendingId });
    }
    await api('DELETE', `/submissions/${pendingId}`);
    deleted = pendingId;
    ctx.log(`INFO: pending submission ${pendingId} deletada`);
  }
  const submission = await api('POST', '/submissions');
  return {
    submissionId: submission.id ?? null,
    status: submission.status ?? 'PendingCommit',
    ...(deleted ? { deletedPendingSubmissionId: deleted } : {}),
  };
}

async function cmdUploadPackage(c, ctx, [submissionId, zipPath]) {
  if (!submissionId || !zipPath) fail('invalid_input', 'Uso: upload-package <submission_id> <zip_path>');
  const { api } = makeApi(c, ctx);
  const submission = await api('GET', `/submissions/${submissionId}`);
  if (!submission.fileUploadUrl) fail('missing_upload_url', 'submission sem fileUploadUrl (SAS)');
  const uploadedBytes = await uploadZip(submission.fileUploadUrl, zipPath, ctx);
  const packageSha256 = await sha256File(zipPath);
  return { submissionId, uploadedBytes, packageSha256 };
}

async function cmdCommit(c, ctx, [submissionId]) {
  if (!submissionId) fail('invalid_input', 'Uso: commit <submission_id>');
  const { api } = makeApi(c, ctx);
  const data = await api('POST', `/submissions/${submissionId}/commit`);
  return { submissionId, status: data.status ?? null };
}

async function cmdSubmissionStatus(c, ctx, [submissionId]) {
  if (!submissionId) fail('invalid_input', 'Uso: submission-status <submission_id>');
  const { api } = makeApi(c, ctx);
  const data = await api('GET', `/submissions/${submissionId}/status`);
  const d = data.statusDetails ?? {};
  return {
    status: data.status ?? null,
    errors: (d.errors ?? []).map((e) => e.code ?? e),
    warnings: (d.warnings ?? []).map((w) => w.code ?? w),
    certificationReportUrls: (d.certificationReports ?? []).map((r) => r.reportUrl),
  };
}

async function cmdSubmit(c, ctx, [expectedSubmissionId]) {
  const { sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = ctx;
  if (!expectedSubmissionId) fail('invalid_input', 'Uso: submit <expected_submission_id>');
  const { api } = makeApi(c, ctx);
  // 1-2. Guard: pending existe, id igual, status PendingCommit.
  const app = await fetchAppResource(c, ctx);
  const guardStatus = await api('GET', `/submissions/${expectedSubmissionId}/status`);
  // SPEC §5.3: aborta com code submit_refused + esperado/atual no extra.
  try {
    guardCommitReady(app, expectedSubmissionId, guardStatus);
  } catch (e) {
    if (e instanceof CliError) throw e;
    const pending = app?.pendingApplicationSubmission;
    fail('submit_refused', String(e?.message ?? e), {
      expectedSubmissionId,
      pendingSubmissionId: pending?.id ?? null,
      submissionStatus: guardStatus?.status ?? null,
    });
  }
  // 3. Commit único, sem retry.
  const commit = await api('POST', `/submissions/${expectedSubmissionId}/commit`);
  ctx.log(`INFO: commit aceito (${commit.status ?? 'CommitStarted'}); iniciando poll`);
  // 4. Poll 15s, teto 10 min. Terminais: ok/falha; timeout não é falha do job.
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let current = null;
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    current = await api('GET', `/submissions/${expectedSubmissionId}/status`);
    ctx.log(`INFO: poll status=${current.status ?? 'n/d'}`);
    if (TERMINAL_OK.has(current.status)) {
      return { submissionId: expectedSubmissionId, status: commit.status ?? 'CommitStarted', finalPollStatus: current.status };
    }
    if (TERMINAL_FAIL.has(current.status)) {
      const d = current.statusDetails ?? {};
      fail('submission_failed', `submission terminou em ${current.status}`, {
        submissionId: expectedSubmissionId,
        status: current.status,
        errors: (d.errors ?? []).map((e) => e.code ?? e),
        certificationReportUrls: (d.certificationReports ?? []).map((r) => r.reportUrl),
      });
    }
  }
  return { submissionId: expectedSubmissionId, status: commit.status ?? 'CommitStarted', finalPollStatus: current?.status ?? 'CommitStarted', pollTimedOut: true };
}

async function cmdSyncDraft(c, ctx, [tag, assetSuffix = '-x64.appx']) {
  const { packageJsonPath = 'package.json' } = ctx;
  if (!tag) fail('invalid_input', 'Uso: sync-draft <tag> [asset_suffix]');
  const repo = process.env.MSSTORE_GITHUB_REPO || 'Piano-Louvor-JA/app';
  const { api } = makeApi(c, ctx);

  // Resolução do asset ANTES de qualquer mutação (sufixo, extensão, versão).
  // Helpers puros lançam Error "code: message" — converte para CliError.
  const mapErr = (fn) => Promise.resolve()
    .then(fn)
    .catch((e) => {
      if (e instanceof CliError) throw e;
      const m = /^([a-z_]+): (.*)$/s.exec(String(e?.message ?? ''));
      if (m) fail(m[1], m[2]);
      throw e;
    });
  const assets = await mapErr(() => releaseAssets(repo, tag, ctx));
  const entry = await mapErr(() => Promise.resolve(pickSingleAssetEntry(tag, assetSuffix, assets)));
  await mapErr(() => Promise.resolve(assertStorePackageExtension(entry.name)));
  const version = await mapErr(() => Promise.resolve(assertTagMatchesVersion(tag, JSON.parse(readFileSync(packageJsonPath, 'utf8')).version)));

  // 0. status read-only; 1. deleta pending; 2. cria draft (cópia da publicada).
  const app = await fetchAppResource(c, ctx);
  const pendingId = app.pendingApplicationSubmission?.id;
  let deleted = null;
  if (pendingId) {
    if (String(pendingId) === String(app.lastPublishedApplicationSubmission?.id)) {
      fail('delete_refused', 'recusa deletar o id da última submission PUBLICADA', { submissionId: pendingId });
    }
    await api('DELETE', `/submissions/${pendingId}`);
    deleted = pendingId;
    ctx.log(`INFO: pending submission ${pendingId} deletada`);
  }
  const submission = await api('POST', '/submissions');
  const submissionId = submission.id;
  if (!submissionId || !submission.fileUploadUrl) fail('draft_create_failed', 'POST /submissions sem id/fileUploadUrl');

  // 3. download + integridade + ZIP STORED; 4. PUT; 5. upload SAS.
  // Para ANTES do commit (D3 — certificação é o Gate D).
  const tmp = mkdtempSync(join(tmpdir(), 'msstore-'));
  try {
    const appxPath = join(tmp, entry.name);
    const sha = await downloadTo(entry.url, appxPath, ctx);
    if (entry.digest) {
      const expected = String(entry.digest).replace(/^sha256:/, '');
      if (sha !== expected) fail('asset_digest_mismatch', 'sha256 do asset difere do digest da release', { expected: expected.slice(0, 12), actual: sha.slice(0, 12) });
    }
    const zipPath = join(tmp, 'package.zip');
    await zipStoredSingleFile(appxPath, zipPath, entry.name, { fileSize: entry.size ?? null });

    // Body do PUT = resource do POST, ecoado, com UMA mutação: applicationPackages.
    const body = JSON.parse(JSON.stringify(submission));
    body.applicationPackages = [
      {
        fileName: entry.name,
        fileStatus: 'PendingUpload',
        minimumDirectXVersion: 'None',
        minimumSystemRam: 'None',
      },
    ];
    await api('PUT', `/submissions/${submissionId}`, body);

    const uploadedBytes = await uploadZip(submission.fileUploadUrl, zipPath, ctx);
    return {
      submissionId,
      packageFileName: entry.name,
      packageSha256: sha,
      uploadedBytes,
      version,
      status: 'PendingCommit',
      ...(deleted ? { deletedPendingSubmissionId: deleted } : {}),
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export async function runCommand(command, args = [], { env = process.env, fetchImpl = globalThis.fetch, log = (m) => console.error(m), ...options } = {}) {
  const c = creds(env);
  const ctx = { fetchImpl, log, ...options };
  switch (command) {
    case 'status': return cmdStatus(c, ctx);
    case 'apps': return cmdApps(c, ctx);
    case 'create-submission': return cmdCreateSubmission(c, ctx, args);
    case 'upload-package': return cmdUploadPackage(c, ctx, args);
    case 'commit': return cmdCommit(c, ctx, args);
    case 'submission-status': return cmdSubmissionStatus(c, ctx, args);
    case 'submit': return cmdSubmit(c, ctx, args);
    case 'sync-draft': return cmdSyncDraft(c, ctx, args);
    default: fail('invalid_input', `Comando desconhecido: ${command}`);
  }
}

// main: só roda quando executado como script (testes importam sem disparar).
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const [command, ...args] = process.argv.slice(2);
  try {
    const result = await runCommand(command, args);
    console.log(JSON.stringify(result));
  } catch (e) {
    if (e instanceof CliError) {
      console.error(JSON.stringify({ error: e.code, message: e.message, ...e.extra }));
      process.exit(1);
    }
    console.error(JSON.stringify({ error: 'unexpected', message: String(e?.message ?? e) }));
    process.exit(1);
  }
}
