import type { ErrorCode } from '../../../../shared/api';
import type { NewAnswer } from '../../../../shared/quiz';
import type { Api } from '../api';
import { Failure } from '../failure';
import { storage } from '../storage';

// The answer that is on its way, kept so that a closed tab or a refresh does not lose it. There is at
// most one for each practice. The browser may refuse storage; then the app works without it.
const start = 'unsent:';
const keyOf = (sessionId: string) => start + sessionId;

/** After these replies, sending the same answer again would change nothing. */
export const settled: readonly ErrorCode[] = ['invalid', 'question_withdrawn', 'session_finished', 'not_found'];

export function keepUnsent(sessionId: string, answer: NewAnswer): void {
  storage.set(keyOf(sessionId), JSON.stringify(answer));
}

export function readUnsent(sessionId: string): NewAnswer | null {
  try {
    const answer = JSON.parse(storage.get(keyOf(sessionId)) ?? 'null') as NewAnswer | null;
    return typeof answer?.id === 'string' && typeof answer.questionId === 'string' ? answer : null;
  } catch {
    return null;
  }
}

/** Removes this answer only. A newer one, from another tab, stays. */
export function dropUnsent(sessionId: string, answerId: string): void {
  if (readUnsent(sessionId)?.id === answerId) storage.remove(keyOf(sessionId));
}

/**
 * Sends every kept answer again, without opening its practice. What fails stays for the next time. True if one was saved.
 * It may run beside the player, because the same answer is never saved twice.
 */
export async function sendUnsent(api: Api): Promise<boolean> {
  let saved = false;
  for (const key of storage.keys(start)) {
    const sessionId = key.slice(start.length);
    const answer = readUnsent(sessionId);
    if (!answer) continue;
    try {
      await api.answer(sessionId, answer);
      dropUnsent(sessionId, answer.id);
      saved = true;
    } catch (error) {
      // Not found: the practice may belong to another person on this browser, whose answer waits for them.
      const code = error instanceof Failure ? error.code : 'unavailable';
      if (settled.includes(code) && code !== 'not_found') dropUnsent(sessionId, answer.id);
    }
  }
  return saved;
}
