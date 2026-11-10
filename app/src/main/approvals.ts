/** Approval requests. Each expires after 60 seconds and an expiry counts as a denial. */

import type { ApprovalRequest } from '@shared/ipc'
import type { Action } from '@shared/protocol'

import { APPROVAL_TTL_MS } from '@shared/approval-ttl'
export { APPROVAL_TTL_MS }

export type ApprovalOutcome = 'approved' | 'declined' | 'expired' | 'cancelled'

interface Pending {
  request: ApprovalRequest
  resolve(outcome: ApprovalOutcome): void
  timer: NodeJS.Timeout
}

export class Approvals {
  private pending = new Map<string, Pending>()

  constructor(private onChange: () => void) {}

  get current(): ApprovalRequest | null {
    const first = this.pending.values().next()
    return first.done ? null : first.value.request
  }

  /** `preview` is the text a `type` action will type; it lives here until the card resolves. */
  request(id: string, action: Action, reason: string, preview: string | null = null, now = Date.now(), firm = false): Promise<ApprovalOutcome> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.finish(id, 'expired'), APPROVAL_TTL_MS)
      this.pending.set(id, { request: { id, action, reason, expiresAt: now + APPROVAL_TTL_MS, ...(preview === null ? {} : { preview }), ...(firm ? { firm: true } : {}) }, resolve, timer })
      this.onChange()
    })
  }

  resolve(id: string, approved: boolean): void {
    this.finish(id, approved ? 'approved' : 'declined')
  }

  cancelAll(): void {
    for (const id of [...this.pending.keys()]) this.finish(id, 'cancelled')
  }

  private finish(id: string, outcome: ApprovalOutcome): void {
    const p = this.pending.get(id)
    if (!p) return
    clearTimeout(p.timer)
    this.pending.delete(id)
    p.resolve(outcome)
    this.onChange()
  }
}
