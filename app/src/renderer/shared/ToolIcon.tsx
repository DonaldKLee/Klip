import type { ToolId } from '@shared/tools'
import { BlueprintIcon, CrewIcon, CursorIcon, EyeIcon, TargetIcon, TimerIcon } from './icons'

/** One icon per tool, the same in the quick bar and the chat. */
export function ToolIcon({ id }: { id: ToolId }) {
  switch (id) {
    case 'remote':
      return <CursorIcon />
    case 'guide':
      return <TargetIcon />
    case 'glance':
      return <EyeIcon />
    case 'breakdown':
      return <BlueprintIcon />
    case 'study':
      return <TimerIcon />
    case 'crew':
      return <CrewIcon />
  }
}
