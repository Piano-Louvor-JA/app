// Testes do script msstore-release-helpers.mjs — resolução de asset, guards,
// extensão de pacote e ZIP STORED. SPEC frozen 1.0.0 (msstore-automation).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

const script = join(process.cwd(), 'scripts', 'msstore-release-helpers.mjs');

const {
  pickSingleAsset,
  pickSingleAssetEntry,
  assertHttpsUrl,
  guardCommitReady,
  assertStorePackageExtension,
  redactUrl,
  zipStoredSingleFile,
} = await import(`file://${script}`);

const asset = (name, extra = {}) => ({
  name,
  browser_download_url: `https://github.com/Piano-Louvor-JA/app/releases/download/v1.31.0/${encodeURIComponent(name)}`,
  ...extra,
});

test('pickSingleAsset resolve exatamente um asset pelo final do nome', () => {
  const url = pickSingleAsset('v1.31.0', '-x64.appx', [asset('LouvorJA-PIANO-1.31.0-x64.appx'), asset('SHA256SUMS-win-x64')]);
  assert.ok(url.startsWith('https://'));
  assert.ok(url.endsWith('LouvorJA-PIANO-1.31.0-x64.appx'));
});

test('pickSingleAsset falha com zero matches', () => {
  assert.throws(() => pickSingleAsset('v1.31.0', 'naoexiste.appx', [asset('x.exe')]), /nenhum asset/i);
});

test('pickSingleAsset falha com múltiplos matches', () => {
  assert.throws(() => pickSingleAsset('v1.31.0', '-x64.appx', [asset('a-x64.appx'), asset('b-x64.appx')]), /m[úu]ltiplos assets/i);
});

// CodeQL js/regex-injection: o filtro vem de input do workflow/CLI e nunca
// vira RegExp — metacaracteres são texto literal (sem ReDoS).
test('pickSingleAsset trata o filtro como texto literal, nunca como regex', () => {
  assert.throws(() => pickSingleAsset('v1.31.0', '.*', [asset('x.appx')]), /nenhum asset/i);
  assert.throws(() => pickSingleAsset('v1.31.0', '(a+)+$', [asset('aaaaaaaaaaaaaaaaaaaaaaaaaaaa!')]), /nenhum asset/i);
  const url = pickSingleAsset('v1.31.0', '[1].appx', [asset('LouvorJA-[1].appx'), asset('LouvorJA-1.appx')]);
  assert.ok(url.endsWith(encodeURIComponent('LouvorJA-[1].appx')));
});

test('pickSingleAsset exige filtro não vazio', () => {
  assert.throws(() => pickSingleAsset('v1.31.0', '', [asset('x.appx')]), /filtro/i);
});

test('pickSingleAssetEntry expõe digest e size para conferência de integridade', () => {
  const e = pickSingleAssetEntry('v2.0.0', '-x64.appx', [asset('LouvorJA-PIANO-2.0.0-x64.appx', { digest: 'sha256:abc', size: 123 })]);
  assert.equal(e.name, 'LouvorJA-PIANO-2.0.0-x64.appx');
  assert.equal(e.digest, 'sha256:abc');
  assert.equal(e.size, 123);
  assert.ok(e.url.startsWith('https://'));
});

test('assertHttpsUrl recusa http e protocolos estranhos', () => {
  assert.throws(() => assertHttpsUrl('http://x/y.appx'), /https/i);
  assert.throws(() => assertHttpsUrl('file:///etc/passwd'), /https/i);
  assert.equal(assertHttpsUrl('https://ok/x.appx'), 'https://ok/x.appx');
});

// Guard do Gate D (API clássica): pending + id esperado + status PendingCommit.
test('guardCommitReady exige pending, id igual ao esperado e status PendingCommit', () => {
  const app = { pendingApplicationSubmission: { id: 's-1' } };
  assert.throws(() => guardCommitReady({ pendingApplicationSubmission: null }, 's-1', { status: 'PendingCommit' }), /sem pending/i);
  assert.throws(() => guardCommitReady({ pendingApplicationSubmission: { id: 's-2' } }, 's-1', { status: 'PendingCommit' }), /divergente/i);
  assert.throws(() => guardCommitReady(app, 's-1', { status: 'CommitStarted' }), /PendingCommit/i);
  assert.throws(() => guardCommitReady(app, '', { status: 'PendingCommit' }), /esperado informado/i);
  assert.equal(guardCommitReady(app, 's-1', { status: 'PendingCommit' }), true);
});

test('assertStorePackageExtension aceita .appx/.msix/.msixupload/.appxupload e recusa .exe', () => {
  for (const ok of ['a.appx', 'a.msix', 'a.msixupload', 'a.appxupload', 'A.APPX']) assert.equal(assertStorePackageExtension(ok), true);
  assert.throws(() => assertStorePackageExtension('a.exe'), /invalid_package_input/i);
  assert.throws(() => assertStorePackageExtension('a.msi'), /invalid_package_input/i);
});

test('redactUrl nunca expõe a query da SAS', () => {
  const r = redactUrl('https://productingestionbin1.blob.core.windows.net/ingestion/3f2e1d00-1111-2222-3333-444444444444?sv=SEGREDO&sig=ASSINATURA');
  assert.ok(!r.includes('SEGREDO'));
  assert.ok(!r.includes('ASSINATURA'));
  assert.ok(r.includes('3f2e1d00-1111-2222-3333-444444444444'));
});

test('assertTagMatchesVersion valida tag contra package.json', async () => {
  const { assertTagMatchesVersion } = await import(`file://${script}`);
  assert.equal(assertTagMatchesVersion('v1.31.0', '1.31.0'), '1.31.0');
  assert.throws(() => assertTagMatchesVersion('v1.31.0', '1.30.0'), /difere/i);
  assert.throws(() => assertTagMatchesVersion('banana', '1.31.0'), /semver/i);
});

test('zipStoredSingleFile: ZIP STORED com entry na raiz, bytes intactos e crc correto', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'zzip-'));
  try {
    const data = Buffer.from(Array.from({ length: 8192 }, (_, i) => (i * 7) % 256));
    const inPath = join(tmp, 'in.appx');
    writeFileSync(inPath, data);
    const zipPath = join(tmp, 'out.zip');
    const res = await zipStoredSingleFile(inPath, zipPath, 'LouvorJA-PIANO-2.0.0-x64.appx', { fileSize: data.length });
    assert.equal(res.bytes, data.length);
    assert.equal(res.sha256, createHash('sha256').update(data).digest('hex'));

    const zip = readFileSync(zipPath);
    assert.equal(zip.readUInt32LE(0), 0x04034b50); // local file header
    assert.equal(zip.readUInt16LE(8), 0); // método stored
    const nameLen = zip.readUInt16LE(26);
    assert.equal(zip.slice(30, 30 + nameLen).toString(), 'LouvorJA-PIANO-2.0.0-x64.appx');
    const raw = zip.slice(30 + nameLen, 30 + nameLen + data.length);
    assert.ok(raw.equals(data), 'bytes do .appx intactos dentro do ZIP');
    assert.equal(zip.readUInt32LE(30 + nameLen + data.length), res.crc); // data descriptor crc
    assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50); // EOCD
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('zipStoredSingleFile detecta tamanho divergente do esperado', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'zzip2-'));
  try {
    writeFileSync(join(tmp, 'in.appx'), Buffer.from('abc'));
    await assert.rejects(
      () => zipStoredSingleFile(join(tmp, 'in.appx'), join(tmp, 'out.zip'), 'x.appx', { fileSize: 99 }),
      /tamanho do arquivo diverge/i,
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
