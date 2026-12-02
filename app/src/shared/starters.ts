/**
 * Starter tasks that run as a look-only question about the screen (About my screen) instead of
 * filling the message box. Look-only is enforced by the policy engine, not by this text.
 */

export const EXPLAIN_ERROR_STARTER = 'Explain the error on my screen. What does it mean, and what should I do next?'

/** The prompt sent for it: one glance, a plain answer, the next step. */
// It asks for the error's own words first, and never presupposes one (error-nudge-names-the-error).
export const EXPLAIN_ERROR_QUESTION = 'Find the error message on my screen and quote its exact words first. Then say in plain words what it means and the one next step I should take. If you can’t read a specific error message, say you don’t see one. Don’t guess.'

export const isExplainErrorStarter = (text: string): boolean => text === EXPLAIN_ERROR_STARTER

/** Fill the form on screen with what Klip knows about you (About you). Submitting still asks (policy SEND_WORDS). */
export const FILL_FORM_STARTER = 'Fill in this application'

/**
 * The prompt for a form-fill task. `about` is the quoted About-you block (may be ''), which is the
 * only task where About you reaches the agent. Fill only clear matches; leave the rest blank; never guess.
 */
export function fillFormPrompt(about: string): string {
  return `Fill in the form on my screen.

${about || 'I have not saved any details in Klip.'}

Fill a field only when it clearly matches a detail above or something already on screen. Leave every other field empty, and never guess. When you're done, list the fields you left empty. Never enter passwords, card numbers or ID numbers. Do not submit: ask me first.`
}

export const isFillFormStarter = (text: string): boolean => text === FILL_FORM_STARTER
