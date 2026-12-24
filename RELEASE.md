# Releasing Linen

## Prerequisites

- GitHub repository: `https://github.com/marsaariqi/linen`
- `GITHUB_TOKEN` automatically available in Actions (no setup needed)
- `package.json` version field and `src-tauri/tauri.conf.json` version field must match

## Release Process

### 1. Bump Version

Update the version in **all three** files:

```
package.json              → version: "0.3.0"
src-tauri/tauri.conf.json → version: "0.3.0"
src-tauri/Cargo.toml      → version = "0.3.0"
```

### 2. Update CHANGELOG.md

Add a new section for the release version describing changes.

### 3. Commit & Tag

```bash
git add package.json src-tauri/tauri.conf.json CHANGELOG.md
git commit -m "chore: bump to v0.2.0"
git tag v0.2.0
git push origin v0.2.0
```

### 4. GitHub Actions Builds

Pushing a tag matching `v*` triggers `.github/workflows/release.yml` which:

| Platform | Target | Output |
|----------|--------|--------|
| Ubuntu 22.04 | x86_64-unknown-linux-gnu | `.deb`, `.tar.gz` |
| Windows latest | x86_64-pc-windows-msvc | `.msi`, `.exe` |
| macOS latest | aarch64-apple-darwin | `.dmg` |

The workflow uses [tauri-action](https://github.com/tauri-apps/tauri-action) which:
- Builds the app for all platforms in parallel
- Creates a GitHub Release with the artifacts
- Attaches `.msi` (Windows), `.dmg` (macOS), `.deb` (Linux)

## Version & In-App Auto-Updater

Linen uses **`tauri-plugin-updater`** + **`tauri-plugin-process`** to download, cryptographically verify, install, and relaunch signed updates directly from GitHub Releases (`latest.json`).

### One-Time Signing Secret Setup (GitHub Actions)

1. The public key is committed in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`).
2. Add the matching private key as a GitHub Repository Secret under **Settings → Secrets and variables → Actions**:
   - `TAURI_SIGNING_PRIVATE_KEY`: full contents of your local `~/.tauri/linen.key` file
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: password if one was set (leave empty if none)
3. On every `v*` tag push, `tauri-apps/tauri-action` automatically signs the release artifacts and publishes `latest.json` alongside `.exe`, `.msi`, `.dmg`, and `.deb`.

If `latest.json` is unavailable (e.g. dev mode or an unsigned release), **Settings → Check for Updates** gracefully falls back to checking the GitHub Releases API and opening the release page manually.

## Manual Release (without CI)

```bash
# Build for current platform
npx tauri build

# Outputs are in src-tauri/target/release/bundle/
```

## Version Display

The app version shown in Settings comes from `package.json` (injected at build time via Vite `define`):

```ts
// src/types.ts
declare const __APP_VERSION__: string
```
