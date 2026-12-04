# Tasks: stable-signing-and-permission-recovery

- [x] 1. Pure `shared/permission-recovery.ts permissionsLostOnUpdate()` + property tests.
- [x] 2. Controller `checkPermissionRecovery()` after the first probe: Fix-it banner + chat card, store `lastRunVersion`/`lastPermissions`.
- [x] 3. `release.yml`: import a cert from `MAC_CERT_P12`/`MAC_CERT_PASSWORD`/`MAC_CERT_NAME` into a temp keychain and sign with `CSC_NAME`; fall back to ad-hoc when the secret is absent.
- [x] 3a. (audit #2 B2) Remove `"identity": "-"` from `package.json` — it overrode `CSC_NAME`, so every build stayed ad-hoc. Pass `-c.mac.identity` on the command line instead (`$MAC_CERT_NAME` with a cert, `-` without, and `-` in the `dist` script).
- [x] 3b. (audit #2 B3) Save `lastPermissions` whenever they change (`permissionsChanged` → `rememberPermissions`), not only at launch, so a first-session grant is recorded and the next update's loss is detected. Test: a grant mid-run persists.
- [ ] 4. **Owner**: generate the self-signed cert and add the three repo secrets (only the owner can). Then grants survive updates.
- [ ] 5. (optional, owner) Paid Apple Developer ID + notarization (`hardenedRuntime`, entitlements) to also remove Open Anyway.

## Done when

After an update that drops permissions, Klip shows the Fix-it card (done now). Once the owner adds a stable cert (task 4), grants survive updates and the card stops appearing.
