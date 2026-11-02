/** The icon for an approval mode. Only the user changes the mode, in Settings or a helper's profile. */
import type { ApprovalMode } from '@shared/policy'
import { BoltIcon, ShieldCheckIcon, ShieldIcon } from '../shared/icons'

const ICONS: Record<ApprovalMode, () => React.JSX.Element> = {
  ask_every: ShieldCheckIcon,
  ask_risky: ShieldIcon,
  run_free: BoltIcon,
}

export function ModeIcon({ mode }: { mode: ApprovalMode }) {
  const Icon = ICONS[mode]
  return <Icon />
}
