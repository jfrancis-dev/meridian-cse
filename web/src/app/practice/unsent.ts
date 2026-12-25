import type { NewAnswer } from '../../../../shared/quiz';
import { storage } from '../storage';

// The answer that is on its way, kept so that a closed tab or a refresh does not lose it. There is at
// most one for each practice. The browser may refuse storage; then the app works without it.
const keyOf = (sessionId: string) => `unsent:${sessionId}`;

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
