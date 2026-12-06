import { resolve } from 'path';

export interface Heading {
  level: number;
  text: string;
  slug: string;
  line: number;
}

export interface MarkdownLink {
  text: string;
  target: string;
  line: number;
}

export interface FenceBlock {
  info: string;
  content: string;
  startLine: number;
}

export interface RuleViolation {
  rule: string;
  message: string;
  line?: number;
}

export interface LinkContext {
  repoRoot: string;
  exists: (absolutePath: string) => boolean;
  readFile: (absolutePath: string) => string;
  selfHeadings?: Heading[];
}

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

const DEVELOPER_SECTIONS = [
  'prerequisites',
  'google-oauth-setup',
  'getting-started',
  'scripts'
];

export function splitLines(markdown: string): string[] {
  return markdown.split(/\r?\n/);
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[`*_~]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

export function extractHeadings(markdown: string): Heading[] {
  const headings: Heading[] = [];
  splitLines(markdown).forEach((line, index) => {
    const match = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (!match) {
      return;
    }
    const text = match[2].trim();
    headings.push({
      level: match[1].length,
      text,
      slug: slugifyHeading(text),
      line: index + 1
    });
  });
  return headings;
}

function extractLinksWithPrefix(markdown: string, prefix: '!' | ''): MarkdownLink[] {
  const links: MarkdownLink[] = [];
  const pattern = /(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

  splitLines(markdown).forEach((line, index) => {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line)) !== null) {
      if (match[1] !== prefix) {
        continue;
      }
      links.push({
        text: match[2],
        target: match[3],
        line: index + 1
      });
    }
  });

  return links;
}

export function extractLinks(markdown: string): MarkdownLink[] {
  return extractLinksWithPrefix(markdown, '');
}

export function extractImages(markdown: string): MarkdownLink[] {
  const images = extractLinksWithPrefix(markdown, '!');
  const htmlImage = /<img\b[^>]*>/gi;

  splitLines(markdown).forEach((line, index) => {
    const matches = line.match(htmlImage);
    if (!matches) {
      return;
    }

    for (const tag of matches) {
      const src = /\bsrc="([^"]+)"/i.exec(tag);
      if (!src) {
        continue;
      }
      const alt = /\balt="([^"]*)"/i.exec(tag);
      images.push({ text: alt ? alt[1] : '', target: src[1], line: index + 1 });
    }
  });

  return images;
}

export function extractFencedBlocks(markdown: string): FenceBlock[] {
  const blocks: FenceBlock[] = [];
  const lines = splitLines(markdown);
  let current: FenceBlock | null = null;

  lines.forEach((line, index) => {
    if (line.startsWith('```')) {
      if (current === null) {
        current = {
          info: line.slice(3).trim(),
          content: '',
          startLine: index + 1
        };
      } else {
        blocks.push(current);
        current = null;
      }
      return;
    }

    if (current !== null) {
      current.content = current.content.length === 0 ? line : `${current.content}\n${line}`;
    }
  });

  if (current !== null) {
    blocks.push(current);
  }

  return blocks;
}

function normalizeScriptCommand(raw: string): string {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 0 || parts[0] !== 'pnpm') {
    return raw.trim();
  }
  if (parts[1] === 'run') {
    return parts[2] ?? '';
  }
  return parts[1] ?? '';
}

export function extractTableCommands(markdown: string): string[] {
  const commands: string[] = [];

  splitLines(markdown).forEach((line) => {
    const match = /^\|\s*`([^`]+)`\s*\|/.exec(line);
    if (!match) {
      return;
    }
    const command = normalizeScriptCommand(match[1]);
    if (command.length > 0) {
      commands.push(command);
    }
  });

  return commands;
}

export function validateScripts(
  commands: string[],
  manifestScripts: Record<string, string>,
  excludedScripts: string[]
): { missing: string[]; unknown: string[] } {
  const documented = new Set(
    commands.map((command) => command.trim()).filter((command) => command.length > 0 && command !== 'install')
  );
  const allowed = Object.keys(manifestScripts).filter(
    (script) => !excludedScripts.includes(script)
  );

  return {
    missing: allowed.filter((script) => !documented.has(script)),
    unknown: [...documented].filter((script) => !allowed.includes(script))
  };
}

const SECRET_PATTERNS: Array<{ rule: string; pattern: RegExp; message: string }> = [
  {
    rule: 'secret-email',
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
    message: 'Email address found'
  },
  {
    rule: 'secret-private-key',
    pattern: /-----BEGIN [A-Z ]+PRIVATE KEY-----/,
    message: 'Private key block found'
  },
  {
    rule: 'secret-google-token',
    pattern: /\bya29\.[A-Za-z0-9._-]+/,
    message: 'Google access token found'
  },
  {
    rule: 'secret-google-api-key',
    pattern: /\bAIza[0-9A-Za-z_-]{20,}/,
    message: 'Google API key found'
  },
  {
    rule: 'secret-env-assignment',
    pattern: /GOOGLE_CLIENT_(ID|SECRET)\s*=\s*\S+/,
    message: 'Environment variable assignment with a value found'
  },
  {
    rule: 'secret-windows-path',
    pattern: /[A-Za-z]:\\/,
    message: 'Absolute Windows path found'
  },
  {
    rule: 'secret-unix-path',
    pattern: /(^|\s)\/(Users|home)\//,
    message: 'Absolute user path found'
  },
  {
    rule: 'secret-long-token',
    pattern: /\b[A-Za-z0-9_-]{40,}\b/,
    message: 'Opaque token-like value found'
  }
];

export function detectSecrets(markdown: string): RuleViolation[] {
  const violations: RuleViolation[] = [];

  splitLines(markdown).forEach((line, index) => {
    for (const { rule, pattern, message } of SECRET_PATTERNS) {
      if (pattern.test(line)) {
        violations.push({ rule, message, line: index + 1 });
      }
    }
  });

  return violations;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findForbiddenTerms(markdown: string, terms: string[]): RuleViolation[] {
  const violations: RuleViolation[] = [];

  splitLines(markdown).forEach((line, index) => {
    for (const term of terms) {
      const pattern = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i');
      if (pattern.test(line)) {
        violations.push({
          rule: 'forbidden-term',
          message: `Forbidden term "${term}" found`,
          line: index + 1
        });
      }
    }
  });

  return violations;
}

export function validateSectionOrder(headings: Heading[]): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const indexOf = (slug: string): number =>
    headings.findIndex((heading) => heading.slug === slug);

  const overview = indexOf('overview');
  const providers = indexOf('supported-providers');

  for (const developer of DEVELOPER_SECTIONS) {
    const developerIndex = indexOf(developer);
    if (developerIndex === -1) {
      continue;
    }
    if (overview === -1 || overview > developerIndex) {
      violations.push({
        rule: 'section-order',
        message: `Overview must precede the "${developer}" section`,
        line: headings[developerIndex].line
      });
    }
    if (providers === -1 || providers > developerIndex) {
      violations.push({
        rule: 'section-order',
        message: `Supported providers must precede the "${developer}" section`,
        line: headings[developerIndex].line
      });
    }
  }

  return violations;
}

export function sectionBody(markdown: string, slug: string): string {
  const lines = splitLines(markdown);
  const start = lines.findIndex((line) => {
    const match = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    return match !== null && slugifyHeading(match[2].trim()) === slug;
  });

  if (start === -1) {
    return '';
  }

  const body: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^#{1,6}\s+/.test(lines[index])) {
      break;
    }
    body.push(lines[index]);
  }

  return body.join('\n').trim();
}

export function validateLinks(links: MarkdownLink[], context: LinkContext): RuleViolation[] {
  const violations: RuleViolation[] = [];

  for (const link of links) {
    const target = link.target.trim();
    if (/^(https?:|mailto:)/i.test(target)) {
      continue;
    }

    if (target.startsWith('#')) {
      const anchor = target.slice(1);
      const slugs = (context.selfHeadings ?? []).map((heading) => heading.slug);
      if (!slugs.includes(anchor)) {
        violations.push({
          rule: 'missing-anchor',
          message: `Anchor "${target}" does not match any heading`,
          line: link.line
        });
      }
      continue;
    }

    const [pathPart, anchor] = target.split('#');
    const absolutePath = resolve(context.repoRoot, pathPart);

    if (!context.exists(absolutePath)) {
      violations.push({
        rule: 'missing-target',
        message: `Link target "${target}" does not exist`,
        line: link.line
      });
      continue;
    }

    if (anchor) {
      const fileHeadings = extractHeadings(context.readFile(absolutePath));
      if (!fileHeadings.some((heading) => heading.slug === anchor)) {
        violations.push({
          rule: 'missing-anchor',
          message: `Anchor "#${anchor}" does not exist in "${pathPart}"`,
          line: link.line
        });
      }
    }
  }

  return violations;
}

const SOURCE_DECLARATION = /^\s*(import|export|const|let|function|class|interface|type)\s/;

export function detectSourceCode(
  markdown: string,
  allowedFenceLanguages: string[]
): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const lines = splitLines(markdown);
  let openFence: { info: string; line: number } | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (line.startsWith('```')) {
      if (openFence === null) {
        const info = line.slice(3).trim();
        if (!allowedFenceLanguages.includes(info)) {
          violations.push({
            rule: 'fence-language',
            message: `Fenced block must use one of: ${allowedFenceLanguages.join(', ')}`,
            line: index + 1
          });
        }
        openFence = { info, line: index + 1 };
      } else {
        openFence = null;
      }
      continue;
    }

    if (openFence === null && SOURCE_DECLARATION.test(line)) {
      violations.push({
        rule: 'source-code',
        message: 'Source-code declaration outside a terminal block',
        line: index + 1
      });
    }
  }

  if (openFence !== null) {
    const unclosed = openFence as { info: string; line: number };
    violations.push({
      rule: 'unclosed-fence',
      message: 'Fenced block is not closed',
      line: unclosed.line
    });
  }

  return violations;
}

export function extractLastUpdated(markdown: string): string | null {
  const match = /^Last updated:\s*(\d{4}-\d{2}-\d{2})\s*$/m.exec(markdown);
  return match ? match[1] : null;
}

export function validateLastUpdatedDate(markdown: string, today: string): RuleViolation[] {
  const value = extractLastUpdated(markdown);

  if (value === null) {
    return [
      {
        rule: 'last-updated-missing',
        message: 'A "Last updated: YYYY-MM-DD" line is required'
      }
    ];
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const roundTrips =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  if (!roundTrips) {
    return [
      {
        rule: 'last-updated-invalid',
        message: `"${value}" is not a valid calendar date`
      }
    ];
  }

  if (value > today) {
    return [
      {
        rule: 'last-updated-future',
        message: `"${value}" is later than the current date`
      }
    ];
  }

  return [];
}

export function validateLastUpdatedPlacement(markdown: string): RuleViolation[] {
  const lines = splitLines(markdown);
  const datePattern = /^Last updated:\s*\d{4}-\d{2}-\d{2}\s*$/i;
  const violations: RuleViolation[] = [];
  const dateLines = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => datePattern.test(line));

  if (dateLines.length !== 1) {
    violations.push({
      rule: 'last-updated-count',
      message: `Expected exactly one last-updated line, found ${dateLines.length}`
    });
  }

  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  const finalLine = nonEmpty[nonEmpty.length - 1] ?? '';

  if (!datePattern.test(finalLine)) {
    violations.push({
      rule: 'last-updated-placement',
      message: 'The last-updated line must be the final non-empty line'
    });
  }

  return violations;
}

export function validateHeaderAlignment(markdown: string): RuleViolation[] {
  const violations: RuleViolation[] = [];

  if (!/^<h1 align="center">Prydrive<\/h1>\s*$/m.test(markdown)) {
    violations.push({
      rule: 'header-title-alignment',
      message: 'The Prydrive title must be a centered h1'
    });
  }

  if (
    !/<p align="center">\s*<img\b[^>]*\bsrc="resources\/icon\.png"[^>]*>\s*<\/p>/i.test(
      markdown
    )
  ) {
    violations.push({
      rule: 'header-icon-alignment',
      message: 'The repository icon must be inside a centered paragraph'
    });
  }

  return violations;
}

export function validateProviderSection(
  markdown: string,
  requiredNames: string[]
): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const body = sectionBody(markdown, 'supported-providers');

  for (const name of requiredNames) {
    if (!new RegExp(`\\b${name}\\b`, 'i').test(body)) {
      violations.push({
        rule: 'provider-missing',
        message: `Upcoming provider "${name}" is not mentioned`
      });
    }
  }

  if (!/not (yet )?available|upcoming/i.test(body)) {
    violations.push({
      rule: 'provider-status',
      message: 'Upcoming providers are not described as unavailable'
    });
  }

  return violations;
}

export function evaluateReadme(markdown: string, context: ReadmeContext): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const headings = extractHeadings(markdown);
  const slugs = new Set(headings.map((heading) => heading.slug));

  for (const required of context.requiredHeadings) {
    if (!slugs.has(required)) {
      violations.push({
        rule: 'missing-section',
        message: `Required section "${required}" is missing`
      });
    }
  }

  violations.push(...validateSectionOrder(headings));
  violations.push(...detectSourceCode(markdown, context.allowedFenceLanguages));

  const images = extractImages(markdown);
  if (images.length !== 1) {
    violations.push({
      rule: 'image-count',
      message: `Expected exactly one image, found ${images.length}`
    });
  } else if (
    !/^https?:\/\//i.test(images[0].target) &&
    !context.exists(resolve(context.repoRoot, images[0].target))
  ) {
    violations.push({
      rule: 'missing-image',
      message: `Image target "${images[0].target}" does not exist`,
      line: images[0].line
    });
  }

  violations.push(
    ...validateLinks(extractLinks(markdown), {
      repoRoot: context.repoRoot,
      exists: context.exists,
      readFile: context.readFile,
      selfHeadings: headings
    })
  );

  violations.push(...detectSecrets(markdown));
  violations.push(...findForbiddenTerms(markdown, context.forbiddenTerms));
  violations.push(...validateLastUpdatedDate(markdown, context.today));
  violations.push(...validateLastUpdatedPlacement(markdown));
  violations.push(...validateHeaderAlignment(markdown));
  violations.push(...validateProviderSection(markdown, context.requiredProviderNames));

  const commands = extractTableCommands(markdown);
  const parity = validateScripts(commands, context.manifestScripts, context.excludedScripts);
  for (const missing of parity.missing) {
    violations.push({
      rule: 'script-missing',
      message: `Developer-facing script "${missing}" is not documented`
    });
  }
  for (const unknown of parity.unknown) {
    violations.push({
      rule: 'script-unknown',
      message: `Documented script "${unknown}" is not a developer-facing manifest command`
    });
  }

  if (splitLines(markdown).length > context.maxLines) {
    violations.push({
      rule: 'line-budget',
      message: `Document exceeds the ${context.maxLines}-line budget`
    });
  }

  return violations;
}
