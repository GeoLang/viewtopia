import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deleteBackendSession, renameBackendSession } from '../lib/agentSessions';
import type { WorkflowPlan, WorkflowRunReport } from '../features/workflow/plan';
import type { ReplyFigure, UiSpec } from '../viewer/uiSpec';
import type { ViewerCommand } from '../viewer/commands';
import { randomUuid } from '../lib/randomUuid';

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  /** Map spec this reply rendered, kept so the reply can be replayed later. */
  mapSpec?: UiSpec;
  figures?: ReplyFigure[];
  /** Viewer commands this reply ran (fly_to etc.), in order, for replay. */
  viewerCmds?: ViewerCommand[];
  /** Workflow plan this reply proposed, awaiting approval. */
  plan?: WorkflowPlan;
  /** run_workflow's report, once that plan was approved and ran. */
  planRun?: string;
  /** The same run as per-step outcomes and downloadable outputs. */
  planReport?: WorkflowRunReport;
  /** Run error text, kept separate so it never overwrites streamed content. */
  error?: string;
}

export interface Session {
  id: string;
  name: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  /**
   * sibyl session this one runs against, attached on the first send. Sessions
   * persisted before this existed, and fresh ones, simply have none yet.
   */
  backendId?: string;
}

/**
 * Follow-up sends one prompt of the user's may lead to. Two keeps a read action
 * whose answer needs a second read from turning into a loop.
 */
export const MAXIMUM_FOLLOW_UPS = 2;

interface ChatState {
  sessions: Session[];
  activeSessionId: string | null;
  streaming: boolean;
  /** a read action's result, waiting to go back to the model as the next turn */
  followUp: string | null;
  /** follow-up sends since the last prompt the user typed */
  followUpCount: number;
  queuedPrompt: string | null;

  // Session management
  createSession: (name?: string) => string;
  deleteSession: (id: string) => void;
  renameSession: (id: string, name: string) => void;
  setActiveSession: (id: string) => void;
  setBackendId: (id: string, backendId: string) => void;

  // Messages
  addMessage: (msg: Omit<Message, 'id' | 'timestamp'>) => void;
  appendToLast: (content: string) => void;
  setLastContent: (content: string) => void;
  setLastError: (error: string) => void;
  setLastMapSpec: (mapSpec: UiSpec) => void;
  addLastFigure: (figure: ReplyFigure) => void;
  addLastViewerCmd: (cmd: ViewerCommand) => void;
  setLastPlan: (plan: WorkflowPlan) => void;
  setPlanRun: (messageId: string, planRun: string, planReport?: WorkflowRunReport) => void;
  setLastPlanReport: (planReport: WorkflowRunReport) => void;
  clearMessages: () => void;

  // Streaming state
  setStreaming: (v: boolean) => void;

  // Follow-up sends
  queueFollowUp: (prompt: string) => void;
  /** The queued prompt, cleared, so it can only be sent once. */
  takeFollowUp: () => string | null;
  /** A prompt the user typed: the follow-ups it leads to start from zero. */
  startPromptTurn: () => void;
  countFollowUp: () => void;

  // Prompts from outside the chat box
  queuePrompt: (prompt: string) => void;
  clearQueuedPrompt: () => void;

  // Computed
  activeSession: () => Session | undefined;
  activeMessages: () => Message[];
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      sessions: [],
      activeSessionId: null,
      streaming: false,
      followUp: null,
      followUpCount: 0,
      queuedPrompt: null,

      createSession: (name) => {
        const id = randomUuid();
        const session: Session = {
          id,
          name: name || `Session ${get().sessions.length + 1}`,
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        set((s) => ({
          sessions: [...s.sessions, session],
          activeSessionId: id,
        }));
        return id;
      },

      deleteSession: (id) => {
        const removed = get().sessions.find((sess) => sess.id === id);
        set((s) => {
          const sessions = s.sessions.filter((sess) => sess.id !== id);
          const activeSessionId =
            s.activeSessionId === id
              ? sessions[0]?.id ?? null
              : s.activeSessionId;
          return { sessions, activeSessionId };
        });
        if (removed?.backendId) {
          void deleteBackendSession(removed.backendId, get().activeSession()?.backendId);
        }
      },

      renameSession: (id, name) => {
        const backendId = get().sessions.find((sess) => sess.id === id)?.backendId;
        set((s) => ({
          sessions: s.sessions.map((sess) =>
            sess.id === id ? { ...sess, name, updatedAt: Date.now() } : sess,
          ),
        }));
        if (backendId) void renameBackendSession(backendId, name);
      },

      setActiveSession: (id) => set({ activeSessionId: id }),

      setBackendId: (id, backendId) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => (sess.id === id ? { ...sess, backendId } : sess)),
        })),

      addMessage: (msg) =>
        set((s) => {
          const full: Message = {
            ...msg,
            id: randomUuid(),
            timestamp: Date.now(),
          };
          return {
            sessions: s.sessions.map((sess) =>
              sess.id === s.activeSessionId
                ? {
                    ...sess,
                    messages: [...sess.messages, full],
                    updatedAt: Date.now(),
                  }
                : sess,
            ),
          };
        }),

      appendToLast: (content) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const last = msgs[msgs.length - 1];
            if (last && last.role === 'assistant') {
              msgs[msgs.length - 1] = {
                ...last,
                content: last.content + content,
              };
            }
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      setLastContent: (content) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const last = msgs[msgs.length - 1];
            if (last && last.role === 'assistant') {
              msgs[msgs.length - 1] = { ...last, content };
            }
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      setLastError: (error) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const last = msgs[msgs.length - 1];
            if (last && last.role === 'assistant') {
              msgs[msgs.length - 1] = { ...last, error };
            }
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      setLastMapSpec: (mapSpec) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const last = msgs[msgs.length - 1];
            if (last && last.role === 'assistant') {
              msgs[msgs.length - 1] = { ...last, mapSpec };
            }
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      addLastFigure: (figure) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const last = msgs[msgs.length - 1];
            if (last && last.role === 'assistant') {
              msgs[msgs.length - 1] = { ...last, figures: [...(last.figures ?? []), figure] };
            }
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      addLastViewerCmd: (cmd) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const last = msgs[msgs.length - 1];
            if (last && last.role === 'assistant') {
              msgs[msgs.length - 1] = {
                ...last,
                viewerCmds: [...(last.viewerCmds ?? []), cmd],
              };
            }
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      setLastPlan: (plan) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const last = msgs[msgs.length - 1];
            if (last && last.role === 'assistant') {
              msgs[msgs.length - 1] = { ...last, plan };
            }
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      // by id, not "last": a plan is approved after the run that proposed it
      // has finished, with any number of messages since
      setPlanRun: (messageId, planRun, planReport) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            return {
              ...sess,
              messages: sess.messages.map((msg) =>
                msg.id === messageId ? { ...msg, planRun, planReport } : msg,
              ),
              updatedAt: Date.now(),
            };
          }),
        })),

      // the model runs a plan a turn or more after proposing it, so the outcome
      // belongs to the newest message that holds a plan, not to the newest one
      setLastPlanReport: (planReport) =>
        set((s) => ({
          sessions: s.sessions.map((sess) => {
            if (sess.id !== s.activeSessionId) return sess;
            const msgs = [...sess.messages];
            const at = msgs.map((m) => Boolean(m.plan)).lastIndexOf(true);
            if (at < 0) return sess;
            msgs[at] = { ...msgs[at], planReport };
            return { ...sess, messages: msgs, updatedAt: Date.now() };
          }),
        })),

      clearMessages: () =>
        set((s) => ({
          sessions: s.sessions.map((sess) =>
            sess.id === s.activeSessionId
              ? { ...sess, messages: [], updatedAt: Date.now() }
              : sess,
          ),
        })),

      setStreaming: (streaming) => set({ streaming }),

      queueFollowUp: (followUp) => set({ followUp }),

      takeFollowUp: () => {
        const { followUp } = get();
        if (followUp !== null) set({ followUp: null });
        return followUp;
      },

      startPromptTurn: () => set({ followUp: null, followUpCount: 0 }),

      countFollowUp: () => set((s) => ({ followUpCount: s.followUpCount + 1 })),

      queuePrompt: (queuedPrompt) => set({ queuedPrompt }),

      clearQueuedPrompt: () => set({ queuedPrompt: null }),

      activeSession: () => {
        const s = get();
        return s.sessions.find((sess) => sess.id === s.activeSessionId);
      },

      activeMessages: () => {
        const s = get();
        const session = s.sessions.find(
          (sess) => sess.id === s.activeSessionId,
        );
        return session?.messages ?? [];
      },
    }),
    {
      name: 'viewtopia-chat',
      partialize: (state) => ({
        sessions: state.sessions,
        activeSessionId: state.activeSessionId,
      }),
    },
  ),
);

/**
 * Tell the user what a command or an action did, through the chat transcript
 * the reply itself arrives in. A notice can land before the first prompt (a
 * replayed message), so it opens a session rather than being dropped.
 */
export function postSystemNotice(text: string): void {
  const chat = useChatStore.getState();
  if (!chat.activeSessionId) chat.createSession();
  useChatStore.getState().addMessage({ role: 'system', content: text });
}
