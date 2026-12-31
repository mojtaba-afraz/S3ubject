## Summary

<!-- What does this change, and why? Link the issue it fixes, e.g. "Fixes #12". -->

## How it was tested

<!-- The OS, the provider (MinIO, AWS S3, …) and the steps you took. Screenshots for UI changes. -->

## Checks

- [ ] `pnpm exec tsc -b` passes
- [ ] `pnpm build` passes
- [ ] `cd src-tauri && cargo clippy` is clean (no warnings)
- [ ] New UI text is in `src/locales/en.json`, and the change follows `design-system/s3ubject/MASTER.md`
- [ ] No keys or secrets reach `localStorage`, logs or the frontend
