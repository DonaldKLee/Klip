/**
 * "Save this routine?" cards (docs/10-proactive-mode-lld.md, section 8.4). A queue like
 * Approvals: each card expires after 60 s (security rule 5), and an expiry is a no. Only
 * `resolve`, called from the panel, can set `auto`, and only when a step reaches outside
 * KiroGo; a proposal can never set it.
 */

import { randomUUID } from 'node:crypto'
import type { RecipeCardView } from '@shared/ipc'
import { costsTokens, describeRecipe, isExternal, type Proposal } from '@shared/recipes'
import { APPROVAL_TTL_MS, type ApprovalOutcome } from '../approvals'

interface Pending {
  view: RecipeCardView
  done(r: { outcome: ApprovalOutcome; auto: boolean }): void
  timer: ReturnType<typeof setTimeout>
}

export class RecipeCards {
  private pending = new Map<string, Pending>()

  constructor(private onChange: () => void) {}

  views(): RecipeCardView[] {
    return [...this.pending.values()].map((p) => p.view)
  }

  request(helperId: string, recipe: Proposal, now = Date.now()): Promise<{ outcome: ApprovalOutcome; auto: boolean }> {
    const steps = recipe.steps.flatMap((s) => (s.do === 'say' ? (s.choices ?? []).map((c) => c.then) : [s]))
    const view: RecipeCardView = {
      id: randomUUID(),
      helperId,
      recipe,
      lines: describeRecipe({ ...recipe, auto: false }),
      costsTokens: steps.some((s) => costsTokens(s)),
      hasExternal: steps.some((s) => isExternal(s)),
      expiresAt: now + APPROVAL_TTL_MS,
    }
    return new Promise((done) => {
      const timer = setTimeout(() => this.finish(view.id, 'expired', false), APPROVAL_TTL_MS)
      this.pending.set(view.id, { view, done, timer })
      this.onChange()
    })
  }

  resolve(id: unknown, approved: unknown, auto: unknown): void {
    if (typeof id !== 'string' || typeof approved !== 'boolean') return
    const p = this.pending.get(id)
    // "Do this without asking" exists only for steps outside KiroGo, and only on a yes.
    this.finish(id, approved ? 'approved' : 'declined', approved && auto === true && Boolean(p?.view.hasExternal))
  }

  cancelFor(helperId: string): void {
    for (const p of [...this.pending.values()]) if (p.view.helperId === helperId) this.finish(p.view.id, 'cancelled', false)
  }

  cancelAll(): void {
    for (const id of [...this.pending.keys()]) this.finish(id, 'cancelled', false)
  }

  private finish(id: string, outcome: ApprovalOutcome, auto: boolean): void {
    const p = this.pending.get(id)
    if (!p) return
    clearTimeout(p.timer)
    this.pending.delete(id)
    p.done({ outcome, auto })
    this.onChange()
  }
}
