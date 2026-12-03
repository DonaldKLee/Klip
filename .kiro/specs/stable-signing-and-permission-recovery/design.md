# Design: stable-signing-and-permission-recovery

## In-app recovery (done)

- `shared/permission-recovery.ts` `permissionsLostOnUpdate({ version, lastVersion, now, last })` — pure, property tested. Fires only when the version changed AND a permission granted last run is now off. A first run and a plain restart never fire.
- The controller runs `checkPermissionRecovery()` right after the first `recheckSetup()` (permissions known): reads `lastRunVersion`/`lastPermissions` from the store, and on a hit shows a `showBanner('Klip was updated', …, resetPermissions)` plus a Fix-it system message in the primary ghost's chat. Then it stores this run's version and permissions. `resetPermissions()` (tccutil reset + re-probe + walk both switches) already exists.

## Workflow signing (done, needs the owner's secret)

`release.yml` build step: when `MAC_CERT_P12` is set, decode it, import into a temporary keychain (`security create-keychain`/`import`/`set-key-partition-list`), and sign with `CSC_NAME = MAC_CERT_NAME`. When the secret is absent, keep `CSC_IDENTITY_AUTO_DISCOVERY=false` (ad-hoc), so the pipeline is unchanged until the owner adds the cert.

### Owner step (cannot be automated)

Create a self-signed code-signing cert once (Keychain Access → Certificate Assistant → Create a Certificate → Code Signing), export as `.p12`, and add `MAC_CERT_P12` (base64), `MAC_CERT_PASSWORD`, `MAC_CERT_NAME` as repo secrets. Grants then survive updates. Gatekeeper still shows Open Anyway on a fresh download (`install.sh` clears quarantine). The paid alternative (Apple Developer ID + notarization) also removes Open Anyway and is owner-provided.

## Not done here

- `hardenedRuntime`/entitlements/notarization (paid path) — owner decision.
- Mid-session permission loss (that is failure-explanations 4.2).
