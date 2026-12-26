import { inject, Injectable } from '@angular/core';
import type { DraftChange, DraftEntry } from '../../../../shared/mock-rules';
import { Api } from '../api';
import { Failure } from '../failure';
import { storage } from '../storage';

const start = 'mock:';
const keyOf = (mockId: string, questionId: string) => `${start}${mockId}:${questionId}`;

/** What the browser keeps under this key, or null. A broken one would get all the others refused with it. */
function stored(key: string): DraftChange | null {
  try {
    const change = JSON.parse(storage.get(key) ?? 'null') as DraftChange | null;
    if (!change) return null;
    const { chosen, flagged, ms, at } = change;
    const good =
      (chosen === undefined || [1, 2, 3, 4].includes(chosen)) && (flagged === undefined || typeof flagged === 'boolean') &&
      Number.isInteger(ms) && ms >= 0 && new Date(at).toISOString() === at;
    return good ? change : null;
  } catch {
    return null;
  }
}

/**
 * Her changes in a mock that the server doesn't have yet. Each question has its own key in the browser's storage, so that
 * two tabs don't overwrite each other. If the browser refuses storage, they are kept in memory.
 */
@Injectable({ providedIn: 'root' })
export class Saver {
  private readonly api = inject(Api);
  private readonly memory = new Map<string, DraftChange>();
  /** The request of each mock that is on its way, and the one behind it. */
  private readonly running = new Map<string, Promise<Failure | null>>();
  private readonly waiting = new Map<string, Promise<Failure | null>>();

  /** By question id. */
  kept(mockId: string): Record<string, DraftChange> {
    const first = keyOf(mockId, '');
    const keys = new Set([...storage.keys(first), ...[...this.memory.keys()].filter((key) => key.startsWith(first))]);
    return Object.fromEntries([...keys].flatMap((key) => {
      const [a, b] = [stored(key), this.memory.get(key)];
      const change = a && b ? (Date.parse(a.at) > Date.parse(b.at) ? a : b) : (a ?? b);
      return change ? [[key.slice(first.length), change]] : [];
    }));
  }

  /** Adds to what is still kept about this question. */
  keep(mockId: string, questionId: string, change: DraftChange): void {
    const key = keyOf(mockId, questionId);
    const all = { ...this.kept(mockId)[questionId], ...change };
    this.memory.set(key, all);
    storage.set(key, JSON.stringify(all));
  }

  /**
   * Sends everything that is kept, one request at a time. Null if the server has it all now. After a failure it stays
   * kept, also if it came too late: only the screen of the mock can tell what of it had arrived (`compare`).
   */
  send(mockId: string): Promise<Failure | null> {
    const running = this.running.get(mockId);
    if (!running) return this.run(mockId);
    const waiting = this.waiting.get(mockId) ?? running.then(() => {
      this.waiting.delete(mockId);
      return this.run(mockId);
    });
    this.waiting.set(mockId, waiting);
    return waiting;
  }

  /** For Today: what is left of any mock. It never rejects. */
  async sendAll(): Promise<void> {
    const mocks = new Set([...storage.keys(start), ...this.memory.keys()].map((key) => key.split(':')[1]!));
    for (const mockId of mocks) await this.send(mockId);
  }

  /**
   * For `compare`, when a load begins: what is kept, if no request is on its way. While one is, the server may still take
   * something else, so a value that the load finds says nothing about what is kept.
   */
  settled(mockId: string): Record<string, DraftChange> {
    return this.running.has(mockId) ? {} : this.kept(mockId);
  }

  /**
   * Forgets what the server has already, because the reply to a request may have been lost. The same value alone is no
   * proof: she may have changed it twice since the load began. `settled` is what was so at its beginning.
   */
  compare(mockId: string, saved: Record<string, DraftEntry>, settled: Record<string, DraftChange>): void {
    for (const [questionId, change] of Object.entries(this.kept(mockId))) {
      const entry = saved[questionId];
      if (!entry) continue;
      const same = (change.chosen ?? entry.chosen) === entry.chosen && (change.flagged ?? entry.flagged) === entry.flagged;
      const arrived = same && settled[questionId]?.at === change.at;
      if (arrived || Date.parse(entry.at) >= Date.parse(change.at)) this.drop(mockId, questionId, change.at);
    }
  }

  /** After the end: forgets the rest, and says how many answers were in it. */
  giveUp(mockId: string): number {
    const left = Object.entries(this.kept(mockId));
    for (const [questionId, { at }] of left) this.drop(mockId, questionId, at);
    return left.filter(([, { chosen }]) => chosen !== undefined).length;
  }

  private run(mockId: string): Promise<Failure | null> {
    const run = this.request(mockId).finally(() => this.running.delete(mockId));
    this.running.set(mockId, run);
    return run;
  }

  private async request(mockId: string): Promise<Failure | null> {
    const kept = Object.entries(this.kept(mockId));
    if (kept.length === 0) return null;
    const dropAll = () => {
      for (const [questionId, { at }] of kept) this.drop(mockId, questionId, at);
    };
    try {
      await this.api.saveMock(mockId, kept.map(([questionId, change]) => ({ ...change, questionId })));
      dropAll();
      return null;
    } catch (error) {
      const failure = error instanceof Failure ? error : new Failure('unavailable');
      if (failure.code === 'invalid') dropAll(); // it would be refused for ever, and every newer one with it
      return failure;
    }
  }

  /** Removes this change only. A newer one stays. */
  private drop(mockId: string, questionId: string, at: string): void {
    const key = keyOf(mockId, questionId);
    if (this.memory.get(key)?.at === at) this.memory.delete(key);
    if (stored(key)?.at === at) storage.remove(key);
  }
}
