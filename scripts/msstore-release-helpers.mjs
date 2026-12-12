// Helpers puros dos workflows Microsoft Store (Gates C/D).
// Sem rede, sem segredos: funções puras testáveis; os workflows as consomem
// via node --input-type=module ou import direto.
//
// Contrato: SPEC frozen 1.0.0 (vault 01-Public/01-Projects/msstore-automation/SPEC.md):
// - asset da release: exatamente um asset cujo nome termina com o filtro
//   informado (texto literal, nunca RegExp — o filtro vem de input do
//   workflow/CLI; RegExp montada a partir dele permitia ReDoS), URL HTTPS;
//   o par (url, digest, name) é exposto para conferência de integridade sha256.
// - commit (Gate D): só quando o app tem pending submission com id igual ao
//   esperado pelo operador E o status da submission é PendingCommit.
// - ZIP STORED: o .appx sobe dentro de um ZIP com a entry na raiz.

import { createReadStream, createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';

export function assertHttpsUrl(url) {
  const value = String(url ?? '');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('URL inválida (redigida)');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`URL do asset deve ser HTTPS pública (recebido: ${parsed.protocol}//…, redigido)`);
  }
  return value;
}

export function pickSingleAsset(tag, assetSuffix, assets) {
  return pickSingleAssetEntry(tag, assetSuffix, assets).url;
}

// Mesma regra de pickSingleAsset, mas expõe name+url+digest+size para a
// conferência de integridade pós-download (sha256 == asset.digest).
export function pickSingleAssetEntry(tag, assetSuffix, assets) {
  const suffix = String(assetSuffix ?? '');
  if (!suffix) {
    throw new Error('github_asset_filter_empty: informe o filtro (final do nome do asset, ex: -x64.appx)');
  }
  const matches = (assets ?? []).filter((a) => String(a.name ?? '').endsWith(suffix));
  if (matches.length === 0) {
    throw new Error(`github_asset_not_found: nenhum asset termina com "${suffix}" na release ${tag}`);
  }
  if (matches.length > 1) {
    const names = matches.map((a) => a.name).join(', ');
    throw new Error(`github_asset_ambiguous: múltiplos assets (${matches.length}) terminam com "${suffix}" na release ${tag}: ${names}. Refine o filtro.`);
  }
  const asset = matches[0];
  return {
    name: String(asset.name ?? ''),
    url: assertHttpsUrl(asset.browser_download_url),
    digest: asset.digest ?? null,
    size: asset.size ?? null,
  };
}

// Guard do Gate D (API clássica): appResource = GET /applications/{id}
// (pendingApplicationSubmission), submissionStatus = GET .../status.
// Aceita commit apenas com pending existente, id igual ao esperado e
// status PendingCommit.
export function guardCommitReady(appResource, expectedSubmissionId, submissionStatus) {
  const pending = appResource?.pendingApplicationSubmission;
  if (!pending?.id) {
    throw new Error('submit recusado: sem pending submission (draft inexistente ou já commitado)');
  }
  if (!String(expectedSubmissionId ?? '').trim()) {
    throw new Error('submit recusado: sem submission id esperado informado');
  }
  if (String(pending.id) !== String(expectedSubmissionId)) {
    throw new Error(`submit recusado: submission id divergente (esperado ${expectedSubmissionId}, atual ${pending.id})`);
  }
  if (String(submissionStatus?.status ?? '') !== 'PendingCommit') {
    throw new Error(`submit recusado: status != PendingCommit (status=${submissionStatus?.status})`);
  }
  return true;
}

// Resolve a versão a partir da tag e valida contra package.json.
export function assertTagMatchesVersion(tag, packageVersion) {
  const version = String(tag ?? '').trim().replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`tag semver inválida: ${tag}`);
  }
  if (version !== String(packageVersion ?? '').trim()) {
    throw new Error(`versão do pacote (${packageVersion}) difere da tag (${version})`);
  }
  return version;
}

// Sufixos aceitos como pacote de Store (SPEC §5.2.4): .exe é download
// alternativo do site, não pacote da API clássica.
export function assertStorePackageExtension(fileName) {
  if (!/\.(appx|msix|msixupload|appxupload)$/i.test(String(fileName ?? ''))) {
    throw new Error(`invalid_package_input: "${fileName}" não é pacote de Store (.appx/.msix/.msixupload/.appxupload). .exe é download alternativo do site, não vai para a submission.`);
  }
  return true;
}

// Redige SAS/URL de upload (nunca a URL completa em logs).
export function redactUrl(url) {
  try {
    const u = new URL(String(url));
    const m = u.pathname.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    const keep = m ? u.pathname.slice(0, u.pathname.indexOf(m[0]) + m[0].length) : u.pathname;
    return `${u.origin}${keep}(redigida)`;
  } catch {
    return '(url inválida, redigida)';
  }
}

// ---- ZIP STORED streaming (entry única na raiz) ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function dosDateTime(date) {
  const d = date ?? new Date();
  const time =
    ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | (Math.floor(d.getSeconds() / 2) & 0x1f);
  const day =
    (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { time, day };
}

// Cria um ZIP STORED (sem compressão) com uma entry na raiz, transmitindo o
// arquivo de entrada para o disco sem carregá-lo inteiro em memória.
// Retorna { bytes, crc, sha256 } do arquivo de entrada.
export async function zipStoredSingleFile(inputPath, zipPath, entryName, { fileSize } = {}) {
  const { time, day } = dosDateTime();
  const hash = createHash('sha256');
  let crc = 0xffffffff;
  let size = 0;

  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4); // version needed
  header.writeUInt16LE(0x0808, 6); // flags: data descriptor + utf-8
  header.writeUInt16LE(0, 8); // method: stored
  header.writeUInt16LE(time, 10);
  header.writeUInt16LE(day, 12);
  header.writeUInt32LE(0, 14); // crc — vem no data descriptor
  header.writeUInt32LE(0, 18); // compressed size — descriptor
  header.writeUInt32LE(0, 22); // uncompressed size — descriptor
  header.writeUInt16LE(Buffer.byteLength(entryName), 26);
  header.writeUInt16LE(0, 28);

  const out = createWriteStream(zipPath);
  out.write(header);
  out.write(Buffer.from(entryName, 'utf8'));

  // Passada única: copia bytes pro ZIP mantendo CRC/sha256/tamanho em memória.
  await pipeline(
    createReadStream(inputPath),
    new Writable({
      write(chunk, _enc, cb) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        for (let i = 0; i < buf.length; i++) {
          crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
        }
        size += buf.length;
        hash.update(buf);
        if (!out.write(buf)) {
          out.once('drain', cb);
          return;
        }
        cb();
      },
    }),
  ).catch((e) => {
    out.destroy();
    throw e;
  });

  const finalCrc = (crc ^ 0xffffffff) >>> 0;
  const digest = hash.digest('hex');
  if (fileSize != null && size !== fileSize) {
    throw new Error(`tamanho do arquivo diverge do esperado (${size} != ${fileSize})`);
  }

  const descriptor = Buffer.alloc(16);
  descriptor.writeUInt32LE(finalCrc, 0);
  descriptor.writeUInt32LE(size, 4);
  descriptor.writeUInt32LE(size, 8);
  out.write(descriptor);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0808, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt16LE(time, 12);
  central.writeUInt16LE(day, 14);
  central.writeUInt32LE(finalCrc, 16);
  central.writeUInt32LE(size, 20);
  central.writeUInt32LE(size, 24);
  central.writeUInt16LE(Buffer.byteLength(entryName), 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(30 + Buffer.byteLength(entryName), 42);
  out.write(central);
  out.write(Buffer.from(entryName, 'utf8'));

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 8);
  end.writeUInt16LE(0, 10);
  end.writeUInt16LE(1, 12);
  end.writeUInt16LE(1, 14);
  end.writeUInt32LE(46 + Buffer.byteLength(entryName), 12); // tamanho do central dir
  end.writeUInt32LE(30 + Buffer.byteLength(entryName) + 16 + size, 16); // offset do central dir
  end.writeUInt16LE(0, 20); // comentário
  out.write(end);

  await new Promise((resolve, reject) => {
    out.on('error', reject);
    out.end(resolve);
  });

  return { bytes: size, crc: finalCrc, sha256: digest, zipPath };
}

export async function sha256File(path) {
  const hash = createHash('sha256');
  await pipeline(
    createReadStream(path),
    new Writable({
      write(chunk, _enc, cb) {
        hash.update(chunk);
        cb();
      },
    }),
  );
  return hash.digest('hex');
}
