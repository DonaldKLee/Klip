# Requirements: readme-requirements-refresh

Source: `docs/27-reliability-audit.md` section 7.

## Requirements

1. "What you need" names all three supported AI apps (Kiro CLI, Claude Code, Codex) with install + sign-in, not just Kiro, and says any one is enough.
2. The README says the first launch needs the internet to download Klip's tools once (~150 MB), then works offline for non-AI parts.
3. The README has an Updating section (re-run install or drag the new DMG; Fix it for reset permissions) and an Uninstalling section.
4. Troubleshooting covers: permissions lost after an update; a CLI installed via nvm/volta/mise not found; setup stuck needing the internet.
5. Facts stay in sync with the code — `docs-facts.test.ts` still passes.

## Status

Done. The install flow (`install.sh`, Way A/B) was already reasonable and is unchanged.
