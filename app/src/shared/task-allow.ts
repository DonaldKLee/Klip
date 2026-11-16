/**
 * Words for "allow for this task" (D81): the line on the approval card, and the short line on
 * the chip that stays while it is on. Built from the rule id and the app's name only.
 */

/** "Don't ask again in Slack during this task." for the card. */
export function allowPhrase(rule: string, app: string): string {
  switch (rule) {
    case 'type_newline':
      return `Don’t ask again before typing a line that ends in Return in ${app} during this task.`
    case 'risky_keys':
      return `Don’t ask again before pressing Return in ${app} during this task.`
    case 'unknown_target':
      return `Don’t ask again for clicks Klip can’t read in ${app} during this task.`
    default:
      return `Don’t ask again in ${app} during this task.`
  }
}

/** "Not asking in Slack" for the chip. */
export function allowChip(rule: string, app: string): string {
  switch (rule) {
    case 'type_newline':
      return `Not asking before lines that end in Return in ${app}`
    case 'risky_keys':
      return `Not asking before Return in ${app}`
    case 'unknown_target':
      return `Not asking for unreadable clicks in ${app}`
    default:
      return `Not asking in ${app}`
  }
}

/** A key from the renderer's "Ask again", checked before it is used: `rule|bundle.id`. */
export function isAllowKey(key: unknown): key is string {
  return typeof key === 'string' && key.length <= 200 && /^[a-z_]+\|[A-Za-z0-9.\-]+$/.test(key)
}
