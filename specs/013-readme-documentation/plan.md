# Plan 013 — Repository README

Spec: `specs/013-readme-documentation/spec.md` (Status: approved)

## 1. Scope and Approach

Deliver one root `README.md` and a set of automated, dependency-free checks that
run inside the existing Vitest suite. No application code, provider code,
`package.json`, or CI workflow is modified.

Implementation order follows TDD: the rule functions and their tests are written
first (red), then the README is authored until the suite is green, then the
whole suite and type check are executed.

Constraint source of truth:
- Capability list: FR-3 (verified against the running application).
- Command table: `package.json` scripts minus maintainer scripts (`clean:session`,
  `release*`).
- Provider wording: FR-4/FR-5 (Google Drive only, no abstraction claim).
- Visual content: exactly one image (`resources/icon.png`).

## 2. Files and Responsibilities

| File | Action | Responsibility |
| :--- | :--- | :--- |
| `README.md` | Create | The reader-facing document: overview, features, provider, architecture, prerequisites, OAuth setup, getting started, scripts table, documentation links. |
| `tests/unit/readme-rules.ts` | Create | Pure, deterministic parsing/validation functions used by the test suite (no filesystem writes, no network, no application imports). |
| `tests/unit/readme-documentation.test.ts` | Create | Vitest suite that loads `README.md`, the manifest, and repository files, and asserts every FR/NFR/EC rule. |
| `MEMORY.md` | Modify | Record completion and the documentation-check decision at the end of the phase. |

No other files change. `vitest.config.ts` already includes `tests/**/*.test.ts`
and runs in the Node environment, so the suite is discovered automatically and
runs in CI through the existing `pnpm test` step.

## 3. README Content Contract

### 3.1 Section outline (fixed order, GitHub anchors)

| Order | Heading | Anchor | Content bound |
| :--- | :--- | :--- | :--- |
| 1 | `<h1 align="center">Prydrive</h1>` | — | Centered title plus a centered `<img>` icon; no date line here. |
| 2 | `## Overview` | `#overview` | 2–4 sentences; names Google Drive; links to `#features`; states Google Drive is the available provider. |
| 3 | `## Features` | `#features` | Exactly the nine bullets from §3.2, one sentence each. |
| 4 | `## Supported providers` | `#supported-providers` | Google Drive available; OneDrive, MEGA, and MediaFire named as upcoming and not available; no "provider layer" claim. |
| 5 | `## Architecture` | `#architecture` | One paragraph: privileged background process, UI process, typed bridge, encrypted token. |
| 6 | `## Prerequisites` | `#prerequisites` | Node.js 20 LTS+, pnpm at the manifest-declared version, Cloud project with Drive API, Desktop OAuth client. |
| 7 | `## Google OAuth setup` | `#google-oauth-setup` | Seven conceptual steps, variable names only, never-commit warning, failure note. |
| 8 | `## Getting started` | `#getting-started` | `bash` blocks for install, dev, build, test, typecheck. |
| 9 | `## Scripts` | `#scripts` | Table of the seven developer-facing commands from §3.3. |
| 10 | `## Documentation` | `#documentation` | Links to `AGENTS.md`, `docs/constitution.md`, `specs/`, `CHANGELOG.md`; the `Last updated: YYYY-MM-DD` line is the final non-empty line. |

The icon uses `<p align="center"><img src="resources/icon.png" alt="Prydrive application icon"></p>`
inside the centered header and counts as the single permitted image. Raw HTML is
limited to the `align="center"` title and icon wrapper; no scripts, styles,
widgets, or other headings are allowed. No badges, screenshots, license section,
or fenced block types are allowed.

### 3.2 Feature bullets (exact set from FR-3)

1. Sign in with Google through the system browser, restore the session silently on later launches, and disconnect securely.
2. Browse Drive folders with breadcrumbs and a directory tree.
3. Read quota and folder telemetry from the status bar.
4. Download files and download folders as ZIP archives through a sequential queue with progress, cancellation, retry, and open-destination actions.
5. Choose the download destination; queued transfers are retargeted to the new folder.
6. Download Google Workspace documents in exported formats.
7. Inspect item details from the explorer.
8. Switch between light and dark themes.
9. Use the interface in English or Spanish.

Wording deliberately avoids the forbidden terms `upload`, `rename`, `move`,
`delete`, `grid view`, `screenshot`, `badge`, and `license`.

### 3.3 Scripts table (developer-facing only)

| Command | Purpose |
| :--- | :--- |
| `pnpm run dev` | Start the application with hot reload |
| `pnpm run build` | Compile and bundle for production |
| `pnpm test` | Run the automated test suite once |
| `pnpm run test:watch` | Run the test suite in watch mode |
| `pnpm run typecheck` | Type-check the main, preload, and renderer projects |
| `pnpm run typecheck:node` | Type-check the main and preload processes |
| `pnpm run typecheck:web` | Type-check the renderer process |

Excluded by rule: `clean:session`, `release`, `release:first`, `release:patch`,
`release:minor`, `release:major`.

### 3.4 OAuth section contract

Required concepts, in order:
1. Create or select a Google Cloud project.
2. Enable the Google Drive API.
3. Configure the OAuth consent screen (Testing mode is acceptable for a small
   group of test users).
4. Create an OAuth client of type **Desktop app** (a Web application client does
   not work with the loopback flow).
5. Copy `.env.example` to `.env`.
6. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` using the values from the
   created client.
7. Never commit `.env`; sign-in fails until both variables are set.

No client identifier value, secret value, token, email, or absolute path may
appear. Sign-in is described neutrally with respect to the consent-screen
verification state.

### 3.5 Last-updated and provider contract

- The line `Last updated: YYYY-MM-DD` is the final non-empty line of the
  document, after the Documentation section; trailing blank lines are allowed
  and no second date line may appear.
- The title and icon are horizontally centered with `align="center"` markup;
  this is presentational and must not hide or replace either element (FR-21,
  EC-18).
- The date is maintained manually; it is updated in the same edit as any README
  content change (FR-19) and is never derived from git, file timestamps, or CI.
- The Supported providers section names **OneDrive**, **MEGA**, and
  **MediaFire** as upcoming integrations and states they are not available;
  Google Drive remains the only available provider.
- An upcoming provider is moved to the available statement only when a working
  integration ships (EC-17).

## 4. Decoupled Business Logic (`tests/unit/readme-rules.ts`)

All functions are pure and take their inputs explicitly; filesystem existence is
injected so tests are deterministic and no I/O occurs inside the rules.

```ts
export interface ReadmeContext {
  repoRoot: string;
  manifestScripts: Record<string, string>;
  excludedScripts: string[];
  requiredHeadings: string[];
  forbiddenTerms: string[];
  requiredProviderNames: string[];
  allowedFenceLanguages: string[];
  maxLines: number;
  /** Current calendar date in YYYY-MM-DD form, injected for determinism. */
  today: string;
  exists: (absolutePath: string) => boolean;
  readFile: (absolutePath: string) => string;
}

export interface RuleViolation {
  rule: string;
  message: string;
  line?: number;
}

export interface FenceBlock { info: string; content: string; startLine: number }
export interface MarkdownLink { text: string; target: string; line: number }
export interface Heading { level: number; text: string; slug: string; line: number }

export function splitLines(markdown: string): string[];
export function slugifyHeading(text: string): string;
export function extractHeadings(markdown: string): Heading[];
export function extractFencedBlocks(markdown: string): FenceBlock[];
export function extractLinks(markdown: string): MarkdownLink[];
export function extractImages(markdown: string): MarkdownLink[];
export function extractTableCommands(markdown: string): string[];
export function findForbiddenTerms(markdown: string, terms: string[]): RuleViolation[];
export function extractLastUpdated(markdown: string): string | null;
export function validateLastUpdatedDate(markdown: string, today: string): RuleViolation[];
export function validateLastUpdatedPlacement(markdown: string): RuleViolation[];
export function validateHeaderAlignment(markdown: string): RuleViolation[];
export function validateProviderSection(markdown: string, requiredNames: string[]): RuleViolation[];
export function detectSecrets(markdown: string): RuleViolation[];
export function detectSourceCode(markdown: string, allowedFenceLanguages: string[]): RuleViolation[];
export function validateScripts(
  commands: string[],
  manifestScripts: Record<string, string>,
  excludedScripts: string[]
): { missing: string[]; unknown: string[] };
export function validateLinks(
  links: MarkdownLink[],
  ctx: Pick<ReadmeContext, 'repoRoot' | 'exists' | 'readFile'>
): RuleViolation[];
export function validateSectionOrder(headings: Heading[]): RuleViolation[];
export function evaluateReadme(markdown: string, ctx: ReadmeContext): RuleViolation[];
```

`evaluateReadme` is the orchestrator used by the test file; it returns all
violations so a failing assertion can report the rule, message, and line.

## 5. Algorithms (pseudocode)

### 5.1 Heading and slug extraction
```
for each line index i:
  if line matches /^(#{1,6})\s+(.*)$/:
    text = trim(group2 without trailing #)
    level = length(group1)
    slug = lowercase(text), remove punctuation except spaces/hyphens,
           replace spaces with "-"
    push {level, text, slug, line: i+1}
```

### 5.2 Fenced block scanning
```
inFence = false; buffer = []; info = ""; start = 0
for each line index i:
  if line starts with "```":
    if not inFence: inFence = true; info = trim(after ```); start = i+1; buffer = []
    else: inFence = false; push {info, content: join(buffer,"\n"), startLine:start}
  else if inFence: buffer.push(line)
after loop: if inFence: violation "unclosed fence"
blocks with info not in allowedFenceLanguages => violation
```

### 5.3 Link and image extraction
```
markdown regex = /(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
html regex = /<img\b[^>]*>/gi
for each markdown match at line i:
  if prefix == "!" => images += {alt:text, target, line:i}
  else => links += {text, target, line:i}
for each html match at line i:
  target = src attribute; alt = alt attribute ("" when absent)
  images += {text: alt, target, line:i}
```
The README uses one `<img>` for the centered icon; Markdown images remain
supported so either presentation style is detected exactly once.
Validation:
```
for link:
  if target starts with http:// or https://: skip
  if target starts with "#": slug = target.slice(1); require some heading.slug == slug
  else split target on "#": path, anchor
       absolute = resolve(repoRoot, path)
       if not exists(absolute): violation "missing target"
       else if anchor: readFile(absolute); require extractHeadings(content).slug includes anchor
```

### 5.4 Forbidden terminology scan
```
for each term in forbiddenTerms:
  pattern = new RegExp("\\b" + escape(term) + "\\b", "i")
  for each line: if pattern.test(line): violation at line
```
Terms are limited to the high-signal set: `upload`, `rename`, `grid view`,
`screenshot`, `badge`, `license`, `clean:session`, and `release`. Generic verbs
such as `move` or `delete` are intentionally excluded to avoid false positives in
future copy; their absence is covered by manual review of the feature list.

### 5.5 Secret and personal-data detection
```
violation if line matches any:
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/            // email
  /-----BEGIN [A-Z ]+PRIVATE KEY-----/
  /\bya29\.[A-Za-z0-9._-]+/                                    // Google access token
  /\bAIza[0-9A-Za-z_-]{20,}/                                   // Google API key
  /GOOGLE_CLIENT_(ID|SECRET)\s*=\s*\S+/                        // assigned value
  /[A-Za-z]:\\\\/ or /(^|\s)\/(Users|home)\//                  // absolute paths
  /[A-Za-z0-9_-]{40,}/                                        // long opaque token
```
Variable names alone (`GOOGLE_CLIENT_ID`) pass; assignments fail.

### 5.6 Source-code detection
```
Every fenced block info string must be in allowedFenceLanguages = ["bash"].
Outside fences, reject lines matching:
  /^\s*(import|export|const|let|function|class|interface|type)\s/
Inline code spans are allowed only for commands, paths, variables, or filenames.
```

### 5.7 Command parity
```
allowed = keys(manifestScripts) - excludedScripts
documented = commands extracted from backticks inside the Scripts table, mapped:
  "pnpm install" -> meta:install (ignored for parity)
  "pnpm run X" / "pnpm X" -> X
missing = developer-facing allowed scripts not documented
unknown = documented scripts not in allowed
also scan the whole document: no excluded script name may appear (already covered by §5.4)
```

### 5.8 Section order
```
slugs = extractHeadings(markdown).map(h => h.slug)
require index("overview") < index of any developer section
        (prerequisites, google-oauth-setup, getting-started, scripts)
require index("supported-providers") < index of any developer section
```
This replaces the brittle "first 40 rendered lines" assertion with a stable
order check. Actual on-screen placement of the summary and provider statement is
confirmed during review.

### 5.9 Line budget
```
require splitLines(markdown).length <= maxLines (250)
```

### 5.10 Last-updated date, placement, header alignment, and provider names
```
extractLastUpdated(markdown):
  match = /^Last updated:\s*(\d{4}-\d{2}-\d{2})\s*$/mi
  return match ? match[1] : null

validateLastUpdatedDate(markdown, today):
  value = extractLastUpdated(markdown)
  if value == null: violation "last-updated-missing"
  else:
    parse year, month, day as integers
    date = UTCDate(year, month - 1, day)
    if date does not round-trip to the same Y/M/D: "last-updated-invalid"
    if value > today (ISO string comparison): "last-updated-future"

validateLastUpdatedPlacement(markdown):
  lines = splitLines(markdown)
  matches = line indexes where /^Last updated:\s*\d{4}-\d{2}-\d{2}\s*$/i
  if matches.length != 1: violation "last-updated-count"
  lastNonEmpty = last line whose trim() is non-empty
  if lastNonEmpty does not match the date line: "last-updated-placement"

validateHeaderAlignment(markdown):
  require /^<h1 align="center">Prydrive<\/h1>$/m: else "header-title-alignment"
  require /<p align="center">\s*<img\b[^>]*src="resources\/icon\.png"[^>]*>\s*<\/p>/
    else "header-icon-alignment"

validateProviderSection(markdown, requiredNames):
  body = sectionBody(markdown, "supported-providers")
  for each name: if not /\b<name>\b/i in body: "provider-missing"
  if body does not match /not (yet )?available|upcoming/: "provider-status"
```

`evaluateReadme` runs the date validity, placement, header alignment, and
provider checks. The date comparison is lexicographic on the ISO format and uses
the injected `today`, so no clock is read inside rules. The centered title is a
raw `h1`, so heading-based section checks intentionally exclude it; the fixed
`h2` sections keep their Markdown headings and slugs.

Wording quality (English only, 2–4 sentence summary, one sentence per feature)
is reviewed manually; no language-detection or sentence-counting check is
implemented.

## 6. Interface and Document Design

- **Structure:** one centered `h1` rendered as raw `align="center"` HTML plus
  ordered `h2` Markdown sections, no `h3` nesting; each `h2` maps to a stable
  GitHub slug used by internal links. The centered title is intentionally not an
  ATX heading, so automatic heading checks ignore it.
- **Accessibility:** descriptive image alt text; commands in `bash` fences with
  copy-friendly one-command-per-line blocks; table header row present; link
  text names its destination.
- **Responsive/rendering:** plain GitHub-flavored Markdown with only the
  minimal `align="center"` HTML for the header; no scripts, inline styles,
  widgets, or JavaScript; relative asset path resolves in GitHub and in a local
  preview; if a viewer ignores `align`, the title and icon stay legible.
- **Loading/empty states:** not applicable (static document).
- **Error guidance:** OAuth section states the failure mode when values are
  missing or the client type is wrong, without exposing any value.

## 7. Automated Testing Strategy

New suite: `tests/unit/readme-documentation.test.ts`, environment Node, file
read via `readFileSync`, repository root resolved from `__dirname` (same
convention as `tests/unit/favicon.test.ts`).

Test groups and cases (TDD order: write these first, then the README):

1. **US-1 — visitor content**
   - `README.md` exists at the repository root (FR-1).
   - Section order places Overview and Supported providers before every developer
     section (NFR-1).
   - Overview names the provider and links to `#features`; wording is reviewed
     manually for length and plain language (FR-2, FR-4).
   - Features heading contains exactly the nine expected capability bullets and
     no forbidden capability term (FR-3, FR-16, FR-17).
   - Supported-providers section says Google Drive is available and names
     OneDrive, MEGA, and MediaFire as upcoming and not available (FR-4, EC-5,
     EC-17).
   - The title and icon are horizontally centered with `align="center"` markup
     (FR-21, EC-18).
   - The `Last updated: YYYY-MM-DD` line is the final non-empty line with a
     valid, non-future date and no duplicate (FR-18, EC-15, EC-19).
   - `AGENTS.md` contains the README maintenance rule (FR-20).
   - Architecture paragraph contains main process, UI process, typed bridge, and
     encrypted token, and does not claim a provider abstraction (FR-5).
   - Exactly one image, pointing to `resources/icon.png`, which exists (FR-12,
     EC-1).
   - Documentation links exist: `AGENTS.md`, `docs/constitution.md`, `specs/`,
     `CHANGELOG.md` (FR-10, FR-15, EC-12).
   - No `specs/013...` draft claim or aspirational feature wording (FR-17).

2. **US-2 — developer onboarding**
   - Prerequisites include Node.js 20 LTS+, pnpm at the manifest version,
     Drive API, and Desktop client type (FR-6).
   - OAuth section lists the seven steps, both variable names, the
     never-commit warning, and the failure note; no values (FR-7, EC-10, EC-11,
     NFR-3).
   - `bash` blocks cover install, dev, build, test, and typecheck (FR-8).
   - Scripts table contains exactly the seven developer-facing commands, no
     exclusions, and no undefined command (FR-9, EC-2, EC-9, NFR-5).
   - No product version string or transient metric (NFR-4).

3. **US-3 — document constraints**
   - Every fenced block is `bash`; no JS/TS declaration lines (FR-11).
   - Secret/personal-data patterns absent; environment assignments absent
     (NFR-3).
   - No out-of-scope term, badge, screenshot, license statement, or installer
     link (FR-14, FR-16, EC-3, EC-8, EC-9).
   - All relative links and `#anchors` resolve; icon exists (FR-15, EC-1).
   - Line count is ≤ 250 (NFR-7, EC-14).
   - Last-updated date is present, correctly formatted, a real calendar date,
     not in the future, and the final non-empty line with a single occurrence;
     content/date consistency is checked during review (FR-19, EC-15, EC-16,
     EC-19).
   - The title and icon are centered through the allowed markup only; no other
     element is realigned (FR-21, EC-18).
   - The agent guidelines rule requires README and date updates (FR-20).
   - `evaluateReadme` returns zero violations (NFR-6).
   - English-only wording is verified during review; no automated language check
     (FR-13).

4. **Rule unit tests**
   - Synthetic fixtures for: unclosed fence, wrong fence language, broken
     relative link, missing anchor, email/token/`GOOGLE_CLIENT_ID=` value,
     forbidden term, script mismatch (missing/unknown), 251-line document,
     developer section placed before Overview, missing/invalid/future
     last-updated date, missing/duplicate last-updated line, date not on the
     final non-empty line, uncentered title or icon, and missing upcoming
     provider names.
   - Each fixture asserts the specific rule key and line number, proving the
     checks fail for the right reason (zero red tests policy).

**Green gate:** `pnpm test` (all suites, including the new one) and
`pnpm run typecheck` must pass. Existing CI executes both, so no workflow change
is needed (EC-13).

## 8. Traceability Matrix

| Requirement | Artifact / Rule | Test group |
| :--- | :--- | :--- |
| US-1, FR-1 | `README.md` existence | US-1 |
| US-1, FR-2, NFR-1 | Overview wording (manual) and section order rule | US-1 |
| US-1, FR-3, FR-17 | Features list, forbidden-term scan | US-1 |
| US-1, FR-4, EC-5, EC-17 | Supported providers section, upcoming names | US-1 |
| US-1/3, FR-18, FR-19, EC-15, EC-16, EC-19 | Last-updated line, date validation, final-line placement | US-1/US-3 |
| US-1/3, FR-21, EC-18 | Centered title and icon, fallback legibility | US-1/US-3 |
| US-3, FR-20 | Agent guideline README maintenance rule | US-3 |
| US-1, FR-5 | Architecture paragraph | US-1 |
| US-1, FR-10, FR-15 | Documentation links, link validation | US-1 |
| US-1, FR-12, EC-1 | Single icon image, existence check | US-1 |
| US-2, FR-6 | Prerequisites section | US-2 |
| US-2, FR-7, EC-10, EC-11, NFR-3 | OAuth section, secret scan | US-2 |
| US-2, FR-8 | `bash` command blocks | US-2 |
| US-2, FR-9, EC-2, EC-9, NFR-5 | Scripts table parity | US-2 |
| US-2/3, NFR-4 | Product-version scan | US-2 |
| US-3, FR-11, FR-13 | Fence and source-code rules; English reviewed manually | US-3 |
| US-3, FR-14, FR-16, EC-3, EC-8 | Out-of-scope scan | US-3 |
| US-3, FR-15 | Anchor and relative-link validation | US-3 |
| US-3, NFR-6, NFR-7, EC-13, EC-14 | `evaluateReadme`, line budget, suite integration | US-3/rule tests |
| US-3, EC-4 | Neutral consent wording assertion | US-2 |

## 9. Story Dependencies (for `tasks.md`)

- **T1 (US-1):** visitor-facing content and its tests. Depends on: None.
- **T2 (US-2):** developer onboarding content appended after the product
  sections, plus its tests. Depends on: T1.
- **T3 (US-3):** constraint rules, full-document `evaluateReadme` gate, and
  green suite. Depends on: T1, T2.

## 10. Justified Decisions

1. **README checks as Vitest tests instead of a Markdown linter.**
   *Discarded:* adding `markdownlint` or a link-check package.
   *Why:* constitution principle 3 (stack simplicity) and NFR-6 forbid new
   dependencies; Vitest already runs locally and in CI.

2. **Curated script table instead of the full manifest.**
   *Discarded:* documenting `clean:session` and `release*` with warnings.
   *Why:* FR-9/EC-9 require excluding destructive or maintainer-only commands;
   the table stays actionable for developers.

3. **Test-only helper module (`tests/unit/readme-rules.ts`).**
   *Discarded:* adding production code under `src/` for a documentation check.
   *Why:* no runtime impact, no new build inputs, and the helper is reusable by
   future spec checks; Vitest only executes `*.test.ts`, so it is not treated as
   a suite.

4. **Centered HTML `<img>` instead of a plain Markdown image.**
   *Discarded:* the earlier relative Markdown image, which cannot be centered in
   GitHub-flavored Markdown.
   *Why:* FR-21 (change request) requires a centered icon; NFR-2 now permits the
   minimal `align="center"` HTML needed for the title and icon while still
   forbidding scripts, styles, widgets, and JavaScript.

5. **Scoped checks instead of exhaustive editorial rules.**
   *Discarded:* automated English heuristic, 40-rendered-line assertion, and
   sentence counting.
   *Why:* These rules are brittle and produce false positives on harmless copy
   edits. High-signal structural checks stay automated; wording quality is
   confirmed during review.

6. **File-system existence injected into rules.**
   *Discarded:* calling `fs` inside every helper.
   *Why:* determinism, easy negative fixtures, and no hidden I/O.

7. **250-line budget with trimming instead of splitting into extra docs.**
   *Discarded:* `docs/README-dev.md` companion.
   *Why:* NFR-7/EC-14 require a scannable single document; splitting adds
   out-of-scope files and drift.

8. **No CI workflow edit.**
   *Discarded:* a dedicated documentation job.
   *Why:* the existing `pnpm test` step already runs the suite on Ubuntu and
   Windows (EC-13), and CI changes are out of scope.

9. **Manual ISO last-updated date instead of a git-derived value.**
   *Discarded:* deriving the date from git history, file timestamps, or CI.
   *Why:* a static README has no reliable runtime clock, and every derivation
   would add tooling or non-determinism. A manual `Last updated: YYYY-MM-DD`
   line keeps the document dependency-free and checkable, with the AGENTS.md
   rule requiring it to move with each content change.

10. **Centered header with GitHub-supported `align` markup.**
    *Discarded:* inline CSS, `<div>` wrappers around Markdown, and a generated
    banner image.
    *Why:* GitHub strips inline styles and does not parse Markdown inside raw
    block HTML, and a banner would violate the single-existing-icon rule. Raw
    `<h1 align="center">` and `<p align="center"><img></p>` are the smallest
    dependency-free approach that GitHub renders; the title is therefore not an
    ATX heading, and tests assert the centered markup instead.

11. **Date as the final non-empty line.**
    *Discarded:* keeping the date near the top.
    *Why:* the change request moves the date to the document end; the placement
    rule forbids duplicates and ignores trailing blank lines, while the validity
    and same-edit update rules stay unchanged.

## 11. Risks and Mitigations

- **Term scan false positives**: the scan uses a reduced, high-signal term set
  (§5.4); the remaining wording is checked during review.
- **Anchor slug drift** if headings change: `slugifyHeading` mirrors GitHub
  behavior and tests derive anchors from the document itself.
- **Line budget pressure** as sections grow: content contract fixes section
  count; trimming rule (EC-14) keeps the budget.
- **Date staleness**: the non-future check cannot prove the date matches the
  last edit, so the AGENTS.md rule and review enforce updating it in the same
  change (EC-16); the placement check ensures it stays the final line (EC-19).
- **Alignment rendering differences**: GitHub accepts `align` but other viewers
  may ignore it; centering is presentational and the title/icon remain visible
  as plain content (EC-18).
- **Raw HTML title not seen by heading tools**: the centered `h1` is excluded
  from ATX heading checks; a dedicated alignment rule asserts it instead, and
  `#features` and other `h2` anchors are unaffected.
- **README drift after future features**: the suite fails whenever a forbidden
  capability term, command mismatch, provider-name mismatch, or broken link is
  introduced.
