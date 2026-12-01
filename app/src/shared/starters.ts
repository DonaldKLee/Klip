/**
 * Starter tasks that run as a look-only question about the screen (About my screen) instead of
 * filling the message box. Look-only is enforced by the policy engine, not by this text.
 */

export const EXPLAIN_ERROR_STARTER = 'Explain the error on my screen. What does it mean, and what should I do next?'

/** The prompt sent for it: one glance, a plain answer, the next step. */
// It asks for the error's own words first, and never presupposes one (error-nudge-names-the-error).
export const EXPLAIN_ERROR_QUESTION = 'Find the error message on my screen and quote its exact words first. Then say in plain words what it means and the one next step I should take. If you can’t read a specific error message, say you don’t see one. Don’t guess.'

export const isExplainErrorStarter = (text: string): boolean => text === EXPLAIN_ERROR_STARTER
