# app-ads-txt-validator

Check a mobile app's `app-ads.txt` the way AdMob, AppLovin, Unity and other
ad networks read it ([IAB app-ads.txt 1.0](https://iabtechlab.com/ads-txt/)).
A CLI, a zero-dependency Node library and a GitHub Action.

It catches the problems that make ad networks skip the file and cut your
fill rate: the file isn't at the root of the domain, the site returns an HTML
404 page instead of text, `ca-app-pub-` in the Google line, a wrong
relationship field, your AdMob publisher id missing, duplicates, redirects to
another domain, and more.

```bash
npx app-ads-txt-validator example.com
```

```
https://example.com/app-ads.txt
12 records (3 DIRECT, 9 RESELLER) from 7 ad systems
✓ pub-1234567890123456 is listed (line 2)
✓ app-ads.txt looks good
```

Prefer a browser? The same check runs at
**[apppage.net/tools/app-ads-txt-checker](https://apppage.net/tools/app-ads-txt-checker)**.

## Usage

```bash
# your developer website
npx app-ads-txt-validator example.com

# or the app itself: the developer website is read from its store listing
npx app-ads-txt-validator com.example.game          # Google Play package name
npx app-ads-txt-validator 1234567890                # App Store id

# make sure your AdMob account is listed as DIRECT
npx app-ads-txt-validator example.com --pub pub-1234567890123456

# require specific records (repeatable)
npx app-ads-txt-validator example.com \
  --expect "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0" \
  --expect "applovin.com, abc123, DIRECT"

# validate a local file before you upload it
npx app-ads-txt-validator --file ./public/app-ads.txt

# machine-readable output
npx app-ads-txt-validator example.com --json
```

| Option | |
|---|---|
| `--pub <id>` | Your AdMob publisher id (`pub-…`, or an app id `ca-app-pub-…~…`). Fails if it isn't listed. |
| `--expect <record>` | A record that must be in the file. Repeatable. |
| `--file <path>` | Validate a local file instead of fetching one. |
| `--strict` | Fail on warnings too. |
| `--json` | Print the full result as JSON. |

Exit code `0` when the file is valid, `1` when it has errors (or warnings with
`--strict`), `2` on a usage or network error.

Store lookups for package names and App Store ids go through the public
[AppPage.net MCP server](https://apppage.net/developers) (no key, 50 lookups a
day per IP). Website checks only talk to your website.

## GitHub Action

Fail a build, or run on a schedule, when the live file breaks:

```yaml
name: app-ads.txt
on:
  schedule:
    - cron: '0 6 * * *'
  workflow_dispatch:
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: apppage-net/app-ads-txt-validator@v1
        with:
          website: example.com
          pub: pub-1234567890123456
          expect: |
            applovin.com, abc123, DIRECT
```

Or validate the file in your repository before it is deployed:

```yaml
      - uses: actions/checkout@v4
      - uses: apppage-net/app-ads-txt-validator@v1
        with:
          file: public/app-ads.txt
          pub: pub-1234567890123456
```

| Input | |
|---|---|
| `website` | Developer website, Google Play package name or App Store id. |
| `file` | Local file to validate instead. |
| `pub` | AdMob publisher id that must be listed as DIRECT. |
| `expect` | Records that must be present, one per line. |
| `strict` | `true` to fail on warnings. |

## Library

```js
import { check, validate } from 'app-ads-txt-validator';

const result = await check('example.com', { pubId: 'pub-1234567890123456' });
console.log(result.found, result.valid, result.problems);

const local = validate(fileText, { expect: ['google.com, pub-1234567890123456, DIRECT'] });
```

`check(website, { pubId, expect, timeoutMs })` fetches the file (the website's
own host, then its root domain; HTTPS, then HTTP) and validates it.
`validate(text, { pubId, expect })` validates text you already have. Both
return `{ valid, records, direct, reseller, systems, problems, … }`, with each
problem as `{ line, text, level: 'error' | 'warning', message }`.

## Where app-ads.txt must live

Ad networks read the **developer website** from your Google Play or App Store
listing and fetch `/app-ads.txt` from the root of that domain
(`https://example.com/app-ads.txt`, not `https://example.com/apps/app-ads.txt`).
If your app has no website, or your site builder can't serve a plain text file
at the root, [AppPage.net](https://apppage.net/tools/app-ads-txt-hosting) hosts
`app-ads.txt` for free together with an app website, privacy policy and
account deletion page.

## Related

- [aso-skills](https://github.com/apppage-net/aso-skills): agent skills for ASO and app launch; its `app-ads-txt` skill uses this validator to diagnose and fix the file
- [apppage-mcp](https://github.com/apppage-net/apppage-mcp): MCP server with Google Play and App Store data

## License

MIT. Made by [AppPage.net](https://apppage.net), free websites, privacy
policies and app-ads.txt for mobile apps.
