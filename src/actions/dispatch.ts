/**
 * The one viewer command the model needs: run a named action from the
 * catalogue it was sent. A destructive action waits for a confirming reply in
 * the chat, and an action that answers a question sends its result back as the
 * next turn.
 */
import { MAXIMUM_FOLLOW_UPS, postSystemNotice, useChatStore } from '../store/chat';
import { useConfirmStore } from './confirm';
import { findAction, runAction, type ActionArguments, type ActionDefinition, type ActionResult } from './registry';
import './index';

/** Replies that run the pending destructive action. Anything else cancels it. */
const CONFIRMING_REPLY = /^(yes|y|ok|confirm|do it)$/i;

/** The arguments as an object, or null when they cannot be read as one. */
function readArguments(args: unknown): ActionArguments | null {
  if (args === undefined || args === null) return {};
  if (typeof args === 'string') {
    if (args.trim() === '') return {};
    try {
      return readArguments(JSON.parse(args));
    } catch {
      return null;
    }
  }
  if (typeof args !== 'object' || Array.isArray(args)) return null;
  return args as ActionArguments;
}

/** A replay of an earlier result draws it again, says nothing about it, and takes the click as the confirmation. */
export interface RunOptions {
  announce?: boolean;
}

/**
 * Send the model what went wrong, so it stops repeating the same bad call. The
 * eval harness matches this exact shape.
 */
function queueFailure(name: string, message: string): void {
  const chat = useChatStore.getState();
  if (chat.followUpCount >= MAXIMUM_FOLLOW_UPS) return;
  chat.queueFollowUp(`${name} failed: ${message}`);
}

export interface ReportedRun {
  name: string;
  /** whether the result goes back to the model as the next turn */
  reads: boolean;
  announce: boolean;
  run: () => Promise<ActionResult>;
}

/** Run something for the chat, posting what it did or why it failed. */
export async function reportRun({ name, reads, announce, run }: ReportedRun): Promise<void> {
  let text: string;
  try {
    ({ text } = await run());
  } catch (failure) {
    const message = failure instanceof Error ? failure.message : String(failure);
    postSystemNotice(message);
    if (announce) queueFailure(name, message);
    return;
  }
  if (!announce) return;
  postSystemNotice(text);
  if (!reads) return;
  const chat = useChatStore.getState();
  if (chat.followUpCount >= MAXIMUM_FOLLOW_UPS) return;
  chat.queueFollowUp(`Result of ${name}: ${text}`);
}

function execute(definition: ActionDefinition, args: ActionArguments, announce: boolean): Promise<void> {
  return reportRun({
    name: definition.name,
    reads: definition.reads === true,
    announce,
    run: () => runAction(definition.name, args),
  });
}

declare global {
  interface Window {
    // exposed for e2e so a test can run an action the way a tool result does
    __viewtopiaRunAction?: (params: Record<string, unknown>) => Promise<void>;
  }
}

/** viewer_cmd `run`: the params carry the action name and its arguments. */
export async function runViewerAction(
  params: Record<string, unknown>,
  { announce = true }: RunOptions = {},
): Promise<void> {
  const name = typeof params.name === 'string' ? params.name : String(params.name ?? '');
  const args = readArguments(params.args);
  if (args === null) {
    const message = `${name}: its arguments did not read as an object.`;
    postSystemNotice(message);
    if (announce) queueFailure(name, message);
    return;
  }
  const definition = findAction(name);
  if (!definition) {
    const message = `There is no viewer action named ${name}.`;
    postSystemNotice(message);
    if (announce) queueFailure(name, message);
    return;
  }
  if (definition.destructive && announce) {
    useConfirmStore.getState().setPending({ name, args });
    postSystemNotice(
      `${name}: ${definition.description.replace(/\.$/, '')}. Reply yes to run it, anything else cancels.`,
    );
    return;
  }
  await execute(definition, args, announce);
}

window.__viewtopiaRunAction = runViewerAction;

/**
 * Answer a pending confirmation with what the user typed. True when the reply
 * was the confirmation, so the chat sends nothing to the agent.
 */
export function interceptConfirmReply(text: string): boolean {
  const pending = useConfirmStore.getState().pending;
  if (!pending) return false;
  useConfirmStore.getState().setPending(null);
  if (!CONFIRMING_REPLY.test(text.trim())) {
    postSystemNotice(`Cancelled ${pending.name}.`);
    return false;
  }
  const definition = findAction(pending.name);
  if (!definition) {
    postSystemNotice(`There is no viewer action named ${pending.name}.`);
    return true;
  }
  void execute(definition, pending.args, true);
  return true;
}
