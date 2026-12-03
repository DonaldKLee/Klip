/**
 * Detect "updated, and macOS turned the permissions off" (stable-signing-and-permission-recovery,
 * audit 2.3). An ad-hoc-signed build keys its Accessibility and Screen Recording grants to the exact
 * binary hash, so every new build loses them silently: System Settings still lists Klip, but the probe
 * reads false. Pure: the caller stores the last run's version and permissions and passes them in here.
 */

export interface PermissionSnapshot {
  accessibility: boolean
  screenRecording: boolean
}

export interface RecoveryInput {
  /** The app version running now (app.getVersion()). */
  version: string
  /** The version that ran last, or null on a first run. */
  lastVersion: string | null
  /** The permissions right now. */
  now: PermissionSnapshot
  /** The permissions at the end of the last run, or null on a first run. */
  last: PermissionSnapshot | null
}

/**
 * True only when the version changed AND a permission that was granted last run is now off. A first
 * run (no lastVersion) never triggers it — the user simply hasn't granted anything yet — and a plain
 * restart (same version) doesn't either. The caller shows a one-click "Klip was updated, and macOS
 * turned off its permissions. [Fix it]" card and runs resetPermissions().
 */
export function permissionsLostOnUpdate(i: RecoveryInput): boolean {
  if (i.lastVersion === null || i.last === null) return false
  if (i.lastVersion === i.version) return false
  const lostAccessibility = i.last.accessibility && !i.now.accessibility
  const lostScreen = i.last.screenRecording && !i.now.screenRecording
  return lostAccessibility || lostScreen
}
