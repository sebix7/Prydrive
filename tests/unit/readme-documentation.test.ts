import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import {
  splitLines,
  extractHeadings,
  extractLinks,
  extractImages,
  extractFencedBlocks,
  extractTableCommands,
  findForbiddenTerms,
  validateLinks,
  validateSectionOrder,
  validateScripts,
  detectSecrets,
  detectSourceCode,
  evaluateReadme,
  extractLastUpdated,
  validateLastUpdatedDate,
  validateLastUpdatedPlacement,
  validateHeaderAlignment,
  validateProviderSection,
  sectionBody,
  type ReadmeContext
} from './readme-rules';

const repoRoot = resolve(__dirname, '../..');
const readmePath = resolve(repoRoot, 'README.md');
const packageJsonPath = resolve(repoRoot, 'package.json');
const EXCLUDED_SCRIPTS = [
  'clean:session',
  'release',
  'release:first',
  'release:patch',
  'release:minor',
  'release:major'
];
const OUT_OF_SCOPE_TERMS = [
  'upload',
  'rename',
  'grid view',
  'screenshot',
  'badge',
  'license',
  'clean:session',
  'release'
];
const REQUIRED_HEADINGS = [
  'overview',
  'features',
  'supported-providers',
  'architecture',
  'prerequisites',
  'google-oauth-setup',
  'getting-started',
  'scripts',
  'documentation'
];

describe('README — US-1 visitor content (T1)', () => {
  let markdown = '';

  beforeAll(() => {
    markdown = readFileSync(readmePath, 'utf8');
  });

  it('provides README.md at the repository root (FR-1)', () => {
    expect(existsSync(readmePath)).toBe(true);
    expect(markdown.trim().length).toBeGreaterThan(0);
  });

  it('opens with a centered Prydrive title and keeps product sections before developer sections (NFR-1, FR-21)', () => {
    expect(markdown).toMatch(/^<h1 align="center">Prydrive<\/h1>\s*$/m);

    const headings = extractHeadings(markdown);
    expect(validateSectionOrder(headings)).toEqual([]);

    const slugs = headings.map((heading) => heading.slug);
    expect(slugs).toContain('overview');
    expect(slugs).toContain('features');
    expect(slugs).toContain('supported-providers');
    expect(slugs).toContain('architecture');
    expect(slugs).toContain('documentation');
  });

  it('names Google Drive and links to the feature list from the overview (FR-2, FR-4)', () => {
    const overview = sectionBody(markdown, 'overview');
    expect(overview).toMatch(/Google Drive/);
    expect(overview).toMatch(/\]\(#features\)/);
  });

  it('lists exactly the nine verified capabilities (FR-3, FR-17)', () => {
    const features = sectionBody(markdown, 'features');
    const bullets = splitLines(features).filter((line) => /^-\s+/.test(line));
    expect(bullets).toHaveLength(9);

    const text = features.toLowerCase();
    const expectedPhrases = [
      'sign in with google',
      'breadcrumbs',
      'directory tree',
      'quota',
      'sequential queue',
      'retargeted',
      'google workspace',
      'item details',
      'light and dark',
      'english or spanish'
    ];
    for (const phrase of expectedPhrases) {
      expect(text, `missing capability wording: ${phrase}`).toContain(phrase);
    }
  });

  it('does not advertise capabilities that do not exist (FR-16, FR-17)', () => {
    const violations = findForbiddenTerms(markdown, ['upload', 'rename', 'grid view']);
    expect(violations).toEqual([]);
  });

  it('states the available provider and names the upcoming integrations (FR-4)', () => {
    const providers = sectionBody(markdown, 'supported-providers');
    expect(providers).toMatch(/Google Drive/);
    for (const name of ['OneDrive', 'MEGA', 'MediaFire']) {
      expect(providers).toContain(name);
    }
    expect(providers).toMatch(/not (yet )?available|upcoming/i);
    expect(providers).not.toMatch(/provider (integration )?layer|abstraction/i);
  });

  it('centers the title and icon with the allowed alignment markup (FR-21, EC-18)', () => {
    expect(validateHeaderAlignment(markdown)).toEqual([]);
  });

  it('shows a valid last-updated date as the final non-empty line (FR-18, EC-15, EC-19)', () => {
    const lastUpdated = extractLastUpdated(markdown);
    expect(lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const nonEmpty = splitLines(markdown).filter((line) => line.trim().length > 0);
    expect(nonEmpty[nonEmpty.length - 1]).toMatch(/^Last updated: \d{4}-\d{2}-\d{2}$/);

    const today = new Date().toISOString().slice(0, 10);
    expect(validateLastUpdatedDate(markdown, today)).toEqual([]);
    expect(validateLastUpdatedPlacement(markdown)).toEqual([]);
  });

  it('describes only the current architecture without claiming unimplemented layers (FR-5)', () => {
    const architecture = sectionBody(markdown, 'architecture');
    const text = architecture.toLowerCase();
    expect(text).toContain('background process');
    expect(text).toContain('interface process');
    expect(text).toContain('typed bridge');
    expect(text).toContain('encrypted');
    expect(text).not.toContain('storageprovider');
    expect(architecture).not.toMatch(/provider\s+(integration\s+)?layer|provider\s+abstraction/i);
  });

  it('embeds exactly one image: the existing repository icon (FR-12, EC-1)', () => {
    const images = extractImages(markdown);
    expect(images).toHaveLength(1);
    expect(images[0].target).toBe('resources/icon.png');
    expect(existsSync(resolve(repoRoot, images[0].target))).toBe(true);
    expect(images[0].text.length).toBeGreaterThan(0);
  });

  it('links every referenced governance document and resolves the targets (FR-10, FR-15, EC-12)', () => {
    const links = extractLinks(markdown);
    const headings = extractHeadings(markdown);
    const targets = links.map((link) => link.target);
    for (const required of ['AGENTS.md', 'docs/constitution.md', 'specs/', 'CHANGELOG.md']) {
      expect(targets).toContain(required);
    }

    const resolved = validateLinks(links, {
      repoRoot,
      exists: (absolutePath: string) => existsSync(absolutePath),
      readFile: (absolutePath: string) => readFileSync(absolutePath, 'utf8'),
      selfHeadings: headings
    });
    expect(resolved).toEqual([]);
  });

  it('contains no draft-status or aspirational claim (FR-17)', () => {
    expect(markdown).not.toMatch(/status:\s*draft/i);
    expect(markdown).not.toMatch(/coming soon|not yet implemented|will be available soon/i);
  });
});

describe('README — US-2 developer onboarding (T2)', () => {
  let markdown = '';
  let manifestScripts: Record<string, string> = {};

  beforeAll(() => {
    markdown = readFileSync(readmePath, 'utf8');
    const manifest = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      scripts: Record<string, string>;
    };
    manifestScripts = manifest.scripts;
  });

  it('documents the local prerequisites (FR-6)', () => {
    const prerequisites = sectionBody(markdown, 'prerequisites');
    expect(prerequisites).toMatch(/Node\.js 20 LTS or newer/);
    expect(prerequisites).toMatch(/pnpm/);
    expect(prerequisites).toMatch(/packageManager/);
    expect(prerequisites).toMatch(/Drive API/);
    expect(prerequisites).toMatch(/Desktop/);
  });

  it('explains the Desktop OAuth setup with variable names only (FR-7, EC-10)', () => {
    const oauth = sectionBody(markdown, 'google-oauth-setup');
    const required = [
      'Google Cloud project',
      'Drive API',
      'consent screen',
      'Desktop app',
      '.env.example',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
      'never commit'
    ];
    for (const phrase of required) {
      expect(oauth.toLowerCase()).toContain(phrase.toLowerCase());
    }
    expect(oauth).toMatch(/sign-?in fails/i);
  });

  it('contains no credentials, tokens, or assigned environment values (NFR-3, EC-11)', () => {
    expect(detectSecrets(markdown)).toEqual([]);
    expect(markdown).not.toMatch(/GOOGLE_CLIENT_(ID|SECRET)\s*=/);
  });

  it('keeps the consent-screen wording neutral (EC-4)', () => {
    const oauth = sectionBody(markdown, 'google-oauth-setup');
    expect(oauth).toMatch(/Testing mode/i);
    expect(oauth).not.toMatch(/no unverified|without (the )?unverified|warning will not/i);
  });

  it('provides bash command blocks for install, dev, build, test, and typecheck (FR-8)', () => {
    const blocks = extractFencedBlocks(markdown);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.every((block) => block.info === 'bash')).toBe(true);

    const commands = blocks.map((block) => block.content).join('\n');
    for (const command of [
      'pnpm install',
      'pnpm run dev',
      'pnpm run build',
      'pnpm test',
      'pnpm run typecheck'
    ]) {
      expect(commands).toContain(command);
    }
  });

  it('lists exactly the developer-facing manifest commands and excludes maintainer scripts (FR-9, EC-2, EC-9, NFR-5)', () => {
    const commands = extractTableCommands(markdown);
    const { missing, unknown } = validateScripts(commands, manifestScripts, EXCLUDED_SCRIPTS);
    expect(missing).toEqual([]);
    expect(unknown).toEqual([]);
    expect(commands).toHaveLength(7);

    for (const excluded of EXCLUDED_SCRIPTS) {
      expect(markdown).not.toContain(excluded);
    }
  });

  it('omits Prydrive product version numbers (NFR-4)', () => {
    expect(markdown).not.toMatch(/\b\d+\.\d+\.\d+\b/);
  });
});

function buildContext(overrides: Partial<ReadmeContext> = {}): ReadmeContext {
  return {
    repoRoot,
    manifestScripts: {},
    excludedScripts: [],
    requiredHeadings: [],
    forbiddenTerms: [],
    requiredProviderNames: [],
    allowedFenceLanguages: ['bash'],
    maxLines: 250,
    today: '2026-12-06',
    exists: () => false,
    readFile: () => '',
    ...overrides
  };
}

describe('README — US-3 document constraints (T3)', () => {
  let markdown = '';
  let context: ReadmeContext;

  beforeAll(() => {
    markdown = readFileSync(readmePath, 'utf8');
    const manifest = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      scripts: Record<string, string>;
    };
    context = buildContext({
      manifestScripts: manifest.scripts,
      excludedScripts: EXCLUDED_SCRIPTS,
      requiredHeadings: REQUIRED_HEADINGS,
      forbiddenTerms: OUT_OF_SCOPE_TERMS,
      requiredProviderNames: ['OneDrive', 'MEGA', 'MediaFire'],
      today: new Date().toISOString().slice(0, 10),
      exists: (absolutePath: string) => existsSync(absolutePath),
      readFile: (absolutePath: string) => readFileSync(absolutePath, 'utf8')
    });
  });

  it('keeps every fenced block as a bash terminal block and contains no source declarations (FR-11)', () => {
    expect(detectSourceCode(markdown, context.allowedFenceLanguages)).toEqual([]);
  });

  it('contains no out-of-scope terminology or promotional/installer references (FR-14, FR-16, EC-3, EC-8, EC-9)', () => {
    expect(findForbiddenTerms(markdown, OUT_OF_SCOPE_TERMS)).toEqual([]);

    const links = extractLinks(markdown);
    const forbiddenTargets = links.filter((link) =>
      /shields\.io|\.exe$|\.msi$|\.dmg$|appimage/i.test(link.target)
    );
    expect(forbiddenTargets).toEqual([]);
  });

  it('keeps the document within the 250-line budget (NFR-7, EC-14)', () => {
    expect(splitLines(markdown).length).toBeLessThanOrEqual(250);
  });

  it('requires README maintenance in the project agent guidelines (FR-20)', () => {
    const agents = readFileSync(resolve(repoRoot, 'AGENTS.md'), 'utf8');
    expect(agents).toMatch(/README\.md/);
    expect(agents).toMatch(/Last updated/i);
    expect(agents).toMatch(/whenever[\s\S]{0,120}(behavior|behaviour|commands|provider)/i);
  });

  it('passes the full rule evaluation with zero violations (NFR-6)', () => {
    expect(evaluateReadme(markdown, context)).toEqual([]);
  });
});

describe('README rules — negative fixtures (T3)', () => {
  it('flags an unclosed fence and a non-bash fence language (FR-11)', () => {
    const unclosed = detectSourceCode('```bash\npnpm test', ['bash']);
    expect(unclosed.map((violation) => violation.rule)).toContain('unclosed-fence');

    const wrongLanguage = detectSourceCode('```ts\nconst value = 1;\n```', ['bash']);
    expect(wrongLanguage.map((violation) => violation.rule)).toContain('fence-language');
  });

  it('flags source declarations outside fenced blocks (FR-11)', () => {
    const violations = detectSourceCode('import { readFileSync } from fs', ['bash']);
    expect(violations.map((violation) => violation.rule)).toContain('source-code');
  });

  it('flags a broken relative link and a missing anchor (FR-15)', () => {
    const link = { text: 'Guide', target: 'missing.md', line: 1 };
    const broken = validateLinks([link], {
      repoRoot,
      exists: () => false,
      readFile: () => '',
      selfHeadings: []
    });
    expect(broken.map((violation) => violation.rule)).toContain('missing-target');

    const anchor = validateLinks([{ text: 'Jump', target: '#absent', line: 1 }], {
      repoRoot,
      exists: () => false,
      readFile: () => '',
      selfHeadings: [{ level: 2, text: 'Overview', slug: 'overview', line: 1 }]
    });
    expect(anchor.map((violation) => violation.rule)).toContain('missing-anchor');
  });

  it('detects emails, Google tokens, and assigned environment values (NFR-3)', () => {
    const violations = detectSecrets(
      'Contact user@example.com\nToken ya29.a0AfH6SMBexample\nGOOGLE_CLIENT_SECRET=abc123'
    );
    const rules = violations.map((violation) => violation.rule);
    expect(rules).toContain('secret-email');
    expect(rules).toContain('secret-google-token');
    expect(rules).toContain('secret-env-assignment');
  });

  it('flags out-of-scope terminology (FR-16)', () => {
    const violations = findForbiddenTerms('We support upload and rename.', ['upload', 'rename']);
    expect(violations).toHaveLength(2);
    expect(violations.every((violation) => violation.rule === 'forbidden-term')).toBe(true);
  });

  it('reports missing and unknown manifest scripts (FR-9)', () => {
    const result = validateScripts(['dev', 'bogus'], { dev: 'a', build: 'b', test: 'c' }, []);
    expect(result.missing).toEqual(['build', 'test']);
    expect(result.unknown).toEqual(['bogus']);
  });

  it('flags a developer section placed before Overview (NFR-1)', () => {
    const headings = extractHeadings('## Prerequisites\n\n## Overview\n\n## Supported providers\n');
    const violations = validateSectionOrder(headings);
    expect(violations.map((violation) => violation.rule)).toContain('section-order');
  });

  it('flags a document over the line budget, duplicate images, and missing sections (NFR-6, NFR-7)', () => {
    const longDocument = Array.from({ length: 251 }, (_, index) => `line ${index + 1}`).join('\n');
    const longViolations = evaluateReadme(longDocument, buildContext({ maxLines: 250 }));
    expect(longViolations.map((violation) => violation.rule)).toContain('line-budget');

    const images = '![one](resources/icon.png)\n![two](resources/icon.png)';
    const imageViolations = evaluateReadme(images, buildContext({ exists: () => true }));
    expect(imageViolations.map((violation) => violation.rule)).toContain('image-count');

    const headingViolations = evaluateReadme('## Overview', buildContext({ requiredHeadings: ['features'] }));
    expect(headingViolations.map((violation) => violation.rule)).toContain('missing-section');
  });

  it('flags missing, invalid, and future last-updated dates (FR-18, FR-19, EC-15, EC-16)', () => {
    expect(validateLastUpdatedDate('No date here', '2026-12-06').map((v) => v.rule)).toContain(
      'last-updated-missing'
    );
    expect(
      validateLastUpdatedDate('Last updated: 2026-02-30', '2026-12-06').map((v) => v.rule)
    ).toContain('last-updated-invalid');
    expect(
      validateLastUpdatedDate('Last updated: 2026-12-07', '2026-12-06').map((v) => v.rule)
    ).toContain('last-updated-future');
    expect(validateLastUpdatedDate('Last updated: 2026-12-06', '2026-12-06')).toEqual([]);
  });

  it('flags a duplicated or misplaced last-updated line (FR-18, EC-19)', () => {
    expect(
      validateLastUpdatedPlacement('Last updated: 2026-12-06\n\n## Documentation\n').map((v) => v.rule)
    ).toContain('last-updated-placement');
    expect(
      validateLastUpdatedPlacement(
        'Last updated: 2026-12-06\n\n## Documentation\n\nLast updated: 2026-12-06\n'
      ).map((v) => v.rule)
    ).toContain('last-updated-count');
    expect(
      validateLastUpdatedPlacement('## Documentation\n\nLast updated: 2026-12-06\n\n\n')
    ).toEqual([]);
  });

  it('flags an uncentered title or icon (FR-21, EC-18)', () => {
    expect(
      validateHeaderAlignment('# Prydrive\n\n![Prydrive application icon](resources/icon.png)').map(
        (v) => v.rule
      )
    ).toContain('header-title-alignment');
    expect(
      validateHeaderAlignment(
        '<h1 align="center">Prydrive</h1>\n\n<p><img src="resources/icon.png" alt="Prydrive application icon"></p>'
      ).map((v) => v.rule)
    ).toContain('header-icon-alignment');
    expect(
      validateHeaderAlignment(
        '<h1 align="center">Prydrive</h1>\n\n<p align="center"><img src="resources/icon.png" alt="Prydrive application icon"></p>'
      )
    ).toEqual([]);
  });

  it('flags missing upcoming provider names (FR-4, EC-17)', () => {
    const names = ['OneDrive', 'MEGA', 'MediaFire'];
    const missing = validateProviderSection(
      '## Supported providers\n\nGoogle Drive is the only available provider.',
      names
    );
    expect(missing.filter((v) => v.rule === 'provider-missing')).toHaveLength(3);

    const complete = validateProviderSection(
      '## Supported providers\n\nGoogle Drive is available. OneDrive, MEGA, and MediaFire are upcoming and not available.',
      names
    );
    expect(complete).toEqual([]);
  });
});
