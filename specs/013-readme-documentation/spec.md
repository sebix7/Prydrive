# Spec 013 — Repository README

Status: approved

## Context and Goal

The repository currently has no top-level `README.md`, so anyone arriving at the
project page (potential users, reviewers, or new contributors) has no concise
entry point describing what Prydrive is, what it can do, or how to run it.

The goal is to add a single English README that:
- explains the product to visitors in plain language;
- lets a developer prepare a local environment, including their own Google
  OAuth client, without exposing secrets;
- describes only the capability set that actually exists in the current
  application, plus the single supported provider and the upcoming providers
  already showcased by the application;
- contains no application source-code fragments (terminal command blocks are
  allowed);
- uses only the existing repository icon as visual content;
- contains nothing that the specification lists as out of scope.

## Users

- **Repository visitor / prospective user**: wants to understand the value of
  the application quickly and decide whether to try it.
- **Developer / contributor**: wants prerequisites, OAuth client setup, and the
  commands needed to install, run, test, and build the project.
- **Maintainer**: wants documentation limited to verified capabilities and
  existing artifacts, compliant with the constitution and free of secrets.

## User Stories

- US-1. As a repository visitor, I want a clear overview of Prydrive, its
  existing capabilities, its supported provider, and the providers planned for
  the future so that I can decide whether the application fits my needs.
- US-2. As a developer, I want accurate setup, OAuth client, and command
  instructions so that I can run and verify the project locally without
  guessing.
- US-3. As a maintainer, I want the README to contain no application code, no
  credentials, no broken links, no out-of-scope content, and no unverifiable
  claims, and I want the project guidelines to require keeping it current so
  that the document remains safe, compliant, and trustworthy.

## Definitions

- **Terminal command block**: a fenced block containing only shell commands and
  their output; it is an instruction, not application source code.
- **Implemented capability**: a behavior that exists in the current application
  and can be reproduced by a user; planned, partial, or removed behaviors are
  not implemented capabilities.
- **Existing repository icon**: the project logo image already tracked in the
  repository. No new image asset is created for this feature.
- **Upcoming provider**: a storage service the application already presents as
  coming soon in its interface, without a working integration. It must never be
  described as available.
- **Developer-facing command**: a command intended for local development,
  verification, or building, as opposed to maintainer automation that rewrites
  history, deletes local session data, or publishes releases.
- **First screen**: the first 40 lines of the README as rendered by GitHub in a
  1280 × 720 desktop viewport.
- **Centered header**: the product title and repository icon rendered
  horizontally centered through GitHub-supported alignment markup; it is
  presentational only and must never hide or replace the title or image.

## Functional Requirements

### Document identity and product overview

- **FR-1:** THE SYSTEM SHALL provide a top-level `README.md` at the repository
  root as the primary entry document.
- **FR-2:** WHEN a visitor opens the README, THE SYSTEM SHALL present a product
  summary of two to four sentences, written in plain language, identifying
  Prydrive as a desktop application for managing Google Drive files and
  folders.
- **FR-3:** THE SYSTEM SHALL list only implemented user-facing capabilities,
  one sentence each, covering exactly the following verified set:
  Google sign-in through the system browser, silent session restoration, and
  disconnect; Drive folder listing with breadcrumbs and a directory tree;
  quota and folder telemetry; file downloads and folder archive downloads with
  a sequential queue, progress, cancellation, retry, and open-destination
  action; configurable download destination with queued-transfer retargeting;
  Google Workspace document export on download; item details; light and dark
  themes; and English/Spanish interface language.
- **FR-4:** THE SYSTEM SHALL state that Google Drive is the only available
  storage provider and SHALL name OneDrive, MEGA, and MediaFire as upcoming
  integrations that are not yet available, matching the application's
  coming-soon showcase, without implying an existing multi-provider
  integration.
- **FR-5:** THE SYSTEM SHALL include a short architecture summary, written
  without code, that describes only the current implementation: a privileged
  background process that performs provider access and local file I/O, a user
  interface process, communication between them through a typed bridge, and
  the fact that the authentication token is stored encrypted by the operating
  system. The summary SHALL NOT claim abstractions or layers that are not
  implemented.
- **FR-6:** WHEN a developer prepares a local environment, THE SYSTEM SHALL
  document these prerequisites: Node.js 20 LTS or newer, the project package
  manager at the version declared by the project manifest, a Google Cloud
  project with the Drive API enabled, and a Desktop-type OAuth client.

### Developer onboarding

- **FR-7:** THE SYSTEM SHALL describe, at a conceptual level, how to create the
  Desktop OAuth client and populate the local environment file using the
  variable names defined by the repository template, and SHALL NOT include the
  client identifier value, the client secret, any token, or any private value.
- **FR-8:** THE SYSTEM SHALL provide terminal command blocks for dependency
  installation, development start, production build, automated tests, and type
  checking, using only commands defined by the project manifest.
- **FR-9:** THE SYSTEM SHALL include a reference table of every developer-facing
  command defined by the project manifest, with its purpose, and SHALL NOT list
  a command the manifest does not define. Commands that delete local session
  data or perform releases SHALL be excluded because they are maintainer
  automation, not developer onboarding.
- **FR-10:** THE SYSTEM SHALL link to the project governance and history
  documents that exist in the repository (architecture guide, constitution,
  specifications directory, and changelog). The README command table SHALL be
  the command reference for readers; commands mentioned in other documents but
  not defined by the manifest SHALL NOT be reproduced.

### Document constraints

- **FR-11:** THE SYSTEM SHALL NOT contain application source-code fragments;
  only prose, terminal command blocks, the single permitted icon image, and
  minimal presentational HTML used to center the title and icon are allowed.
- **FR-12:** THE SYSTEM SHALL use only the existing repository icon as an image
  and SHALL NOT reference screenshots, animations, or external images.
- **FR-13:** THE SYSTEM SHALL be written entirely in English.
- **FR-14:** WHEN the README would describe an artifact that does not exist in
  the repository (for example an installer link or a license file), THE SYSTEM
  SHALL omit it instead of inventing it or marking it as pending.
- **FR-15:** WHEN the README references a repository path or section anchor,
  THE SYSTEM SHALL reference a target that exists and resolves on GitHub and in
  a local Markdown preview.
- **FR-16:** THE SYSTEM SHALL NOT contain any content explicitly listed in the
  Out of Scope section of this specification, including aspirational
  capabilities, badges, translations, screenshots, licensing statements, and
  maintainer automation.
- **FR-17:** WHEN a capability, command, path, or artifact is described, THE
  SYSTEM SHALL describe it exactly as it exists in the current repository
  revision; no feature, integration, or workflow may be presented as available
  before it is implemented.
- **FR-18:** THE SYSTEM SHALL display a "Last updated" line as the final
  non-empty line of the README using an ISO 8601 calendar date in `YYYY-MM-DD`
  form.
- **FR-19:** WHEN any README content changes, THE SYSTEM SHALL update the
  last-updated date to the calendar date of that change in the same edit.
- **FR-20:** THE SYSTEM SHALL extend the project agent guidelines with an
  instruction requiring the README, including its last-updated date, to be
  updated whenever application behavior, commands, setup steps, or provider
  status changes.
- **FR-21:** WHEN the README is rendered, THE SYSTEM SHALL horizontally center
  the "Prydrive" title and the repository icon, using only GitHub-supported
  Markdown or HTML alignment markup and no scripts, styles, or external
  resources.

## Non-Functional Requirements

- **NFR-1:** Within the first screen, a visitor SHALL find the product title,
  the product summary, the supported provider statement, and a pointer to the
  capability list.
- **NFR-2:** The document SHALL render correctly as GitHub-flavored Markdown
  without scripts, JavaScript, external stylesheets, or embedded widgets;
  minimal presentational HTML for the centered header required by FR-21 is
  permitted.
- **NFR-3:** The document SHALL contain zero credentials, client identifiers,
  secrets, tokens, personal names, email addresses, or local filesystem paths.
  Environment variable names are permitted; environment values are not.
- **NFR-4:** The document SHALL not contain Prydrive product version numbers or
  transient metrics, except the required last-updated date; runtime and tool
  version requirements are permitted because they describe prerequisites.
- **NFR-5:** Every documented command SHALL match a command actually available
  in the project manifest.
- **NFR-6:** The document SHALL be verified by automated checks that run inside
  the existing test suite, using only the current test runner and no additional
  dependency, and that cover: file existence, required sections, fenced blocks
  restricted to terminal commands, exactly one image reference, a horizontally
  centered title and icon, absence of secret patterns and personal data,
  internal link validity, command-table parity with the manifest, out-of-scope
  content absence, the required upcoming provider names, a present and
  non-future ISO 8601 last-updated date placed as the final non-empty line, and
  the line budget.
- **NFR-7:** The README SHALL not exceed 250 lines, so it stays scannable and
  does not duplicate the governance documents.

## Edge Cases

- **EC-1:** If the repository icon is missing or moved, the README must omit the
  image rather than display a broken reference.
- **EC-2:** If a command is documented in the architecture guide but not defined
  in the project manifest, the README command table excludes it.
- **EC-3:** Because no license file exists in the repository, the README must
  omit licensing statements and must not link to a license file.
- **EC-4:** If the OAuth consent screen is in testing mode, the README must not
  promise an unverified-app-free experience; wording stays neutral.
- **EC-5:** Future providers are mentioned only as planned and never listed
  among available providers.
- **EC-6:** If operating-system-specific steps differ, the README uses
  cross-platform commands and avoids OS-specific paths.
- **EC-7:** If a feature is removed later, the README must be updated in the
  same change; a stale capability claim is a review defect.
- **EC-8:** If no public installer or download page exists, the README must not
  link to one.
- **EC-9:** Destructive or maintainer-only scripts (`clean:session`,
  `release*`) must not appear in the README, not even as warnings.
- **EC-10:** If the local environment file is missing, incomplete, or uses the
  wrong OAuth client type, the README must state the required client type, the
  required variable names, and that sign-in fails until both values are set,
  without exposing any value.
- **EC-11:** The README must instruct readers never to commit the local
  environment file, because it holds their own credentials.
- **EC-12:** The `specs/` directory contains drafts as well as approved specs;
  the README may link to the directory without claiming that every spec is
  approved or implemented.
- **EC-13:** The automated README checks must run through the existing test
  command already executed by continuous integration, requiring no change to CI
  workflow files.
- **EC-14:** If the README would exceed the line budget, content is trimmed
  rather than moved into new documentation files.
- **EC-15:** If the last-updated date is missing, not in `YYYY-MM-DD` form, or
  later than the current date, the automated checks fail.
- **EC-16:** If README content changes without updating the last-updated date,
  the change is incomplete and must be corrected in the same edit.
- **EC-17:** If an upcoming provider becomes available, the README moves it from
  the upcoming list to the available provider statement in the same change and
  never lists it in both places.
- **EC-18:** If a viewer ignores the alignment markup, the title and icon must
  remain legible as plain content; centering never hides, replaces, or
  duplicates the title or image.
- **EC-19:** If any content follows the last-updated line, the date is not at the
  document end and the automated checks fail; trailing blank lines are allowed.

## Out of Scope

- Screenshots, animated previews, demo videos, or newly created image assets.
- CI status, release, or technology badges.
- Licensing statements or creating a `LICENSE` file.
- Contributing guides, code of conduct, issue templates, or pull request
  templates.
- Spanish or any translated version of the README (English only).
- A project website, documentation site, or hosted API reference.
- Public installer links or store listings.
- Documenting capabilities that are not implemented: uploads, drag-and-drop
  import, grid view, rename, move, delete, or any file-management mutation.
- Documenting destructive or maintainer-only commands.
- Changes to application behavior, runtime configuration, product dependencies,
  or continuous integration workflows.
- New dependencies or configuration changes for documentation checks.
- Custom CSS, inline styles, scripts, or layout changes beyond centering the
  title and icon.
- Centering or realigning any other section or element, including the
  last-updated line.
- Automatic generation of the last-updated date from git history, file
  timestamps, or continuous integration.
- Rewriting governance documents beyond adding the README maintenance
  instruction required by this specification.

## Completion Criteria

- `README.md` exists at the repository root, is entirely in English, and places
  the product summary before any developer-only section.
- The capability list matches FR-3 and every listed capability can be
  reproduced in the current application.
- Provider wording is limited to Google Drive as available, with OneDrive,
  MEGA, and MediaFire named as upcoming and not available.
- The README displays a valid non-future ISO 8601 last-updated date as the final
  non-empty line, matching the date of the latest content change.
- The title and the existing icon are horizontally centered on GitHub without
  additional assets, scripts, or styles.
- The project agent guidelines contain the README maintenance instruction
  requiring the document and its date to be updated when relevant behavior
  changes.
- The architecture summary describes only implemented structure.
- All prerequisites and OAuth steps are present, with variable names only and
  no values.
- The command table contains only developer-facing manifest commands and
  excludes `clean:session` and `release*`.
- No out-of-scope content, source-code fragment, or additional image appears.
- Every link and anchor resolves; the only image is the existing icon.
- The README is at most 250 lines and passes the automated checks under the
  existing test command.
- The full test suite and type check pass.
- `specs/013-readme-documentation/` contains the approved spec, plan, and tasks,
  and `MEMORY.md` reflects the completion.

## Open Questions

- None at this time.

## Decisions / Clarifications (Changelog)

1. **README Language**:
   - *Question*: The request was written in Spanish; which language should the
     README use?
   - *Agreement*: English only.
   - *Why*: Constitution principle 6 requires 100% English technical
     documentation; a single reader-facing document avoids drift between
     translations.

2. **Meaning of "No Code Snippets"**:
   - *Question*: Does the restriction also exclude setup commands?
   - *Agreement*: Application source code is forbidden; fenced terminal command
     blocks (install, run, build, test, OAuth setup) are allowed.
   - *Why*: Commands are required for the developer onboarding story and are
     not reusable source code.

3. **Target Audience**:
   - *Question*: Should the README target end users or developers?
   - *Agreement*: Both, with product content first and a clearly separated
     developer section after it.
   - *Why*: The repository is visited by prospective users and by developers
     evaluating or contributing to the code, and one ordered document can serve
     both without duplication.

4. **Visual Content**:
   - *Question*: The repository has no screenshots; what should the README show?
   - *Agreement*: Only the existing repository icon; no screenshots and no
     placeholder images.
   - *Why*: Avoids broken references and invented assets; respects YAGNI until
     real captures are available.

5. **Additional Sections**:
   - *Question*: Which optional sections are required?
   - *Agreement*: Include Google OAuth setup steps, an architecture summary, a
     supported-providers statement, and a command reference table.
   - *Why*: These cover the real friction points for local setup and clarify
     what is implemented versus planned, while keeping the document compact.

6. **Capability Inventory (Audit Item 10/25)**:
   - *Question*: FR-3 listed uploads, grid/list views, rename, move, and delete,
     but none exist in the application.
   - *Agreement*: Document only the verified existing capabilities enumerated in
     FR-3; unimplemented file-management and grid-view features appear only in
     Out of Scope.
   - *Why*: The README must not advertise behavior the product cannot perform,
     and the spec's "implemented capability" definition must hold.

7. **Storage Provider Scope (Audit Item 11/26)**:
   - *Question*: Should the README describe a multi-provider architecture?
   - *Agreement*: Google Drive is the only available provider; future
     integrations are mentioned as planned, and no provider-abstraction layer is
     claimed as existing.
   - *Why*: The current implementation is Google-specific; documenting planned
     abstractions as current would misrepresent the architecture.

8. **Command Table Authority (Audit Item 12)**:
   - *Question*: Other documents mention commands the manifest does not define.
   - *Agreement*: The README lists only commands defined by the manifest; the
     README table is the reader-facing reference and does not reproduce
     undefined commands from other documents.
   - *Why*: Prevents invented or broken instructions and resolves the conflict
     with the linked architecture guide.

9. **Out-of-Scope Enforcement (Audit Item 13)**:
   - *Question*: Could the README absorb content listed as out of scope?
   - *Agreement*: The README must not contain anything listed in Out of Scope;
     automated checks assert this.
   - *Why*: Keeps the document focused and prevents scope creep.

10. **Destructive and Maintainer Scripts (Audit Item 17)**:
    - *Question*: Should session-cleaning and release scripts appear in the
      public command table?
    - *Agreement*: Exclude `clean:session` and `release*` entirely, even as
      warnings.
    - *Why*: These commands can delete local credentials or rewrite history;
      they are not part of developer onboarding.

11. **OAuth Misconfiguration and Credentials (Audit Items 18/29)**:
    - *Question*: How should the README handle setup failures and secrets?
    - *Agreement*: State the required Desktop client type and variable names,
      explain that sign-in fails until both values are configured, and instruct
      never to commit the local environment file. No value of any kind is
      included.
    - *Why*: Covers the common failure mode while satisfying the security
      principle and the user's requirement to expose no key.

12. **Documentation Checks and Tooling (Audit Items 27/28)**:
    - *Question*: How are README checks automated without violating stack and
      scope constraints?
    - *Agreement*: Implement them in the existing test suite with the current
      test runner, no new dependency, no CI workflow change, and a 250-line
      budget.
    - *Why*: Keeps constitution principle 3 intact, makes verification run in
      the existing CI test step, and preserves readability.

13. **Nonexistent Artifacts and License (Audit Item 14/EC-3)**:
    - *Question*: How to handle artifacts that do not exist, such as a license
      file?
    - *Agreement*: Omit them entirely; no "pending" labels and no licensing
      statements.
    - *Why*: The user requires the README to show nothing that does not exist,
      and licensing is out of scope.

14. **Measurable Verification (Audit Items 1-9/14-16/19-24)**:
    - *Question*: Several requirements used subjective wording or undefined
      thresholds.
    - *Agreement*: Define the first screen (40 rendered lines at 1280 × 720), a
      250-line budget, a 2-4 sentence summary, one-sentence capabilities,
      Node.js 20 LTS or newer, pnpm at the manifest-declared version, and
      deterministic link and content checks.
    - *Why*: Makes every requirement objectively verifiable in the plan and
      automated checks.

15. **Upcoming Provider Names (Change Request)**:
    - *Question*: The README never mentioned OneDrive, MEGA, or MediaFire, even
      though the application already shows them as coming soon.
    - *Agreement*: Name all three in the Supported providers section as upcoming
      integrations that are not available; Google Drive remains the only
      available provider.
    - *Why*: The README must reflect what the application communicates. Naming
      them as upcoming removes the gap without claiming an integration that does
      not exist.

16. **Last-Updated Date (Change Request)**:
    - *Question*: The README should show when it was last edited, but no date
      mechanism was specified.
    - *Agreement*: Display a manually maintained "Last updated" line near the
      top in ISO 8601 `YYYY-MM-DD` form, updated in the same edit as any content
      change.
    - *Why*: A static document cannot derive a reliable date without build
      tooling; a manual line requires no dependency and stays deterministic.
      Manual ISO was preferred over long-form wording for unambiguous parsing and
      checkability.

17. **README Maintenance Rule in Agent Guidelines (Change Request)**:
    - *Question*: Nothing required future contributors or agents to keep the
      README current.
    - *Agreement*: Add a numbered rule to "Rules for AI Agents" in the
      architecture guide requiring README updates, including the last-updated
      date, whenever behavior, commands, setup steps, or provider status change.
      Governance rewriting beyond this addition remains out of scope.
    - *Why*: Turns the documentation contract into an operating rule without
      restructuring the governance documents.

18. **Date vs. Transient-Metric Rule (Change Request Impact)**:
    - *Question*: NFR-4 previously banned transient metrics, which would forbid
      the requested date.
    - *Agreement*: Permit the last-updated date as the single exception and
      extend the automated checks to require a present, valid, non-future date
      plus the three upcoming provider names.
    - *Why*: Keeps the no-version/no-metrics intent while making the new
      requirement explicit and verifiable.

19. **Centered Header (Change Request)**:
    - *Question*: The title and icon should be horizontally centered, but
      GitHub-flavored Markdown has no native alignment syntax and the spec
      previously banned HTML.
    - *Agreement*: Center the title and icon with minimal GitHub-supported
      alignment markup (an `align="center"` heading and paragraph) and permit
      only that presentational HTML; scripts, styles, widgets, and JavaScript
      remain forbidden. Centering is presentational, so the title and icon stay
      legible if a viewer ignores it.
    - *Why*: GitHub's sanitizer accepts `align` but strips inline CSS and
      scripts; this is the only dependency-free way to center existing content
      without creating a new image asset.

20. **Last-Updated Date at Document End (Change Request)**:
    - *Question*: The date previously sat near the top; the request moves it to
      the end of the document.
    - *Agreement*: Keep the single `Last updated: YYYY-MM-DD` line but make it
      the final non-empty line; no duplicate date may remain near the top, and
      FR-19 still requires updating it in the same edit.
    - *Why*: Leaves the header focused on the title, icon, and summary and treats
      the date as a trailing document stamp, while preserving one deterministic,
      checkable value.
