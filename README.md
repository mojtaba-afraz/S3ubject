<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design-system/s3ubject/assets/logo-dark.png">
  <img src="design-system/s3ubject/assets/logo-light.png" alt="S3ubject" width="320">
</picture>

**A fast, open-source desktop client for S3-compatible storage.**

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3F8CFF)](LICENSE)
![Platforms: macOS, Windows, Linux](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-555)
![Status: early development](https://img.shields.io/badge/status-early%20development-E8890C)
![Built with Tauri 2](https://img.shields.io/badge/built%20with-Tauri%202-24C8DB)

[Features](#features) · [Build from source](#build-from-source) · [Roadmap](#roadmap) · [Contributing](#contributing)

</div>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/explorer-dark.png">
  <img src=".github/assets/explorer-light.png" alt="The S3ubject file explorer: buckets in the sidebar, a folder of images, and the details panel previewing the selected image">
</picture>

## Why S3ubject

- **One app for every provider.** AWS S3, Cloudflare R2, Backblaze B2, MinIO, DigitalOcean Spaces, Wasabi, or any other S3-compatible endpoint.
- **Your keys stay in your keychain.** Secret keys go to the operating system's keychain (macOS Keychain, Windows Credential Manager, Secret Service on Linux), never to a settings file, and never back to the interface.
- **Keyboard first.** A command palette, real shortcuts for every common action, and full keyboard navigation in the file list.
- **Small and native.** Built with Tauri and Rust, so it starts fast and uses the system's own window and, on macOS, its translucent materials.

## Features

> S3ubject is in early development. Everything below works today; what doesn't yet is listed as **Planned**.

**Browse.** Connections and their buckets in the sidebar, folders in a list or grid, sorting by name, size or date, search inside the current folder, and "Load more" for big folders. A details panel previews images and text files, shows the key, size, storage class and ETag, and copies a share link that is valid for one hour.

**Upload.** Drop files anywhere in the window or choose them. Before anything is sent, S3ubject asks the server which files already exist and lets you skip or replace each one. Failed files stay in the list to retry.

<img src=".github/assets/upload.png" alt="The upload dialog: two new images and one marked Already exists, with Skip and Replace" width="640">

**See what fills your storage.** The storage usage screen counts every bucket and breaks the space down by file type, top-level folder, extension and biggest files.

<img src=".github/assets/usage.png" alt="Storage usage: 502 MB across three buckets, split by file type" width="640">

**Get around fast.** Press <kbd>⌘</kbd> <kbd>K</kbd> (<kbd>Ctrl</kbd> <kbd>K</kbd> on Windows and Linux) for the command palette and <kbd>⌘</kbd> <kbd>/</kbd> for every shortcut.

<img src=".github/assets/palette.png" alt="The command palette over the file explorer" width="640">

**Also:** create buckets and folders, delete files with a confirmation that names them, test a connection before saving it, edit connections, open a bucket by name when your keys can't list buckets, and light, dark or system theme with four accent colors.

**Planned:** downloads to disk, multipart uploads with progress and cancel, deleting folders and many files at once, rename, move and copy, a virtual list for folders with very many files, a Persian interface with right-to-left layout, presets for more providers, and signed release builds.

## Providers

| Provider | Status |
|---|---|
| MinIO | Tested |
| AWS S3 | Should work |
| Cloudflare R2 | Should work |
| Backblaze B2 | Should work |
| DigitalOcean Spaces | Should work |
| Wasabi | Should work |
| Any other S3-compatible service | Should work with its endpoint and region |

Tried it with one of these? Please [open an issue](https://github.com/mojtaba-afraz/S3ubject/issues/new/choose) and say how it went.

## Install

There are no release builds yet; they come with the first release. Until then, build it from source.

## Build from source

You need [Node.js](https://nodejs.org) 22, [pnpm](https://pnpm.io), [Rust](https://rustup.rs) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system.

```bash
git clone https://github.com/mojtaba-afraz/S3ubject.git
cd S3ubject
pnpm install
pnpm tauri dev      # run the app in development
pnpm tauri build    # build an installer for your system
```

`pnpm dev` runs just the interface in a browser at <http://localhost:1420> with a fake backend, which is handy for working on screens. To try S3ubject against a real S3 API without a cloud account, run MinIO locally; [CONTRIBUTING.md](CONTRIBUTING.md#a-local-s3-server-minio) has the command and the settings to enter.

## Security

Access keys are stored only in the operating system's keychain. The Rust backend reads them when it signs a request; no command returns a secret to the interface, and the app sends nothing anywhere except to the storage endpoints you add. See [SECURITY.md](SECURITY.md) to report a vulnerability privately.

## Roadmap

1. **Foundations:** continuous integration, release builds for all three systems, a separate Rust core, typed errors, and integration tests against MinIO.
2. **Transfers:** streamed uploads and downloads, multipart, a transfer queue with progress, cancel and retry.
3. **File operations:** bulk and folder delete, rename, move and copy, metadata, faster search, and a virtual list.
4. **Persian and providers:** a full Persian interface with right-to-left layout, provider presets, simple and advanced modes, and the first release, v0.1.0.

## Contributing

Bug reports, provider test results and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the project layout, the design rules and the checks to run before a pull request. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

S3ubject is licensed under the [Apache License 2.0](LICENSE).

## Acknowledgements

Built with [Tauri](https://tauri.app), [React](https://react.dev), the [AWS SDK for Rust](https://github.com/awslabs/aws-sdk-rust), [shadcn/ui](https://ui.shadcn.com) on [Radix](https://www.radix-ui.com), [Lucide](https://lucide.dev) icons, and the [Inter](https://rsms.me/inter/), [Vazirmatn](https://github.com/rastikerdar/vazirmatn) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) fonts.
