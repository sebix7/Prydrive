<h1 align="center">Prydrive</h1>

<p align="center"><img src="resources/icon.png" alt="Prydrive application icon"></p>

## Overview

Prydrive is a desktop application for managing Google Drive files and folders. It signs in with your own Google account, keeps your files in your Drive, and gives you a focused native window for browsing and downloading. Google Drive is the available storage provider, and more integrations are planned; see [Features](#features) for the full capability list.

## Features

- Sign in with Google through the system browser, restore the session silently on later launches, disconnect securely, and verify that Google actually granted Drive access (asking you to sign in again if the Drive permission was left unchecked).
- Browse Drive folders with breadcrumbs and a directory tree, with each item's size shown in its row at standard widths; start file uploads from the explorer actions menu or by dropping files onto the explorer, with collision-safe names, live progress in the shared transfer queue, cancel, retry, and clear-finished controls, and a notice when dropped folders are ignored.
- Read quota and folder telemetry from the status bar.
- Download files and download folders as ZIP archives through a sequential queue with progress, cancellation, retry (an accepted retry rejoins the end of the queue), and open-destination actions; review the session download history from the top bar, grouped as active, failed, cancelled, and completed, ordered by most recent activity with terminal timestamps, where Clear history removes only finished entries and the floating transfer widget disappears as soon as the queue empties.
- Choose the download destination; queued transfers are retargeted to the new folder.
- Download Google Workspace documents in exported formats.
- Inspect item details from the explorer.
- Switch between light and dark themes.
- Use the interface in English or Spanish.

## Supported providers

Google Drive is the only available storage provider. OneDrive, MEGA, and MediaFire are upcoming integrations and are not yet available.

## Architecture

Prydrive separates a privileged background process that communicates with Google Drive and writes files to disk from the interface process that renders the window. The two processes communicate only through a typed bridge, and the Google authentication token is encrypted with the operating system's protected storage.

## Prerequisites

- Node.js 20 LTS or newer.
- pnpm, using the version declared by the `packageManager` field in `package.json`.
- A Google Cloud project with the Google Drive API enabled.
- An OAuth client of type Desktop app.

## Google OAuth setup

Prydrive uses OAuth 2.0 with a local loopback redirect, so the client must be a Desktop app; a Web application client does not work with this flow.

1. Create or select a Google Cloud project.
2. Enable the Google Drive API for that project.
3. Configure the OAuth consent screen. Testing mode is sufficient for a small group of test users.
4. Create credentials, choose OAuth client ID, and select Desktop app.
5. Copy `.env.example` to `.env`.
6. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the values of the created client.
7. Keep `.env` out of version control: never commit it. Sign-in fails until both variables are set.

While the consent screen stays in Testing mode, Google may show an unverified-app notice; that notice is expected and does not indicate a configuration error.

On the consent screen, keep the Google Drive permission checked. If only email and profile access are granted, Prydrive rejects the sign-in and asks you to authorize again rather than keeping a session that cannot read your Drive.

## Getting started

```bash
pnpm install
pnpm run dev
```

```bash
pnpm run build
pnpm test
pnpm run typecheck
```

## Scripts

| Command | Purpose |
| :--- | :--- |
| `pnpm run dev` | Start the application with hot reload |
| `pnpm run build` | Compile and bundle the application for production |
| `pnpm test` | Run the automated test suite once |
| `pnpm run test:watch` | Run the test suite in watch mode |
| `pnpm run typecheck` | Type-check the main, preload, and renderer projects |
| `pnpm run typecheck:node` | Type-check the main and preload processes |
| `pnpm run typecheck:web` | Type-check the renderer process |

## Documentation

- [Architecture guide](AGENTS.md)
- [Project constitution](docs/constitution.md)
- [Specifications](specs/)
- [Changelog](CHANGELOG.md)

Last updated: 2026-12-20
