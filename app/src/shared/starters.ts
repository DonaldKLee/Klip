/**
 * Starter tasks that run as a look-only question about the screen (About my screen) instead of
 * filling the message box. Look-only is enforced by the policy engine, not by this text.
 */

export const EXPLAIN_ERROR_STARTER = 'Explain the error on my screen. What does it mean, and what should I do next?'

/** The prompt sent for it: one glance, a plain answer, the next step. */
export const EXPLAIN_ERROR_QUESTION = 'There is an error on my screen. Say in plain words what it means and the one next step I should take. If there is no error in view, say so.'

export const isExplainErrorStarter = (text: string): boolean => text === EXPLAIN_ERROR_STARTER
