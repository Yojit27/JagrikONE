import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TARGETS = ['server.ts', 'index.html', 'src'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.html', '.css']);

function walk(entryPath, results = []) {
  if (!fs.existsSync(entryPath)) return results;
  const stat = fs.statSync(entryPath);
  if (stat.isFile()) {
    const ext = path.extname(entryPath);
    if (EXTENSIONS.has(ext) || path.basename(entryPath) === 'index.html') {
      results.push(entryPath);
    }
    return results;
  }
  for (const name of fs.readdirSync(entryPath)) {
    if (name === 'node_modules' || name === 'dist' || name === '.git') continue;
    walk(path.join(entryPath, name), results);
  }
  return results;
}

const MATCHERS = [
  {
    key: 'aiModelsAndSdk',
    label: 'AI Models & @google/genai SDK',
    regex: /@google\/genai|new GoogleGenAI|ai\.interactions\.create|model\s*:\s*['"`]([^'"`]+)['"`]|gemini-[a-z0-9.-]+/gi,
  },
  {
    key: 'fetchAndApiRoutes',
    label: 'fetch(...) Calls & /api/* Routes',
    regex: /\bfetch(?:WithTimeout)?\s*\(|app\.(?:get|post|put|patch|delete)\s*\(\s*['"`][^'"`]+['"`]|['"`]\/api\/[a-z0-9/_-]+['"`]/gi,
  },
  {
    key: 'externalUrls',
    label: 'External https:// Portals, Tiles, Fonts & YouTube Links',
    regex: /https?:\/\/[^\s'"`),<>]+|tel:[0-9+]+/gi,
    filter: (match) =>
      !match.includes('www.w3.org/2000/svg') &&
      !match.includes('localhost:') &&
      !match.includes('127.0.0.1'),
  },
  {
    key: 'browserApis',
    label: 'Browser Web APIs & Storage',
    regex: /navigator\.geolocation(?:\.getCurrentPosition)?|navigator\.mediaDevices(?:\.getUserMedia)?|\b(?:webkit)?SpeechRecognition\b|\bBarcodeDetector\b|\blocalStorage\b|navigator\.clipboard(?:\.writeText)?|\bjsQR\b/g,
  },
];

const files = TARGETS.flatMap((t) => walk(path.join(ROOT, t)));

const report = {
  scannedAt: new Date().toISOString(),
  scannedFiles: files.length,
  categories: Object.fromEntries(MATCHERS.map((m) => [m.key, []])),
  summary: {},
};

for (const absPath of files) {
  const relPath = path.relative(ROOT, absPath).replace(/\\/g, '/');
  const content = fs.readFileSync(absPath, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    const lineNo = idx + 1;

    for (const matcher of MATCHERS) {
      const re = new RegExp(matcher.regex.source, matcher.regex.flags);
      let m;
      const seenOnLine = new Set();
      while ((m = re.exec(line)) !== null) {
        const value = m[0];
        if (matcher.filter && !matcher.filter(value)) continue;
        if (seenOnLine.has(value)) continue;
        seenOnLine.add(value);
        report.categories[matcher.key].push({
          location: `${relPath}:${lineNo}`,
          match: value,
          snippet: trimmed.slice(0, 140),
        });
      }
    }
  });
}

console.log('\n=== JagrikONE API, Model & Browser API Audit ===');
console.log(`Scanned ${report.scannedFiles} files (${TARGETS.join(', ')})\n`);

for (const matcher of MATCHERS) {
  const hits = report.categories[matcher.key];
  report.summary[matcher.key] = hits.length;
  console.log(`\n## ${matcher.label} (${hits.length} matches)`);
  if (hits.length === 0) {
    console.log('  (none found)');
    continue;
  }
  for (const h of hits) {
    console.log(`  - ${h.location}  |  ${h.match}`);
  }
}

const outPath = path.join(ROOT, 'api-inventory.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
console.log(`\nSaved structured inventory to ${outPath}\n`);
