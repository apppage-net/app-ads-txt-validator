#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { check, validate, developerWebsite } from '../src/index.js';

const HELP = `Usage: app-ads-txt-validator <website | package name | App Store id> [options]
       app-ads-txt-validator --file app-ads.txt [options]

Fetches app-ads.txt from your developer website the way ad networks do and
reports what would make them skip it.

  example.com                 check https://example.com/app-ads.txt
  com.example.game            look up the Google Play app's developer website first
  1234567890                  same for an App Store app (numeric id)

Options:
  --pub <id>          your AdMob publisher id (pub-... or an app id ca-app-pub-...~...);
                      fails if it isn't listed as DIRECT
  --expect <record>   a record that must be present, e.g.
                      "google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0"
                      (repeatable)
  --file <path>       validate a local file instead of fetching one
  --strict            fail on warnings too
  --json              print the full result as JSON
  -h, --help          show this help

Exit code: 0 valid, 1 problems found, 2 usage or network error.

Free hosted app-ads.txt and a web version of this check: https://apppage.net/tools/app-ads-txt-checker`;

function parseArgs(argv) {
  const opts = { expect: [], json: false, strict: false, pub: null, file: null, target: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--strict') opts.strict = true;
    else if (a === '--pub') opts.pub = next();
    else if (a === '--expect') opts.expect.push(next());
    else if (a === '--file') opts.file = next();
    else if (a.startsWith('-')) throw new Error(`Unknown option ${a}`);
    else if (!opts.target) opts.target = a;
    else throw new Error(`Unexpected argument ${a}`);
  }
  return opts;
}

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const red = (s) => paint(31, s), yellow = (s) => paint(33, s), green = (s) => paint(32, s), dim = (s) => paint(2, s);

// "com.example.app" is a package name, "example.com" a website: package names
// start with a top-level domain. Labels that also start real host names
// (app., me., dev.) are left out; if the store lookup fails we check it as a website.
const PACKAGE_FIRST = new Set(['com', 'net', 'org', 'io', 'de', 'tr', 'uk', 'fr', 'jp', 'kr', 'cn', 'ru', 'br', 'in', 'it', 'es', 'nl', 'pl', 'us', 'ca', 'au', 'vn', 'id', 'air']);
function isAppId(s) {
  if (/^\d{6,12}$/.test(s)) return true;
  if (s.includes('/') || !/^[a-zA-Z]\w*(\.[a-zA-Z_]\w*)+$/.test(s)) return false;
  return PACKAGE_FIRST.has(s.split('.')[0].toLowerCase());
}

const MAX_SHOWN = 25;

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`${e.message}\n\n${HELP}`);
    return 2;
  }
  if (opts.help || (!opts.target && !opts.file)) {
    console.log(HELP);
    return opts.help ? 0 : 2;
  }

  let result;
  try {
    if (opts.file) {
      result = { file: opts.file, found: true, ...validate(await readFile(opts.file, 'utf8'), { pubId: opts.pub, expect: opts.expect }) };
    } else {
      let website = opts.target;
      if (isAppId(opts.target)) {
        try {
          const app = await developerWebsite(opts.target);
          website = app.website;
          if (!opts.json) console.log(dim(`${app.title}: developer website ${website}`));
        } catch (e) {
          if (!e.message.startsWith('App not found') || /^\d+$/.test(opts.target)) throw e;
        }
      }
      result = await check(website, { pubId: opts.pub, expect: opts.expect });
    }
  } catch (e) {
    console.error(red(e.message));
    return 2;
  }

  const errors = (result.problems ?? []).filter((p) => p.level === 'error');
  const warnings = (result.problems ?? []).filter((p) => p.level === 'warning');
  const failed = !result.found || errors.length > 0 || (opts.strict && warnings.length > 0);

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return failed ? 1 : 0;
  }

  if (!result.found) {
    console.log(red(`✗ ${result.reason}`));
  } else {
    console.log(`${result.url ?? result.file}`);
    console.log(dim(`${result.records} records (${result.direct} DIRECT, ${result.reseller} RESELLER) from ${result.systems.length} ad systems`));
    if (result.pubId) {
      console.log(result.pubFound ? green(`✓ ${result.pubId} is listed (line ${result.pubLine})`) : red(`✗ ${result.pubId} is not listed`));
    }
    for (const p of result.problems.slice(0, MAX_SHOWN)) {
      const where = p.line ? `line ${p.line}: ` : '';
      console.log(`${p.level === 'error' ? red('✗ error') : yellow('! warning')}  ${where}${p.message}`);
      if (p.line && p.text) console.log(dim(`    ${p.text}`));
    }
    if (result.problems.length > MAX_SHOWN) {
      console.log(dim(`... and ${result.problems.length - MAX_SHOWN} more (${errors.length} errors, ${warnings.length} warnings in all; --json lists every one)`));
    }
    if (!failed) console.log(green(errors.length + warnings.length === 0 ? '✓ app-ads.txt looks good' : '✓ no errors'));
  }
  if (failed && !opts.file) {
    console.log(dim('\nNeed a place to host app-ads.txt? https://apppage.net/tools/app-ads-txt-hosting (free)'));
  }
  return failed ? 1 : 0;
}

process.exitCode = await main();
