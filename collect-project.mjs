#!/usr/bin/env node
/**
 * collect-project.mjs — Nexora code collector + first-pass problem scanner
 * ---------------------------------------------------------------------------
 * WHAT IT DOES
 *   1. Walks your project (Next.js / TypeScript) from the root folder.
 *   2. Collects every relevant source file (ts/tsx/js/json/prisma/css/md ...)
 *      while SKIPPING node_modules, .next, .git, lock files and ALL secret
 *      files (.env*, *.pem, *.key ...). Secrets are never read.
 *   3. Writes to an output folder:
 *        - bundle-XX.txt        the full source code, split into chunks you
 *                               can upload / paste to the AI assistant
 *        - _TREE.txt            clean sorted list of all files
 *        - _STATS.txt           largest files, folder sizes, client/server mix
 *        - _PROBLEMS_SCAN.txt   automatic first-pass problem scan
 *        - _MANIFEST.txt        overview + what to send
 *
 * HOW TO RUN (Windows, from the project root, e.g. D:\DevCore\Nexora):
 *      node collect-project.mjs
 *   or with options:
 *      node collect-project.mjs --root D:\DevCore\Nexora --out D:\Nexora-review --maxmb 0.8
 *
 *   --maxmb   max size of each bundle chunk in MB (default 0.8).
 *             Use a small value like 0.15 if you want to PASTE chunks into chat.
 * ---------------------------------------------------------------------------
 */

import fs from 'node:fs';
import path from 'node:path';

/* ----------------------------- CLI arguments ----------------------------- */
function parseArgs(argv) {
  const args = { root: process.cwd(), out: null, maxmb: 0.8 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root') args.root = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--maxmb') args.maxmb = parseFloat(argv[++i]) || 0.8;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node collect-project.mjs [--root <dir>] [--out <dir>] [--maxmb <MB>]');
      process.exit(0);
    }
  }
  return args;
}

const CLI = parseArgs(process.argv.slice(2));
const ROOT = path.resolve(CLI.root);
const OUT_DIR = path.resolve(CLI.out || path.join(ROOT, 'code-review'));
const MAX_CHUNK_BYTES = Math.max(50_000, Math.round(CLI.maxmb * 1024 * 1024));

if (!fs.existsSync(ROOT) || !fs.statSync(ROOT).isDirectory()) {
  console.error(`ERROR: root folder not found: ${ROOT}`);
  process.exit(1);
}

/* ----------------------------- include / exclude rules -------------------- */
const INCLUDE_EXTS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.json', '.prisma', '.css', '.scss', '.sass', '.less',
  '.md', '.mdx', '.sql', '.yml', '.yaml', '.toml',
  '.html', '.sh', '.ps1', '.graphql', '.gql',
]);

// Exact basenames (case-insensitive) included even without a known extension
const EXTRA_BASENAMES = new Set(['dockerfile', '.dockerignore', '.gitignore', '.env.example', '.npmrc', '.nvmrc', 'license']);

const EXCLUDE_DIRS = new Set([
  'node_modules', '.next', '.git', 'dist', 'build', 'out', 'coverage',
  '.turbo', '.vercel', '.idea', '.vscode', '.cache', 'test-results',
  'playwright-report', 'storybook-static', '.pnpm-store', 'generated',
  '.wrangler', '.sanity', 'vendor', '__pycache__',
]);

const EXCLUDE_BASENAMES = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'bun.lock',
  'composer.lock', '.env', 'id_rsa', 'id_dsa', 'id_ed25519',
]);

const EXCLUDE_PATTERNS = [
  /\.min\.(js|css)$/i,      // minified
  /\.map$/i,                // source maps
  /^\.env\./i,              // .env.local, .env.production ... (secrets)
  /^\.env$/i,               // .env itself
];

const SECRET_EXT = /\.(pem|key|p12|pfx|crt|der|jks|keystore|kdbx)$/i;
const MAX_FILE_BYTES = 2 * 1024 * 1024; // skip files > 2 MB (probably generated)

/* --------------------------------- walk ---------------------------------- */
const files = [];            // { rel, abs, bytes }
const skipped = { secret: [], lock: [], dirRule: [], tooBig: [], binaryOrError: [], excludedExt: [] };

function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    skipped.dirRule.push(path.relative(ROOT, dir));
    return;
  }
  // dirs first, then files; both case-insensitive alphabetical
  const dirs = [], fyles = [];
  for (const e of entries) {
    if (e.isDirectory()) dirs.push(e.name);
    else if (e.isFile()) fyles.push(e.name);
    // symlinks are ignored on purpose (safety)
  }
  const ci = (a, b) => a.toLowerCase().localeCompare(b.toLowerCase());
  dirs.sort(ci); fyles.sort(ci);

  for (const name of dirs) {
    if (EXCLUDE_DIRS.has(name)) { skipped.dirRule.push(path.relative(ROOT, path.join(dir, name))); continue; }
    walk(path.join(dir, name));
  }
  for (const name of fyles) {
    const abs = path.join(dir, name);
    const lower = name.toLowerCase();
    const rel = path.relative(ROOT, abs).split(path.sep).join('/');

    if (SECRET_EXT.test(name)) { skipped.secret.push(rel); continue; }
    if (lower === '.env.example') {
      // safe: template without real values — keep it
    } else if (EXCLUDE_BASENAMES.has(lower)) {
      skipped.secret.push(rel); continue;
    } else if (EXCLUDE_PATTERNS.some((rx) => rx.test(name))) {
      skipped.secret.push(rel); continue;
    }

    const ext = path.extname(name).toLowerCase();
    const keepByExt = INCLUDE_EXTS.has(ext);
    const keepByName = EXTRA_BASENAMES.has(lower);
    if (!keepByExt && !keepByName) { skipped.excludedExt.push(rel); continue; }

    let st;
    try { st = fs.statSync(abs); } catch { skipped.binaryOrError.push(rel); continue; }
    if (st.size > MAX_FILE_BYTES) { skipped.tooBig.push(`${rel} (${(st.size / 1048576).toFixed(1)} MB)`); continue; }

    files.push({ rel, abs, bytes: st.size });
  }
}
walk(ROOT);

// make sure the output folder itself (if inside the project) is not collected
const outRel = path.relative(ROOT, OUT_DIR);
if (outRel && !outRel.startsWith('..') && !path.isAbsolute(outRel)) {
  const outPrefix = outRel.split(path.sep).join('/') + '/';
  for (const f of files) if (f.rel.startsWith(outPrefix)) skipped.dirRule.push(f.rel);
  const before = files.length;
  for (let i = files.length - 1; i >= 0; i--) {
    if (files[i].rel.startsWith(outPrefix)) files.splice(i, 1);
  }
  if (before !== files.length) console.log(`NOTE: excluded output folder from collection: ${outPrefix}`);
}

/* --------------------------- read files + stats --------------------------- */
const loaded = []; // { rel, lines, bytes, content }
for (const f of files) {
  let content;
  try {
    content = fs.readFileSync(f.abs, 'utf8');
  } catch {
    skipped.binaryOrError.push(f.rel);
    continue;
  }
  // crude binary detection: NUL byte in first 4KB
  if (content.length > 0 && content.charCodeAt(0) === 0) { skipped.binaryOrError.push(f.rel); continue; }
  let lines = content.split('\n').length;
  if (lines > 0 && content.endsWith('\n')) lines -= 1;
  loaded.push({ rel: f.rel, lines, bytes: f.bytes, content });
}

const totalLines = loaded.reduce((s, f) => s + f.lines, 0);
const totalBytes = loaded.reduce((s, f) => s + f.bytes, 0);

/* ------------------------------ chunking ---------------------------------- */
fs.mkdirSync(OUT_DIR, { recursive: true });
const chunks = []; // { name, files: string[], bytes }
let cur = { name: '', files: [], bytes: 0 };
let chunkNo = 0;

const line = '═'.repeat(66);
function headerFor(f) {
  return `${line}\nFILE: ${f.rel}   (lines: ${f.lines}, ${(f.bytes / 1024).toFixed(1)} KB)\n${line}\n`;
}

for (const f of loaded) {
  const size = Buffer.byteLength(headerFor(f) + f.content, 'utf8');
  const wouldBe = cur.bytes + size;
  if (cur.files.length > 0 && wouldBe > MAX_CHUNK_BYTES) {
    chunkNo += 1;
    cur.name = `bundle-${String(chunkNo).padStart(2, '0')}.txt`;
    chunks.push(cur);
    cur = { name: '', files: [], bytes: 0 };
  }
  cur.files.push(f.rel);
  cur.bytes += size;
  cur.buf = (cur.buf || '') + headerFor(f) + f.content + '\n\n';
  if (size > MAX_CHUNK_BYTES) {
    console.log(`WARN: single file bigger than chunk limit, gets its own chunk: ${f.rel}`);
  }
}
if (cur.files.length > 0) {
  chunkNo += 1;
  cur.name = `bundle-${String(chunkNo).padStart(2, '0')}.txt`;
  chunks.push(cur);
}

for (const c of chunks) {
  const head =
    `Nexora code bundle — ${c.name.replace('.txt', '')} of ${chunks.length}\n` +
    `root: ${ROOT}\ngenerated: ${new Date().toISOString()}\n` +
    `files in this chunk: ${c.files.length}\n` +
    c.files.map((r) => `  - ${r}`).join('\n') +
    '\n\n';
  fs.writeFileSync(path.join(OUT_DIR, c.name), head + c.buf, 'utf8');
}

/* -------------------------------- tree file ------------------------------- */
const sorted = [...loaded].sort((a, b) => a.rel.localeCompare(b.rel));
const treeLines = sorted.map((f) => `${f.rel}  (${f.lines} lines)`);
fs.writeFileSync(path.join(OUT_DIR, '_TREE.txt'),
  `All collected files (${sorted.length}) — sorted\n${'='.repeat(60)}\n` +
  treeLines.join('\n') + '\n', 'utf8');

/* ------------------------------- stats file ------------------------------- */
const folderStats = new Map(); // top-2-level folder -> { files, lines }
for (const f of loaded) {
  const parts = f.rel.split('/');
  const key = parts.length === 1 ? '(root)' : parts.slice(0, Math.min(2, parts.length)).join('/');
  const rec = folderStats.get(key) || { files: 0, lines: 0 };
  rec.files += 1; rec.lines += f.lines;
  folderStats.set(key, rec);
}
const folderRows = [...folderStats.entries()].sort((a, b) => b[1].lines - a[1].lines);
const topFiles = [...loaded].sort((a, b) => b.lines - a.lines).slice(0, 40);
const useClientFiles = loaded.filter((f) => /^\s*['"]use client['"]/m.test(f.content));
const useClientByFolder = new Map();
for (const f of useClientFiles) {
  const parts = f.rel.split('/');
  const key = parts.length === 1 ? '(root)' : parts.slice(0, Math.min(2, parts.length)).join('/');
  useClientByFolder.set(key, (useClientByFolder.get(key) || 0) + 1);
}

let stats = '';
stats += `STATISTICS\n${'='.repeat(60)}\n`;
stats += `files collected: ${loaded.length}\ntotal lines: ${totalLines}\ntotal size: ${(totalBytes / 1048576).toFixed(2)} MB\n\n`;
stats += `TOP ${topFiles.length} LARGEST FILES (candidates for splitting / refactoring)\n${'-'.repeat(60)}\n`;
for (const f of topFiles) stats += `${String(f.lines).padStart(6)} lines  ${f.rel}\n`;
stats += `\nFOLDER TOTALS (top-level/2-level, by lines)\n${'-'.repeat(60)}\n`;
for (const [k, v] of folderRows) stats += `${String(v.lines).padStart(7)} lines  ${String(v.files).padStart(4)} files  ${k}\n`;
stats += `\nCLIENT COMPONENTS ("use client")\n${'-'.repeat(60)}\n`;
stats += `total: ${useClientFiles.length} of ${loaded.length} files\n`;
for (const [k, v] of [...useClientByFolder.entries()].sort((a, b) => b[1] - a[1])) stats += `  ${String(v).padStart(4)}  ${k}\n`;
fs.writeFileSync(path.join(OUT_DIR, '_STATS.txt'), stats, 'utf8');

/* ---------------------------- problems scan ------------------------------- */
function countMatches(content, rx) {
  rx.lastIndex = 0;
  let n = 0, m;
  while ((m = rx.exec(content)) !== null) n++;
  return n;
}
const perFile = []; // rows: {rel, any, console, todo, tsignore, emptyCatch, dsi, eval, http}
const envNames = new Set();
const localStorageFiles = [];

for (const f of loaded) {
  const c = f.content;
  const isTs = /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f.rel);
  const row = {
    rel: f.rel,
    any: isTs ? (countMatches(c, /:\s*any\b/g) + countMatches(c, /\bas\s+any\b/g)) : 0,
    console: isTs ? countMatches(c, /console\.log\(/g) : 0,
    todo: countMatches(c, /\b(TODO|FIXME|HACK)\b/g),
    tsignore: isTs ? countMatches(c, /@ts-(ignore|nocheck|expect-error)/g) : 0,
    emptyCatch: countMatches(c, /catch\s*\([^)]*\)\s*\{\s*\}/g),
    dsi: countMatches(c, /dangerouslySetInnerHTML/g),
    eval: countMatches(c, /\beval\s*\(/g),
    http: countMatches(c, /http:\/\/(?!localhost|127\.0\.0\.1)/g),
    findMany: countMatches(c, /findMany\(/g),
  };
  perFile.push(row);
  if (isTs) {
    let m;
    const envRx = /process\.env\.([A-Za-z_$][\w$]*)/g;
    while ((m = envRx.exec(c)) !== null) envNames.add(m[1]);
    const envRx2 = /process\.env\[[\u0022\u0027]([^\u0022\u0027]+)[\u0022\u0027]\]/g;
    while ((m = envRx2.exec(c)) !== null) envNames.add(m[1]);
    if (/localStorage\./.test(c)) localStorageFiles.push(f.rel);
  }
}
const sum = (key) => perFile.reduce((s, r) => s + r[key], 0);
const topBy = (key, n) => [...perFile].filter((r) => r[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, n);

// duplicate basenames
const byBase = new Map();
for (const f of loaded) {
  const base = path.basename(f.rel).toLowerCase();
  byBase.set(base, (byBase.get(base) || new Set()).add(f.rel));
}
const dupes = [...byBase.entries()].filter(([b, set]) => set.size > 1 && !b.startsWith('_'));

// config existence checks
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const findFirst = (pred) => loaded.find(pred);
const configChecks = [
  ['package.json', exists('package.json')],
  ['tsconfig.json', exists('tsconfig.json')],
  ['prisma/schema.prisma', exists('prisma/schema.prisma')],
  ['middleware.ts (root or src/)', exists('middleware.ts') || exists('src/middleware.ts')],
  ['next.config.*', fs.readdirSync(ROOT).some((n) => /^next\.config\./.test(n))],
  ['.env.example', exists('.env.example')],
  ['README', fs.readdirSync(ROOT).some((n) => /^readme/i.test(n))],
  ['ESLint config', fs.readdirSync(ROOT).some((n) => /^\.?eslint/i.test(n)) || findFirst((f) => /eslint/.test(f.rel))],
  ['tests (*.test.* / *.spec.* / __tests__)', loaded.some((f) => /\.(test|spec)\.[jt]sx?$/.test(f.rel) || /__tests__\//.test(f.rel))],
  ['CI (.github/workflows)', fs.existsSync(path.join(ROOT, '.github', 'workflows'))],
];

// package.json scripts + deps
let pkgBlock = '';
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  pkgBlock += `scripts:\n` + Object.entries(pkg.scripts || {}).map(([k, v]) => `  ${k}: ${v}`).join('\n');
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  pkgBlock += `\n\ndependencies (${Object.keys(deps).length}):\n` +
    Object.entries(deps).map(([k, v]) => `  ${k}: ${v}`).join('\n');
} catch (e) {
  pkgBlock += `package.json not found or unreadable at root — THIS IS A PROBLEM for the review.`;
}

// targeted security checks on known files
function contentOf(pred) { const f = loaded.find(pred); return f ? f.content : null; }
const moneyFiles = loaded.filter((f) => /actions?\/(invoices|visit-billing|payment-workflow|billing|subscriptions|subscription)\.(ts|tsx)$/i.test(f.rel));
const moneyTxn = moneyFiles.map((f) => ({ rel: f.rel, hasTxn: /\$transaction/.test(f.content), lines: f.lines }));

const webhookFiles = loaded.filter((f) => /api\/webhooks\/.+\/route\.(ts|js)$/.test(f.rel));
const webhookCheck = webhookFiles.map((f) => ({
  rel: f.rel,
  verifiesSecret: /(secret|signature|x-signature|hmac|verify|hash)/i.test(f.content),
}));

const uploadFiles = loaded.filter((f) => /api\/upload\/route\.(ts|js)$/.test(f.rel));
const uploadCheck = uploadFiles.map((f) => ({
  rel: f.rel,
  checks: [...new Set([...f.content.matchAll(/(mimetype|content-?type|filetype|mime|maxSize|size|magic|extension|allowed)/gi)].map((m) => m[1].toLowerCase()))],
}));

const passwordFiles = loaded.filter((f) => /password\.(ts|js)$/.test(f.rel));
const passwordCheck = passwordFiles.map((f) => ({
  rel: f.rel,
  algo: (f.content.match(/bcryptjs?|argon2|scrypt|pbkdf2|md5|sha1|sha256/i) || ['NOT FOUND'])[0],
  plaintextRisk: /(compare.*===|password\s*===\s*|===\s*password)/i.test(f.content),
}));

let scan = '';
scan += `AUTOMATIC PROBLEM SCAN (first pass — heuristics, not a full review)\n${'='.repeat(70)}\n`;
scan += `Generated: ${new Date().toISOString()}\n\n`;

scan += `[1] CONFIG CHECKS (things that should exist at the project root)\n${'-'.repeat(70)}\n`;
for (const [k, v] of configChecks) scan += `  ${v ? '[OK]  ' : '[MISSING!]  '}${k}\n`;

scan += `\n[2] DUPLICATE FILE NAMES (same basename in more than one place)\n${'-'.repeat(70)}\n`;
if (dupes.length === 0) scan += '  none found\n';
for (const [b, set] of dupes) {
  scan += `  ${b}  (${set.size} copies):\n`;
  for (const p of [...set].sort()) scan += `      - ${p}\n`;
}

scan += `\n[3] FILES OVER 400 LINES (split candidates)\n${'-'.repeat(70)}\n`;
const bigFiles = loaded.filter((f) => f.lines > 400).sort((a, b) => b.lines - a.lines);
if (bigFiles.length === 0) scan += '  none found\n';
for (const f of bigFiles) scan += `  ${String(f.lines).padStart(6)} lines  ${f.rel}\n`;

scan += `\n[4] TypeScript "any" usage — total: ${sum('any')}\n${'-'.repeat(70)}\n`;
const anyTop = topBy('any', 10);
if (anyTop.length === 0) scan += '  none found\n';
for (const r of anyTop) scan += `  ${String(r.any).padStart(5)}  ${r.rel}\n`;

scan += `\n[5] console.log — total: ${sum('console')}\n${'-'.repeat(70)}\n`;
const conTop = topBy('console', 10);
if (conTop.length === 0) scan += '  none found\n';
for (const r of conTop) scan += `  ${String(r.console).padStart(5)}  ${r.rel}\n`;

scan += `\n[6] TODO / FIXME / HACK — total: ${sum('todo')}\n${'-'.repeat(70)}\n`;
const todoTop = topBy('todo', 15);
if (todoTop.length === 0) scan += '  none found\n';
for (const r of todoTop) scan += `  ${String(r.todo).padStart(5)}  ${r.rel}\n`;

scan += `\n[7] @ts-ignore / @ts-nocheck / @ts-expect-error — total: ${sum('tsignore')}\n${'-'.repeat(70)}\n`;
const tsTop = topBy('tsignore', 10);
if (tsTop.length === 0) scan += '  none found\n';
for (const r of tsTop) scan += `  ${String(r.tsignore).padStart(5)}  ${r.rel}\n`;

scan += `\n[8] Empty catch blocks — total: ${sum('emptyCatch')}   (errors being swallowed)\n${'-'.repeat(70)}\n`;
const ecTop = topBy('emptyCatch', 10);
if (ecTop.length === 0) scan += '  none found\n';
for (const r of ecTop) scan += `  ${String(r.emptyCatch).padStart(5)}  ${r.rel}\n`;

scan += `\n[9] Security-sensitive patterns\n${'-'.repeat(70)}\n`;
scan += `  dangerouslySetInnerHTML: ${sum('dsi')}\n`;
scan += `  eval():                  ${sum('eval')}\n`;
scan += `  http:// (non-localhost): ${sum('http')}\n`;
for (const r of topBy('http', 8)) scan += `      ${String(r.http).padStart(4)}  ${r.rel}\n`;
scan += `  files using localStorage: ${localStorageFiles.length}\n`;
for (const p of localStorageFiles.slice(0, 15)) scan += `      - ${p}\n`;

scan += `\n[10] environment variables referenced in code (names only — values are NOT collected)\n${'-'.repeat(70)}\n`;
scan += [...envNames].sort().map((n) => `  ${n}`).join('\n') || '  none';

scan += `\n\n[11] MONEY / BILLING FILES — Prisma $transaction usage\n${'-'.repeat(70)}\n`;
if (moneyTxn.length === 0) scan += '  no invoice/billing action files found under an actions folder\n';
for (const m of moneyTxn) {
  scan += `  ${m.hasTxn ? '[uses $transaction]' : '[NO $transaction FOUND!]' }  ${m.rel} (${m.lines} lines)\n`;
}

scan += `\n[12] WEBHOOK ROUTES — secret/signature verification\n${'-'.repeat(70)}\n`;
if (webhookCheck.length === 0) scan += '  no webhook routes found\n';
for (const w of webhookCheck) {
  scan += `  ${w.verifiesSecret ? '[secret/signature keywords found]' : '[!! NO secret/signature keywords found — MUST VERIFY]'}  ${w.rel}\n`;
}

scan += `\n[13] UPLOAD ROUTE — safety keywords found\n${'-'.repeat(70)}\n`;
if (uploadCheck.length === 0) scan += '  no api/upload route found\n';
for (const u of uploadCheck) {
  scan += `  ${u.rel}\n      keywords: ${u.checks.join(', ') || 'NONE FOUND — review manually!'}\n`;
}

scan += `\n[14] PASSWORD HASHING\n${'-'.repeat(70)}\n`;
if (passwordCheck.length === 0) scan += '  no password.(ts|js) file found\n';
for (const p of passwordCheck) {
  scan += `  ${p.rel}\n      algorithm detected: ${p.algo}${p.plaintextRisk ? '  [!! possible plaintext comparison]' : ''}\n`;
}

scan += `\n[15] DATA ACCESS — heaviest Prisma users (findMany calls)\n${'-'.repeat(70)}\n`;
const prTop = topBy('findMany', 10);
if (prTop.length === 0) scan += '  none found\n';
for (const r of prTop) scan += `  ${String(r.findMany).padStart(4)} findMany  ${r.rel}\n`;

scan += `\n[16] package.json — scripts & dependencies\n${'-'.repeat(70)}\n` + pkgBlock + '\n';

scan += `\nNOTE: this scan is heuristic. The real review happens when the assistant reads bundle-XX.txt files.\n`;
fs.writeFileSync(path.join(OUT_DIR, '_PROBLEMS_SCAN.txt'), scan, 'utf8');

/* -------------------------------- manifest -------------------------------- */
let manifest = '';
manifest += `NEXORA CODE COLLECTION — MANIFEST\n${'='.repeat(60)}\n`;
manifest += `root folder : ${ROOT}\ngenerated   : ${new Date().toISOString()}\n\n`;
manifest += `collected : ${loaded.length} files, ${totalLines} lines, ${(totalBytes / 1048576).toFixed(2)} MB\n`;
manifest += `chunks    : ${chunks.length} (max ${(MAX_CHUNK_BYTES / 1048576).toFixed(2)} MB each)\n\n`;
manifest += `OUTPUT FILES\n${'-'.repeat(60)}\n`;
for (const c of chunks) manifest += `  ${c.name}   ${(c.bytes / 1024).toFixed(0)} KB, ${c.files.length} files\n`;
manifest += `  _TREE.txt            all files listed (send this FIRST if nothing else)\n`;
manifest += `  _STATS.txt           largest files, folder sizes, client/server mix\n`;
manifest += `  _PROBLEMS_SCAN.txt   automatic first-pass problem scan (IMPORTANT)\n`;
manifest += `  _MANIFEST.txt        this file\n\n`;
manifest += `SKIPPED (on purpose)\n${'-'.repeat(60)}\n`;
manifest += `  secrets/env/locks (${skipped.secret.length}): ${skipped.secret.slice(0, 12).join(', ')}${skipped.secret.length > 12 ? ' ...' : ''}\n`;
manifest += `  excluded dirs (${skipped.dirRule.length}): ${[...new Set(skipped.dirRule)].slice(0, 12).join(', ')}${skipped.dirRule.length > 12 ? ' ...' : ''}\n`;
manifest += `  other extensions (${skipped.excludedExt.length})\n`;
manifest += `  too big >2MB (${skipped.tooBig.length}): ${skipped.tooBig.slice(0, 8).join(', ')}\n`;
manifest += `  binary/unreadable (${skipped.binaryOrError.length})\n\n`;
manifest += `WHAT TO DO NEXT\n${'-'.repeat(60)}\n`;
manifest += `1. Check _PROBLEMS_SCAN.txt yourself first — it lists config gaps, duplicate files,\n`;
manifest += `   huge files, "any" usage and security-sensitive spots.\n`;
manifest += `2. Send to the assistant: _MANIFEST.txt + _TREE.txt + _STATS.txt + _PROBLEMS_SCAN.txt\n`;
manifest += `   + the bundle-XX.txt files (all of them, one message at a time).\n`;
manifest += `   If you must paste instead of uploading, re-run with --maxmb 0.15\n`;
manifest += `   so each chunk fits in a chat message.\n`;
fs.writeFileSync(path.join(OUT_DIR, '_MANIFEST.txt'), manifest, 'utf8');

/* ------------------------------ console summary --------------------------- */
console.log('==============================================');
console.log(` Collected : ${loaded.length} files, ${totalLines} lines, ${(totalBytes / 1048576).toFixed(2)} MB`);
console.log(` Chunks    : ${chunks.length} x max ${(MAX_CHUNK_BYTES / 1048576).toFixed(2)} MB`);
console.log(` Output    : ${OUT_DIR}`);
console.log('----------------------------------------------');
console.log(' Generated files:');
for (const c of chunks) console.log(`   ${c.name}  (${(c.bytes / 1024).toFixed(0)} KB, ${c.files.length} files)`);
console.log('   _MANIFEST.txt  _TREE.txt  _STATS.txt  _PROBLEMS_SCAN.txt');
console.log('----------------------------------------------');
console.log(' Quick scan highlights:');
console.log(`   duplicate basenames : ${dupes.length}`);
console.log(`   files > 400 lines   : ${bigFiles.length}`);
console.log(`   ": any / as any"    : ${sum('any')}`);
console.log(`   console.log         : ${sum('console')}`);
console.log(`   TODO/FIXME          : ${sum('todo')}`);
console.log(`   empty catch blocks  : ${sum('emptyCatch')}`);
console.log('==============================================');
console.log('Next: send the generated files to the assistant for the full review.');
