# Security policy

## Supported versions

S3ubject is in pre-release. Security fixes go into the latest 0.1.x release only.

| Version | Supported |
|---|---|
| 0.1.x (pre-release) | Yes |
| Older | No |

## Reporting a vulnerability

Please report security problems privately. **Do not open a public issue, discussion or pull
request** for them.

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Fill in the form. Only the maintainer can see it.

Please include:

- What the problem is and what an attacker could do with it.
- The S3ubject version and your operating system (and version).
- The S3 provider involved, if any (AWS S3, Cloudflare R2, MinIO, …).
- Steps to reproduce, or a proof of concept.
- Any logs or screenshots, **with access keys, secret keys, tokens and private bucket names
  removed**. Never send real keys: if a key was exposed while you tested, rotate it with
  your provider.

You'll get a reply on the report. Once a fix is released, the advisory is published and you
are credited, unless you'd rather not be.

## How S3ubject handles keys

- Access keys and secret keys are stored in the operating system's keychain (macOS Keychain,
  Windows Credential Manager, Secret Service on Linux), not in a file or in the app's web
  storage.
- Only the Rust backend reads keys from the keychain to sign S3 requests. The web frontend
  never stores them in `localStorage` or elsewhere.
- Requests go straight from your computer to the endpoint you configure. S3ubject has no
  server of its own and sends no telemetry.

A way to read stored keys from the frontend, from another app without the OS asking, or from
anything on disk is a vulnerability: please report it as above.
