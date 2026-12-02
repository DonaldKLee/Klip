/**
 * "Show me": the user asked where something is or how to get somewhere, so Klip answers by drawing
 * on the screen (doodle mode, D79) instead of listing steps. Display only: it needs no Remote control.
 * Pure: the words added to the agent's prompt.
 */

export const NEXT_STEP_TEXT = 'Next step: look at the screen again (observe_screen) and mark the next step of the route.'

/**
 * Teach, don't solve: for homework and coursework. Extends showPrompt so Klip marks the METHOD
 * and stops before the answer, so the user learns instead of copying. Pure.
 */
export function teachPrompt(topic: string): string {
  return `${showPrompt(topic)}

(This is the user's own work to learn from. Mark the METHOD only: number each step with a badge and put a short note beside it ("Take 6 from both sides"). Stop before the final answer. Put a note that says "Your turn" where the answer goes. Never write the answer, the final number or a finished sentence for them, even if asked in the same message.)`
}

export function showPrompt(request: string): string {
  return `${request}

(The user wants to be SHOWN, so answer by drawing on the screen, not with a list of steps. Call observe_screen (text only), then mark_screen with element ids from that look: a circle for one thing; numbered badges with arrows for a route, 1 then 2 then 3, only for steps you can see on this screen. If the next step is on another screen or page, mark only what you can see, say what to do next in one sentence, and tell the user to press Next or say "next" when they are ready. Then say in one or two short sentences what you marked. Do not click, type or scroll for them and do not offer to turn on Remote control unless they ask you to do it. If you can't find the element, say so and describe where it usually is. Never mark a password field.)`
}
