# Contributing to S3ubject

Thanks for helping. S3ubject is a desktop client for S3-compatible storage, built with
[Tauri 2](https://v2.tauri.app/) (Rust) and React + TypeScript. This page covers how to
run it, where things live, and what a pull request needs.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Found a
security problem? Don't open an issue: see [SECURITY.md](SECURITY.md).

## Set up

You need:

- **Node.js 22** and **pnpm** (`corepack enable` gives you pnpm)
- **Rust** (stable, via [rustup](https://rustup.rs/))
- The **Tauri prerequisites** for your OS (Xcode Command Line Tools on macOS, WebView2 and
  the MSVC build tools on Windows, WebKitGTK and friends on Linux):
  <https://v2.tauri.app/start/prerequisites/>. On Linux the keychain support also needs
  `libdbus-1-dev`.

Then:

```bash
pnpm install
```

### Run the app

```bash
pnpm tauri dev
```

This starts Vite on port 1420 and opens the real desktop app with the Rust backend.

### Work on the UI in a browser

```bash
pnpm dev
```

Open <http://localhost:1420>. With no Tauri runtime present, dev builds load a fake backend
(`src/dev/mockBackend.ts`) that holds a small in-memory bucket tree, so you can work on
screens without a server. It is never included in release builds. Anything the mock does
not cover still needs a check in `pnpm tauri dev`.

### A local S3 server (MinIO)

To test against a real S3 API without a cloud account, start the MinIO in
`docker-compose.yml`:

```bash
docker compose up -d
```

If ports 9000 and 9001 are taken, pick others with `S3UBJECT_MINIO_PORT` and
`S3UBJECT_MINIO_CONSOLE_PORT`. The image is SILO (`pgsty/minio`), a maintained fork of MinIO, since
MinIO no longer publishes free images; `S3UBJECT_MINIO_IMAGE` picks another one.

In S3ubject, add a connection with provider **MinIO**, endpoint `http://localhost:9000`,
region `us-east-1`, access key `minioadmin` and secret key `minioadmin`. The MinIO console
is at <http://localhost:9001>. These are throwaway local values: never use
real keys in examples, issues or tests.

## Where things live

| Path | What |
|---|---|
| `src/components/*` | React UI, one folder per area (`explorer`, `connections`, `dialogs`, `settings`, `shell`, `usage`, `onboarding`, `brand`, `common`); `ui/` holds the shadcn/ui (Radix) primitives |
| `src/store` | Zustand stores (app state, usage) |
| `src/lib` | Helpers: S3 calls to the backend (`s3.ts`), providers and file types (`constants.ts`), formatting, errors, platform and toasts |
| `src/locales/en.json` | Every string the UI shows |
| `src/dev` | Dev-only code (the browser mock backend) |
| `src-tauri/src` | Rust backend: Tauri commands (`commands.rs`), OS keychain access (`credentials.rs`), app setup (`lib.rs`) |
| `design-system/s3ubject` | Design rules (`MASTER.md`), brand assets and their sources |

## Design rules

The design system is written down in
[`design-system/s3ubject/MASTER.md`](design-system/s3ubject/MASTER.md). Read it before
changing the UI; if your change and that file disagree, update one of them in the same pull
request. The short version:

- **Glass only on chrome.** Sidebar, toolbar, menus, dialogs and toasts may be translucent.
  The file list, tables and forms sit on an opaque surface so text stays readable.
- **No control pretends.** Anything without a working backend is hidden, or disabled with a
  reason. Never show a success that did not happen.
- **Keyboard first.** Every action is reachable from the keyboard; shortcuts use ⌘ on macOS
  and Ctrl elsewhere (`src/lib/platform.ts`).
- **RTL-ready.** Use logical properties only (`ms`/`me`/`ps`/`pe`/`start`/`end`,
  `text-start`), flip arrows and chevrons with `rtl:`, render keys, paths and endpoints with
  `dir="ltr"` and user-supplied names with `dir="auto"`.
- Use the color tokens in `src/index.css`, not raw hex values.

### UI text

All user-facing text goes in `src/locales/en.json` and is read with i18next (`t("…")`). Don't
hard-code strings in components. Keep the voice plain and short, as `MASTER.md` describes:
say "folder", not "prefix", and "keys", not "credentials".

## Keys and secrets

Access keys and secret keys are stored only in the OS keychain (macOS Keychain, Windows
Credential Manager, Secret Service on Linux) by the Rust backend. They must never reach
`localStorage`, other web storage, logs, or the frontend state beyond the form the user
types them into. A change that breaks this will not be merged.

## Before you open a pull request

Run these and make sure they finish clean, with no errors or warnings. CI runs the same
checks on every pull request.

```bash
pnpm lint
```

```bash
pnpm format:check
```

```bash
pnpm build
```

```bash
cargo fmt --all --check
```

```bash
cargo clippy --workspace --all-targets -- -D warnings
```

```bash
cargo test --workspace
```

With the MinIO above running, the core's integration tests run every S3 operation against
it (without the variable they are skipped):

```bash
S3UBJECT_TEST_ENDPOINT=http://localhost:9000 cargo test -p s3ubject-core --test minio
```

`cargo test` also rewrites `src/lib/bindings.ts` from the Rust commands. Commit it with
any command change; CI fails if it is out of date.

`pnpm format` and `cargo fmt --all` fix formatting for you.

The Rust code is a Cargo workspace: `crates/s3ubject-core` holds every S3 operation and
has no Tauri in it; `src-tauri` is the desktop app, a thin layer of commands over the core
plus the keychain.

Then:

- Keep the change focused: one fix or feature per pull request.
- Test it in the app (`pnpm tauri dev`), against MinIO or a real provider where it touches S3.
- Fill in the pull request template: what changed and how you tested it.

## Commit messages

Write a short subject in the imperative mood, without a trailing period, and add a body
when the reason isn't obvious:

```
Remember buckets opened by name
```

## License

S3ubject is licensed under the [Apache License 2.0](LICENSE). By contributing, you agree
that your contributions are licensed under the same terms.
