# Requirements: stable-signing-and-permission-recovery

Source: `docs/27-reliability-audit.md` section 2.3.

## Problem

The build is ad-hoc signed (`"identity": "-"`), so macOS keys the Accessibility and Screen Recording grants to the exact binary hash. Every new build has a new hash, so after an update System Settings still lists Klip but the probe reads `false`, and the user has no idea why the ghost stopped working.

## Requirements

1. The signing certificate SHALL stay the same across builds, so grants survive updates. A free self-signed code-signing cert is enough (the designated requirement becomes certificate-based). Delivered via repo secrets; when absent, the build falls back to ad-hoc so the pipeline never breaks.
2. Klip SHALL detect "updated, and permissions were lost" and show a one-click Fix it, instead of waiting for the user to find the problem. It stores `lastRunVersion` and `lastPermissions`; on launch, if the version changed and a permission that was `true` is now `false`, it shows the card and runs `resetPermissions()`.

## Status

- Requirement 2 (in-app recovery) is implemented and tested.
- Requirement 1 (workflow cert path) is implemented conditionally: the release build imports a cert from `MAC_CERT_P12`/`MAC_CERT_PASSWORD`/`MAC_CERT_NAME` secrets into a temp keychain and signs with `CSC_NAME`, else ad-hoc. **The owner must generate the self-signed cert once and add the secrets** (an action only they can take). A paid Apple Developer ID + notarization is the stronger alternative, also owner-provided.
