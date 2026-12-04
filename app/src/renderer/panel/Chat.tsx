import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { AppSnapshot, ApprovalRequest, ChatMessage, NoteRef, SessionView } from '@shared/ipc'
import { formatBytes } from '@shared/notes'
import { isPracticeStarter } from '@shared/practice'
import { EXPLAIN_ERROR_QUESTION, isExplainErrorStarter } from '@shared/starters'
import { retryMessageId } from '@shared/retry'
import { extractRemoteOffer, offerLabel, offerMessageId } from '@shared/remote-offer'
import { shouldStick } from '@shared/scroll'
import { template } from '@shared/templates'
import { Ghost } from '../ghost/Ghost'
import { ApprovalPreview, previewKind } from '../shared/ApprovalPreview'
import { describeAction, formatAccelerator } from '../shared/describe'
import { AttachmentChips } from '../shared/AttachmentChips'
import { STUDY_SECONDS, type StudySeconds } from '@shared/study'
import { runOf } from '@shared/routine-run'
import { isLookMode, visibleTools, type ModeId } from '@shared/tools'
import { RoutineRun } from './RoutineRun'
import { ToolIcon } from '../shared/ToolIcon'
import { BoltIcon, CheckIcon, CloseIcon, CopyIcon, MicIcon, PaperclipIcon, PencilIcon, PlayIcon, PlusIcon, SendIcon, SpeakerIcon, StopIcon } from '../shared/icons'
import { useAttachments } from '../shared/useAttachments'
import { useAutoGrow } from '../shared/useAutoGrow'
import { useDictation, withTranscript } from '../shared/useDictation'
import { useCountdown } from '../shared/useSnapshot'
import { moodOf, useNow } from '../shared/useMood'
import { SentImage } from '../shared/SentImage'
import { showsSetup } from '@shared/setup-view'
import { ChatBar } from './ChatBar'
import { Markdown } from './Markdown'
import { RecipeCard } from './RecipeCard'
import { SetupSteps } from './SetupSteps'
import { PlanCard } from './PlanCard'
import { Receipt } from './Receipt'
import { WaitingBanner } from '../shared/WaitingBanner'
import { QuestionCard, answerPlaceholder } from '../shared/QuestionCard'
import { waitingElsewhere } from '@shared/waiting'
import { RemoteToggle, missingPermissions, remoteAndContinue, remoteOn } from '../shared/RemoteToggle'
import { announcement } from '@shared/announce'
import { loadDraft, saveDraft } from '../shared/useDraft'
import { helperWho, isOut } from '../shared/agent'
import { skillsFor, useSkillMenu } from '../shared/SkillMenu'
import { ActionRunForm, needsRunBox } from '../shared/ActionRunForm'

/** Examples for a helper without a template (or a Blank one). */
const EXAMPLES = template('errands')!.starters
/** For an agent with its own role and no template starters: nothing tied to one kind of job. */
const NEUTRAL_STARTERS = ['Ask about what’s on my screen', 'Explain this to me']

export function Chat({ snap, session, seen, onFinaleDone, onOpenHistory }: { snap: AppSnapshot | null; session: SessionView | null; seen: { sawSetup: boolean; finaleSeen: boolean }; onFinaleDone: () => void; onOpenHistory: (taskId: string) => void }) {
  if (!snap || !session) return <ChatSkeleton />
  // Setup, until it is done; then, once, the practice finale (D-first-run). A running task always gets the chat.
  const out = isOut(snap, snap.setup.selected, Date.now())
  if (!session.taskRunning && showsSetup(snap, seen, out)) return <SetupSteps snap={snap} out={out} onFinaleDone={onFinaleDone} />
  // Remount per ghost and per chat, so each keeps its own draft and scroll position.
  return <ChatReady key={`${session.id}:${session.chatId}`} snap={snap} session={session} onOpenHistory={onOpenHistory} />
}

const drafts = new Map<string, string>()

function ChatReady({ snap, session, onOpenHistory }: { snap: AppSnapshot; session: SessionView; onOpenHistory: (taskId: string) => void }) {
  const draftKey = `${session.id}:${session.chatId}`
  const [draft, setDraftState] = useState(() => drafts.get(draftKey) ?? loadDraft(draftKey))
  const setDraft = (v: string) => {
    drafts.set(draftKey, v)
    // Incognito runs (a routine's or an action's) never save a draft.
    saveDraft(draftKey, v, !runOf(snap.proactive.offRecord[session.id]))
    setDraftState(v)
    setSendError(null)
  }
  // What a screen reader hears: a finished reply or a new notice, never the stream.
  const prevMessages = useRef(session.messages)
  const [announce, setAnnounce] = useState('')
  useEffect(() => {
    const said = announcement(prevMessages.current, session.messages, session.name)
    prevMessages.current = session.messages
    if (said) setAnnounce(said)
  }, [session.messages, session.name])
  // Edit on a sent message fills the composer. If something is typed, ask before replacing it.
  const [replaceWith, setReplaceWith] = useState<string | null>(null)
  const lastUserId = [...session.messages].reverse().find((m) => m.role === 'user')?.id
  const lastGhostId = [...session.messages].reverse().find((m) => m.role === 'ghost')?.id
  const fillComposer = (text: string) => {
    setReplaceWith(null)
    setDraft(text)
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(text.length, text.length)
    })
  }
  const editMessage = (text: string) => (draft.trim() === '' ? fillComposer(text) : setReplaceWith(text))
  // Message rows are memoized, so what they call must keep its identity. These read the latest values through a ref.
  const latest = useRef({ editMessage, snap, session, onOpenHistory })
  latest.current = { editMessage, snap, session, onOpenHistory }
  const editStable = useCallback((text: string) => latest.current.editMessage(text), [])
  const remoteStable = useCallback(() => remoteAndContinue(latest.current.snap, latest.current.session), [])
  const historyStable = useCallback((taskId: string) => latest.current.onOpenHistory(taskId), [])
  const [sendError, setSendError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
  // The tool picked in the + menu (shared/tools.ts). Team up stays on; the others apply to the next message only.
  const [mode, setMode] = useState<ModeId | null>(null)
  const [studySeconds, setStudySeconds] = useState<StudySeconds>(30)
  const crew = mode === 'crew' && snap.labs.crew
  const breakdown = mode === 'breakdown'
  const att = useAttachments()
  const fileInput = useRef<HTMLInputElement>(null)
  const [dropping, setDropping] = useState(false)
  // Dictation appends to whatever was typed before the mic went on.
  const baseRef = useRef('')
  const dictation = useDictation((text) => {
    setDraft(withTranscript(baseRef.current, text))
    inputRef.current?.focus()
  })
  const shown = dictation.listening ? withTranscript(baseRef.current, dictation.event.text) : draft
  const toggleMic = () => {
    if (dictation.listening) return dictation.stop()
    baseRef.current = draft
    dictation.start()
  }
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const running = session.taskRunning
  const last = session.messages.at(-1)
  const busyDesktop = snap.desktopHolderId && snap.desktopHolderId !== session.id ? snap.sessions.find((s) => s.id === snap.desktopHolderId) : null

  // Follow new text only while the user is at the bottom. Scrolling up to reread must stick; a
  // message the user just sent always goes to the bottom. Only scroll events change `stuck`,
  // so content growing under a still list never counts as the user leaving.
  const stuck = useRef(true)
  const [unseen, setUnseen] = useState(false)
  const onListScroll = () => {
    const el = listRef.current
    if (!el) return
    stuck.current = shouldStick(el.scrollTop, el.clientHeight, el.scrollHeight)
    if (stuck.current) setUnseen(false)
  }
  const jumpToLatest = () => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    // An empty chat is the welcome screen: it reads from the top, so the agent and the question stay in view.
    if (session.messages.length === 0) {
      el.scrollTop = 0
      return
    }
    if (last?.role === 'user') stuck.current = true
    if (stuck.current) el.scrollTop = el.scrollHeight
    else setUnseen(true)
  }, [session.messages.length, last?.text, running])

  useEffect(() => {
    if (!running) setStopping(false)
  }, [running])

  // Grow the composer line by line, up to eight lines, then scroll inside it.
  const tall = useAutoGrow(inputRef, shown, 8)

  const send = async (text: string) => {
    const t = text.trim()
    // While it works, a message waits as its next step.
    if ((!t && att.files.length === 0 && !(breakdown && !running)) || sending) return
    // Looking needs macOS first. The text stays in the box for when the user comes back.
    const needs = !running && isLookMode(mode) ? missingPermissions(snap)[0] : undefined
    if (needs) {
      void window.kirogo.openPermissionSettings(needs)
      return
    }
    setSending(true)
    setSendError(null)
    let attachments: Awaited<ReturnType<typeof att.payload>> | undefined
    try {
      const looksOnly = !running && (mode === 'glance' || mode === 'study')
      attachments = att.files.length && !looksOnly ? await att.payload() : undefined
    } catch {
      att.setError('Couldn’t read one of the files. Remove it and try again.')
      setSending(false)
      return
    }
    try {
      const picked = running ? null : mode
      await window.kirogo.sendPrompt(session.id, t, {
        crew: crew && picked === 'crew',
        ...(picked === 'glance' ? { glance: true } : {}),
        ...(picked === 'breakdown' ? { breakdown: true } : {}),
        ...(picked === 'study' ? { study: studySeconds } : {}),
        ...(attachments ? { attachments } : {}),
      })
      if (mode !== 'crew') setMode(null)
      setDraft('')
      att.clear()
    } catch {
      // The draft and attachments stay, so the user can try again.
      setSendError('Couldn’t send that. Try again.')
    } finally {
      setSending(false)
    }
  }

  // Pasting a screenshot or a copied file attaches it; pasting text works as usual.
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.files)
    if (files.length === 0) return
    e.preventDefault()
    att.add(files)
  }
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDropping(false)
    // While an agent works it can't take files; say so rather than ignoring the drop.
    if (running) {
      if (e.dataTransfer.files.length > 0) setDropNote(true)
      return
    }
    att.add(e.dataTransfer.files)
  }
  const [dropNote, setDropNote] = useState(false)
  // The routine run whose screen was closed with Back to chat; the next run is a different one.
  const [closedRun, setClosedRun] = useState<string | null>(null)
  useEffect(() => {
    if (!dropNote) return
    const t = setTimeout(() => setDropNote(false), 4000)
    return () => clearTimeout(t)
  }, [dropNote])
  useEffect(() => {
    if (!running) setDropNote(false)
  }, [running])

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void send(draft)
  }

  // "/" first lists the agent's skills (D39). Only a plain message calls one: the other modes don't use skills.
  const skillList = skillsFor(snap, session)
  // "/" lists this agent's skills, then your approved routines, as in the quick bar. A routine that
  // asks nothing and can't send runs at once; the rest open their run box above the message box.
  const [runBox, setRunBox] = useState<string | null>(null)
  const slashRoutines = snap.actions.files.filter((f) => f.status === 'ready').map((f) => ({ id: f.id, name: f.name, line: f.line }))
  const runRoutine = async (id: string) => {
    const f = snap.actions.files.find((x) => x.id === id && x.status === 'ready')
    if (!f) return
    setSendError(null)
    if (needsRunBox(f)) return setRunBox(f.id)
    const r = await window.kirogo.runActionFile(f.id, {})
    if (!r.ok) setSendError(r.error)
  }
  const boxRoutine = runBox ? snap.actions.files.find((f) => f.id === runBox && f.status === 'ready') ?? null : null
  const skillMenu = useSkillMenu({ id: 'chat-skills', text: shown, setText: setDraft, inputRef, skills: skillList.skills, on: skillList.on, enabled: mode === null && !dictation.listening, actions: slashRoutines, onAction: (id) => void runRoutine(id) })

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (skillMenu.onKeyDown(e)) return
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(draft)
    } else if (e.key === 'd' && e.metaKey) {
      e.preventDefault()
      toggleMic()
    } else if (e.key === 'Escape' && dictation.listening) {
      e.preventDefault()
      dictation.cancel()
    }
  }

  const stop = () => {
    setStopping(true)
    void window.kirogo.stop(session.id)
  }

  // Another agent is waiting for an answer: say so here, since only the selected agent's card is on screen.
  const waiting = waitingElsewhere(snap.sessions, session.id)
  const showWorking = running && !(last?.role === 'ghost' && last.streaming)
  const now = useNow()
  const retryId = retryMessageId(session.messages)
  const offerId = offerMessageId(session.messages)
  const tpl = template(session.template)
  // Errands examples only for an agent with no role of its own; a custom role gets neutral ones.
  const allStarters = tpl && tpl.starters.length > 0 ? tpl.starters : session.role.trim() !== '' ? NEUTRAL_STARTERS : EXAMPLES
  // The practice card already offers the practice task; listing it again under it reads as two different things.
  // A look-only template can never do the practice; an agent that only has Remote control off can (it turns it on).
  const onlyLooks = Boolean(tpl?.lookOnly)
  // Out of limit, the practice would fail: the out-of-limit note is the only prompt, and the practice starter goes too.
  const out = isOut(snap, session.backend ?? snap.setup.selected ?? null, now)
  const practiceCard = snap.setup.practice === 'offered' && !onlyLooks && !out
  const starters = practiceCard || out ? allStarters.filter((s) => !isPracticeStarter(s)) : allStarters

  // A routine's or an action's run is a new incognito chat of its own: it gets the whole screen, not a corner of the agent's chat.
  const run = runOf(snap.proactive.offRecord[session.id])
  if (run && closedRun !== run.id) {
    return (
      <RoutineRun
        run={run}
        kind={run.kind}
        paused={snap.paused}
        session={session}
        onClose={() => setClosedRun(run.id)}
        approval={session.approval ? <ApprovalCard approval={session.approval} session={session} who={helperWho(snap, session)} composerEmpty /> : null}
        offer={run.kind === 'glance' ? { text: offerLabel(session.lookOnly, missingPermissions(snap).length > 0), onAccept: () => remoteAndContinue(snap, session) } : undefined}
      />
    )
  }
  return (
    <div className="chat">
      <ChatBar session={session} />
      {/* One polite announcement per finished reply or notice; the list itself is not live. */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announce}</div>
      <div ref={listRef} className="chat__list" onScroll={onListScroll}>
        {session.messages.length === 0 ? (
          <div className="empty">
            <Ghost look={session.look} status={session.ghost.status} costume={session.costume} hair={session.hair} size={64} float mood={moodOf(snap, session, now)} />
            <h2 className="empty__title">What should {session.name} do?</h2>
            <p className="empty__text">
              {tpl?.asksFor ? `${session.name} works best when it knows ${tpl.asksFor}. Say so in your first message.` : onlyLooks ? `${session.name} only looks at the screen.` : session.lookOnly ? `${session.name} looks and points until you let it use your mouse and keyboard.` : 'Ask a question, or give it a task in your apps.'}
            </p>
            {practiceCard && <PracticeRow />}
            {/* An agent with no template of its own: show what Klip can do, each a click from trying it. */}
            {allStarters === EXAMPLES ? (
              <CanDo
                session={session}
                onMode={(m) => {
                  setMode(m)
                  inputRef.current?.focus()
                }}
                onExample={(text) => {
                  setDraft(text)
                  inputRef.current?.focus()
                }}
              />
            ) : (
            <ul className="examples" aria-label="Example tasks">
              {starters.map((ex) => (
                <li key={ex}>
                  <button type="button" className="examples__item" onClick={() => (isPracticeStarter(ex) ? void window.kirogo.startPractice() : isExplainErrorStarter(ex) ? void window.kirogo.sendPrompt(session.id, EXPLAIN_ERROR_QUESTION, { glance: true }) : setDraft(ex))}>
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
            )}
          </div>
        ) : (
          session.messages.map((m, i) => {
            const prev = session.messages[i - 1]
            return (
              <MessageRow
                key={m.id}
                m={m}
                firstOfRun={m.role === 'ghost' && prev?.role !== 'ghost'}
                sessionId={session.id}
                name={session.name}
                look={session.look}
                taskRunning={session.taskRunning}
                canRetry={m.id === retryId}
                isOffer={m.id === offerId}
                offerText={offerLabel(session.lookOnly, missingPermissions(snap).length > 0)}
                isLatestUser={m.id === lastUserId}
                isLatestReply={m.id === lastGhostId}
                reading={snap.voice.reading === m.id}
                onEdit={editStable}
                onRemote={remoteStable}
                onOpenHistory={historyStable}
              />
            )
          })
        )}
        {showWorking && (
          <div className="working" role="status">
            <Ghost look={session.look} status={session.ghost.status} costume={null} size={24} badge={false} />
            <span>{session.ghost.message}</span>
          </div>
        )}
        {running && session.plan && <PlanCard plan={session.plan} />}
        {running && session.steps.length > 0 && (
          <ol className="steplist" aria-label="What this agent has done">
            {session.stepsMore && <li className="steplist__more" aria-hidden="true">…</li>}
            {session.steps.map((st) => (
              <li key={st.id} className="steplist__step" data-state={st.state}>
                {st.text}
              </li>
            ))}
          </ol>
        )}
        {unseen && (
          <button type="button" className="chat__jump btn btn--secondary btn--small" onClick={jumpToLatest}>
            Jump to latest ↓
          </button>
        )}
      </div>

      {session.approval && <ApprovalCard approval={session.approval} session={session} who={helperWho(snap, session)} composerEmpty={shown.trim() === '' && att.files.length === 0} />}
      {session.question && !session.approval && <QuestionCard sessionId={session.id} question={session.question} name={session.name} />}
      {waiting && <WaitingBanner waiting={waiting} onShow={(id) => void window.kirogo.selectGhost(id)} />}
      {snap.proactive.cards
        .filter((c) => c.helperId === session.id)
        .map((c) => (
          <RecipeCard key={c.id} card={c} session={session} />
        ))}
      {(snap.proactive.offRecord[session.id]?.length ?? 0) > 0 && !run && (
        <details className="offrecord">
          <summary>Incognito · forgotten when you close the lid</summary>
          <ul className="offrecord__list">
            {snap.proactive.offRecord[session.id]!.map((m) => (
              <li key={m.id} className="offrecord__msg" data-role={m.role}>
                {m.role === 'ghost' ? <Markdown text={m.text} /> : m.text}
              </li>
            ))}
          </ul>
        </details>
      )}
      {session.queued.length > 0 && (
        <div className="queued" aria-label={`${session.name}’s next steps`}>
          <ol className="queued__list">
            {session.queued.map((text, i) => (
              <li key={i} className="queued__item">
                <span className="queued__label">{i === 0 ? 'Next' : 'Then'}</span> {text}
              </li>
            ))}
          </ol>
          <button type="button" className="queued__clear" onClick={() => void window.kirogo.clearQueued(session.id)}>
            Clear
          </button>
        </div>
      )}
      {session.taskAllowed.length > 0 && (
        <ul className="allowed" aria-label="Not asking during this task">
          {session.taskAllowed.slice(0, 3).map((a) => (
            <li key={a.key} className="allowed__row">
              <span className="allowed__text">{a.label} during this task</span>
              <button type="button" className="linkbtn" onClick={() => void window.kirogo.clearTaskAllowance(session.id, a.key)}>
                Ask again
              </button>
            </li>
          ))}
          {session.taskAllowed.length > 3 && <li className="allowed__more">+{session.taskAllowed.length - 3} more</li>}
        </ul>
      )}
      {busyDesktop && !running && <p className="chat__note">{busyDesktop.name} is using your Mac. {session.name} can still chat, and takes a turn once {busyDesktop.name} is done.</p>}

      {boxRoutine && (
        <div className="chat__runbox" aria-label={`Run ${boxRoutine.name}`} role="group">
          <ActionRunForm snap={snap} action={boxRoutine} onCancel={() => setRunBox(null)} onStarted={() => setRunBox(null)} />
        </div>
      )}
      <form
        className="composer"
        data-mode={session.mode}
        data-tall={tall || undefined}
        data-dropping={dropping || undefined}
        onSubmit={onSubmit}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDropping(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false)
        }}
        onDrop={onDrop}
      >
        <AttachmentChips files={att.files} onRemove={att.remove} disabled={sending} />
        {skillMenu.menu}
        {replaceWith !== null && (
          <div
            className="composer__confirm"
            role="alertdialog"
            aria-labelledby="replace-q"
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              e.preventDefault()
              e.stopPropagation()
              setReplaceWith(null)
              inputRef.current?.focus()
            }}
          >
            <span id="replace-q">Replace what you’ve typed?</span>
            <button type="button" className="btn btn--secondary btn--small" autoFocus onClick={() => { setReplaceWith(null); inputRef.current?.focus() }}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary btn--small" onClick={() => fillComposer(replaceWith)}>
              Replace
            </button>
          </div>
        )}
        {running && (dropping || dropNote || att.files.length > 0) && (
          <p className="composer__wait" role="status">
            {dropping || dropNote ? 'You can attach files once this task is done.' : `Attached to your next step. ${session.name} gets ${att.files.length === 1 ? 'it' : 'them'} when this task is done.`}
          </p>
        )}
        <label htmlFor="task-input" className="sr-only">
          Message for {session.name}
        </label>
        <textarea
          id="task-input"
          ref={inputRef}
          className="composer__input"
          rows={1}
          maxLength={4000}
          placeholder={session.question ? answerPlaceholder(session.name) : running ? `${session.name} is working. Add a next step` : dictation.listening ? 'Listening…' : mode === 'breakdown' ? `What should ${session.name} break down? Or just press Return for the whole screen` : mode === 'glance' ? `Ask ${session.name} about your screen` : mode === 'study' ? `What should ${session.name} learn from the next ${studySeconds} seconds?` : crew ? `Give ${session.name}’s team a task` : `Message ${session.name}`}
          value={shown}
          readOnly={dictation.listening}
          {...skillMenu.inputProps}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        {(dictation.event.error || att.error || sendError) && (
          <p className="composer__error" role="alert">
            {att.error ?? sendError ?? dictation.event.error}
          </p>
        )}
        {dropping && <p className="composer__drop" aria-hidden="true">Drop to attach</p>}
        <div className="composer__bar">
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              att.add(e.target.files)
              e.target.value = ''
            }}
          />
          <button type="button" className="composer__attach" aria-label="Attach files or images" title="Attach files or images" disabled={running || sending} onClick={() => fileInput.current?.click()}>
            <PaperclipIcon />
          </button>
          {session.mode === 'run_free' && (
            <span className="composer__warn" title="Full access is on in Settings → Approvals. This agent won’t ask before Send, Submit, Pay or Delete.">
              <BoltIcon /> Full access: no approvals
            </span>
          )}
          <ComposerMenu snap={snap} session={session} mode={mode} onMode={(id) => setMode((cur) => (cur === id ? null : id))} studySeconds={studySeconds} onStudySeconds={setStudySeconds} disabled={running} />
          <span className="composer__spacer" />
          {!running && (
            <button
              type="button"
              className="composer__mic"
              style={{ '--level': dictation.event.level } as React.CSSProperties}
              aria-pressed={dictation.listening}
              aria-label={dictation.listening ? 'Stop listening' : 'Dictate'}
              title={dictation.listening ? 'Stop listening (⌘D)' : 'Dictate (⌘D)'}
              onClick={toggleMic}
            >
              <span className="composer__mic-ring" aria-hidden="true" />
              <MicIcon />
            </button>
          )}
        {running && (
          <button type="button" className="btn btn--danger" onClick={stop} disabled={stopping}>
            {stopping ? <span className="spinner" aria-hidden="true" /> : <StopIcon />}
            Stop
          </button>
        )}
        {(!running || draft.trim()) && (
          <button type="submit" className="btn btn--primary btn--icon composer__send" data-empty={(!draft.trim() && att.files.length === 0 && !(breakdown && !running)) || undefined} title={running ? 'Add as next step' : undefined} disabled={(!draft.trim() && att.files.length === 0 && !(breakdown && !running)) || sending || dictation.listening} aria-label={running ? 'Add as next step' : breakdown ? 'Break this down' : 'Send task'}>
            {sending ? <span className="spinner" aria-hidden="true" /> : <SendIcon />}
          </button>
        )}
        </div>
        {session.messages.length === 0 && <QuickBarTip snap={snap} />}
      </form>
      {/* Only what matters right now: how to stop a running task, or the length limit. Every shortcut is on ⌘/. */}
      {(running && session.hasDesktop) || draft.length > 3500 ? (
        <p className="composer__hint">{running ? `Press Esc, or Stop in the top right corner, to stop ${session.name}. You can still use your mouse.` : <span className="composer__count">{4000 - draft.length} characters left</span>}</p>
      ) : null}
    </div>
  )
}

/**
 * The "+" in the composer: Remote control and Team up in one place, so the bar keeps
 * to attach, mic and send. A dot on the button says one of them is on. Esc closes it and
 * returns focus to the button.
 */
function ComposerMenu({ snap, session, mode, onMode, studySeconds, onStudySeconds, disabled }: { snap: AppSnapshot; session: SessionView; mode: ModeId | null; onMode: (id: ModeId) => void; studySeconds: StudySeconds; onStudySeconds: (s: StudySeconds) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const tools = visibleTools(snap.labs.crew)
  const activeMode = tools.find((t) => t.kind === 'mode' && t.id === mode) ?? null
  const anyOn = remoteOn(snap, session) || activeMode !== null
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={root} className="composer__more">
      <button
        ref={button}
        type="button"
        className="composer__attach composer__plus"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={anyOn ? 'Tools, some are on' : 'Tools'}
        title="Tools: Remote control, screen help and more"
        onClick={() => setOpen((o) => !o)}
      >
        <PlusIcon />
        {anyOn && <span className="composer__dot" aria-hidden="true" />}
      </button>
      {activeMode && (
        <button type="button" className="composer__toggle composer__chip" aria-pressed="true" title={`${activeMode.help} Click to turn it off.`} onClick={() => onMode(activeMode.id as ModeId)}>
          <ToolIcon id={activeMode.id} /> {activeMode.name}
          <CloseIcon />
        </button>
      )}
      {open && (
        <div className="composer__menu composer__menu--pop" role="group" aria-label="Tools">
          {/* The same tools, in the same order and with the same one-liners, as the quick bar (shared/tools.ts). */}
          {tools.map((t) => {
            if (t.id === 'remote') return <RemoteToggle key={t.id} snap={snap} session={session} className="composer__toggle composer__toggle--row" disabled={disabled} withHelp />
            const on = mode === t.id
            return (
              <div key={t.id} className="composer__tool">
                <button
                  type="button"
                  className="composer__toggle composer__toggle--row"
                  aria-pressed={on}
                  disabled={disabled}
                  onClick={() => {
                    onMode(t.id as ModeId)
                    // Picking a one-message mode is a choice made: close the menu and go back to typing.
                    if (t.id !== 'study') {
                      setOpen(false)
                      document.getElementById('task-input')?.focus()
                    }
                  }}
                >
                  <ToolIcon id={t.id} />
                  <span className="tool__text">
                    <span className="tool__name">{t.name}</span>
                    <span className="tool__help">{t.help}</span>
                  </span>
                </button>
                {t.id === 'study' && mode === 'study' && (
                  <div className="composer__seconds" role="group" aria-label="How long to watch">
                    {STUDY_SECONDS.map((n) => (
                      <button key={n} type="button" className="composer__toggle" aria-pressed={studySeconds === n} disabled={disabled} onClick={() => onStudySeconds(n)}>
                        {n} s
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ApprovalCard({ approval, session, who, composerEmpty }: { approval: ApprovalRequest; session: SessionView; who: string; composerEmpty: boolean }) {
  const seconds = useCountdown(approval.expiresAt)
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const [focused, setFocused] = useState(false)
  // "Don't ask again" for this task, only on a card that offers it. Unticked for every new card.
  const [forTask, setForTask] = useState(false)
  const remainingMs = Math.max(0, approval.expiresAt - Date.now())
  const titleId = `approval-title-${approval.id}`
  const reasonId = `approval-reason-${approval.id}`

  // The card takes focus when it appears only if nothing is being written: a card that grabs
  // focus mid-sentence sends the user's next keystrokes to it. It stays an alertdialog, so a
  // screen reader still announces it, and ⌘J reaches it from anywhere in the panel.
  useEffect(() => {
    setBusy(null)
    setForTask(false)
    if (composerEmpty) ref.current?.focus()
    // Only when a new card appears, not as the user starts typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approval.id])

  // ⌘J moves focus to the card. It answers nothing: approving still needs ⌘Return or the button.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.metaKey || e.shiftKey || e.altKey || e.ctrlKey || e.key.toLowerCase() !== 'j') return
      e.preventDefault()
      ref.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const answer = (approved: boolean) => {
    setBusy(approved ? 'approve' : 'decline')
    void window.kirogo.resolveApproval(approval.id, approved, approved && forTask && approval.allowLabel !== undefined ? true : undefined)
  }

  return (
    <div
      ref={ref}
      className="approval"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={reasonId}
      aria-keyshortcuts="Meta+Enter Meta+Backspace Meta+J"
      tabIndex={-1}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      }}
      // Only while focus is on this card: there is no approve shortcut from anywhere else.
      onKeyDown={(e) => {
        // Esc leaves the card and goes back to the message box. It declines nothing and the card stays.
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          document.getElementById('task-input')?.focus()
          return
        }
        if (!e.metaKey || e.altKey || e.ctrlKey || busy !== null) return
        if (e.key === 'Enter') {
          e.preventDefault()
          answer(true)
        } else if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          answer(false)
        }
      }}
    >
      <div className="approval__head">
        <Ghost look={session.look} status="asking" costume={session.costume} hair={session.hair} size={28} />
        <div>
          <p className="approval__who">{who} asks</p>
          <h2 className="approval__title" id={titleId}>
            {describeAction(approval.action)}?
          </h2>
          <p className="approval__reason" id={reasonId}>
            {approval.reason}
          </p>
          {approval.preview !== undefined && <ApprovalPreview kind={previewKind(approval.action)} text={approval.preview} />}
        </div>
      </div>
      <div className="countdown" aria-hidden="true">
        <div key={approval.id} className="countdown__fill" style={{ animationDuration: `${remainingMs}ms`, ['--secs' as string]: Math.max(1, Math.ceil(remainingMs / 1000)) }} />
      </div>
      <span className="sr-only" aria-live="polite">
        {seconds === 10 ? '10 seconds left' : ''}
      </span>
      <div className="approval__actions">
        <span className="approval__timer">
          Declines in {seconds} s · {focused ? <><kbd>⌘Return</kbd> approve</> : <><kbd>⌘J</kbd> to answer</>}
        </span>
        <span className="approval__buttons">
          <button type="button" className="btn btn--secondary" disabled={busy !== null} onClick={() => answer(false)}>
            {busy === 'decline' && <span className="spinner" aria-hidden="true" />}
            Decline
          </button>
          <button type="button" className="btn btn--primary" disabled={busy !== null} onClick={() => answer(true)}>
            {busy === 'approve' && <span className="spinner" aria-hidden="true" />}
            {forTask && approval.allowLabel ? 'Approve and don’t ask again' : 'Approve'}
          </button>
        </span>
      </div>
      {approval.allowLabel && (
        <label className="approval__allow">
          <input type="checkbox" checked={forTask} disabled={busy !== null} onChange={(e) => setForTask(e.target.checked)} />
          {approval.allowLabel}
        </label>
      )}
    </div>
  )
}

export interface MessageRowProps {
  m: ChatMessage
  firstOfRun: boolean
  sessionId: string
  name: string
  look: SessionView['look']
  taskRunning: boolean
  canRetry: boolean
  isOffer: boolean
  /** The offer button's words: Remote control, or only the screen permission. */
  offerText: string
  isLatestUser: boolean
  /** The newest reply keeps its Copy and Read aloud in view; the others show them on hover. */
  isLatestReply: boolean
  reading: boolean
  onEdit: (text: string) => void
  onRemote: () => void
  onOpenHistory: (taskId: string) => void
}

/** One message. Memoized: a streaming update to the last reply re-renders that row only, not the whole chat. */
const MessageRow = memo(function MessageRow({ m, firstOfRun, sessionId, name, look, taskRunning, canRetry, isOffer, offerText, isLatestUser, isLatestReply, reading, onEdit, onRemote, onOpenHistory }: MessageRowProps) {
  return (
    <div className="message" data-role={m.role} data-run-start={firstOfRun || undefined}>
      {m.role === 'system' && m.receipt ? (
        <Receipt receipt={m.receipt} onOpenHistory={onOpenHistory} />
      ) : m.role === 'system' && m.sentImage ? (
        <SentImage text={m.text} view={m.sentImage} at={m.at} />
      ) : m.role === 'system' && m.note ? (
        <NoteRow sessionId={sessionId} text={m.text} note={m.note} />
      ) : m.role === 'system' ? (
        <p className="message__notice">
          {m.text}
          {canRetry && (
            <>
              {' '}
              <button type="button" className="linkbtn" onClick={() => void window.kirogo.retryLast(sessionId)}>
                {taskRunning ? 'Stop and try again' : 'Try again'}
              </button>
            </>
          )}
        </p>
      ) : m.role === 'user' ? (
        <div className="message__mine" tabIndex={0} aria-label={`You said: ${m.text}`} data-latest={isLatestUser || undefined}>
          {m.files && m.files.length > 0 && (
            <ul className="message__files" aria-label="Attached files">
              {m.files.map((f) => (
                <li key={f}>
                  <PaperclipIcon />
                  {f}
                </li>
              ))}
            </ul>
          )}
          <p className="message__bubble">{m.text}</p>
          <div className="message__actions message__actions--mine">
            <CopyReply text={m.text} label="Copy message" />
            <button type="button" className="message__copy" onClick={() => onEdit(m.text)} aria-label="Edit and send again">
              <PencilIcon /> Edit
            </button>
          </div>
        </div>
      ) : (
        <>
          {firstOfRun && (
            <p className="message__who">
              <Ghost look={look} status="idle" costume={null} size={20} badge={false} />
              {name}
            </p>
          )}
          <div className="message__prose" data-streaming={m.streaming || undefined}>
            <Markdown text={extractRemoteOffer(m.text).text} />
          </div>
          {isOffer && !taskRunning && (
            <div className="message__offer">
              <button type="button" className="btn btn--primary btn--small" onClick={onRemote}>
                <ToolIcon id="remote" /> {offerText}
              </button>
            </div>
          )}
          {!m.streaming && m.text.trim() !== '' && (
            <div className="message__actions" data-latest={isLatestReply || undefined}>
              <CopyReply text={m.text} />
              <ReadAloud sessionId={sessionId} messageId={m.id} reading={reading} />
            </div>
          )}
        </>
      )}
    </div>
  )
}, sameRow)

/** Snapshots arrive as fresh copies, so compare what a row shows, not object identity. */
export function sameRow(a: MessageRowProps, b: MessageRowProps): boolean {
  const x = a.m
  const y = b.m
  if (x.id !== y.id || x.role !== y.role || x.text !== y.text || x.streaming !== y.streaming || x.offerRemote !== y.offerRemote || x.retry !== y.retry) return false
  if ((x.files ?? []).join('\n') !== (y.files ?? []).join('\n') || x.note?.name !== y.note?.name || x.receipt?.taskId !== y.receipt?.taskId) return false
  const keys: Array<keyof MessageRowProps> = ['firstOfRun', 'sessionId', 'name', 'look', 'taskRunning', 'canRetry', 'isOffer', 'offerText', 'isLatestUser', 'isLatestReply', 'reading', 'onEdit', 'onRemote', 'onOpenHistory']
  return keys.every((k) => a[k] === b[k])
}

/**
 * Reads a reply out loud with the Mac's own voice (Settings → Voice picks which). It works
 * whether or not Klip's voice conversation is on, never listens afterwards, and the same
 * button stops it. Main finds the text from the message id, so only an id crosses over.
 */
function ReadAloud({ sessionId, messageId, reading }: { sessionId: string; messageId: string; reading: boolean }) {
  return (
    <button type="button" className="message__copy message__read" data-copied={reading || undefined} aria-pressed={reading} onClick={() => void window.kirogo.readAloud(sessionId, messageId)} aria-label={reading ? 'Stop reading aloud' : 'Read reply aloud'}>
      {reading ? <StopIcon /> : <SpeakerIcon />}
      {reading ? 'Stop' : 'Read aloud'}
    </button>
  )
}

/** Copies a reply's text (its Markdown, which reads fine as plain text) and says so for two seconds. */
function CopyReply({ text, label = 'Copy reply' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // The clipboard can be unavailable; the reply is still selectable.
    }
  }
  return (
    <button type="button" className="message__copy" data-copied={copied || undefined} onClick={() => void copy()} aria-label={copied ? 'Copied' : label}>
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/** A file the helper saved for the user: its name and size, with Open and Reveal in Finder. */
function NoteRow({ sessionId, text, note }: { sessionId: string; text: string; note: NoteRef }) {
  return (
    <div className="note" role="group" aria-label={`Saved note ${note.name}`}>
      <p className="note__text">{text}</p>
      <div className="note__file">
        <span className="note__name">{note.name}</span>
        <span className="note__size">{formatBytes(note.bytes)}</span>
        <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openNote(sessionId, note.taskId, note.name)}>
          Open
        </button>
        <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.revealNote(sessionId, note.taskId, note.name)}>
          Reveal in Finder
        </button>
      </div>
    </div>
  )
}

function ChatSkeleton() {
  return (
    <div className="chat" aria-busy="true">
      <div className="chat__list">
        <span className="skeleton skeleton--line" style={{ width: '62%' }} />
        <span className="skeleton skeleton--line skeleton--right" style={{ width: '48%' }} />
        <span className="skeleton skeleton--line" style={{ width: '70%' }} />
      </div>
    </div>
  )
}

/** What Klip can do, as four rows: each says it in plain words and starts it with one click. */
const CAN_DO: { id: 'glance' | 'remote' | 'breakdown' | 'study'; title: string; line: string }[] = [
  { id: 'glance', title: 'Answer questions about your screen', line: 'Takes one look and answers. It never clicks or types.' },
  { id: 'remote', title: 'Do things in your apps', line: 'Clicks and types while you watch, and asks before it sends or deletes.' },
  { id: 'breakdown', title: 'Break down how something is built', line: 'Looks at an app or page and writes up how it works.' },
  { id: 'study', title: 'Watch and explain', line: 'Watches your screen for up to a minute, then explains what it saw.' },
]

/** The practice task, first in the list of starting points, marked "Start here". Skip dismisses it. */
function PracticeRow() {
  return (
    <div className="practice-row" role="group" aria-labelledby="practice-title">
      <button type="button" className="cando__row practice-row__main" onClick={() => void window.kirogo.startPractice()}>
        <span className="cando__icon" aria-hidden="true">
          <PlayIcon />
        </span>
        <span className="cando__text">
          <span className="cando__name" id="practice-title">
            Try a practice task <span className="practice-row__tag">Start here</span>
          </span>
          <span className="cando__line">Watch an agent fill in a made-up form. It asks before the last step. Nothing of yours is touched.</span>
        </span>
      </button>
      <button type="button" className="linkbtn practice-row__skip" onClick={() => void window.kirogo.skipPractice()}>
        Skip
      </button>
    </div>
  )
}

function CanDo({ session, onMode, onExample }: { session: SessionView; onMode: (m: ModeId) => void; onExample: (text: string) => void }) {
  return (
    <section className="cando" aria-labelledby="cando-title">
      <h3 id="cando-title" className="cando__title">
        What {session.name} can do
      </h3>
      <ul className="cando__list">
        {CAN_DO.map((c) => (
          <li key={c.id}>
            <button type="button" className="cando__row" onClick={() => (c.id === 'remote' ? onExample(DO_EXAMPLE) : onMode(c.id))}>
              <span className="cando__icon" aria-hidden="true">
                <ToolIcon id={c.id} />
              </span>
              <span className="cando__text">
                <span className="cando__name">{c.title}</span>
                <span className="cando__line">{c.line}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const DO_EXAMPLE = 'Move the screenshots on my Desktop into a folder called Screenshots.'

const TIP_KEY = 'klip.tip.quickbar'

/** Once, until dismissed: the shortcut that makes Klip useful from any app. */
function QuickBarTip({ snap }: { snap: AppSnapshot }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(TIP_KEY) === 'seen'
    } catch {
      return false
    }
  })
  const keys = snap.shortcuts.quickBar
  if (hidden || !keys) return null
  const dismiss = () => {
    setHidden(true)
    try {
      localStorage.setItem(TIP_KEY, 'seen')
    } catch {
      /* A tip that comes back next time is fine. */
    }
  }
  return (
    <p className="tipline" role="note">
      <span>
        <strong>Tip:</strong> <kbd>{formatAccelerator(keys)}</kbd> opens Klip from any app.
      </span>
      <button type="button" className="tipline__close" aria-label="Dismiss tip" title="Got it" onClick={dismiss}>
        <CloseIcon />
      </button>
    </p>
  )
}
