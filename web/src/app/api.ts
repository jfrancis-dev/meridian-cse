import { inject, Injectable } from '@angular/core';
import type { MemberChange, Me } from '../../../shared/api';
import type { ChestState } from '../../../shared/chest';
import type { LessonList, LessonPlace } from '../../../shared/lesson-progress';
import type { LessonSlug } from '../../../shared/lessons';
import type { MistakeCard, MistakeChange, MistakeDetail, MistakeFilter, MistakeList } from '../../../shared/mistakes';
import type { DraftChanges, MockAnswers, MockList, MockResult, MockState, NewMock } from '../../../shared/mock';
import type { PathReply } from '../../../shared/path';
import type { Progress } from '../../../shared/progress';
import type {
  Feedback, NewAnswer, NewReport, NewSession, QuizSession, SessionResult, Today, TopicList,
} from '../../../shared/quiz';
import { Auth } from './auth';
import { Failure, failureFrom, read, send } from './failure';

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly auth = inject(Auth);

  me(): Promise<Me> {
    return this.get<Me>('/api/me');
  }

  topics(): Promise<TopicList> {
    return this.get<TopicList>('/api/topics');
  }

  session(id: string): Promise<QuizSession> {
    return this.get<QuizSession>(`/api/sessions/${encodeURIComponent(id)}`);
  }

  today(): Promise<Today> {
    return this.get<Today>('/api/today');
  }

  mistakes(filter: MistakeFilter): Promise<MistakeList> {
    // Not `size`, which iOS 16 does not have.
    const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value)).toString();
    return this.get<MistakeList>(`/api/mistakes${query && `?${query}`}`);
  }

  mistake(questionId: string): Promise<MistakeDetail> {
    return this.get<MistakeDetail>(`/api/mistakes/${encodeURIComponent(questionId)}`);
  }

  lessons(): Promise<LessonList> {
    return this.get<LessonList>('/api/lessons');
  }

  chest(): Promise<ChestState> {
    return this.get<ChestState>('/api/chest');
  }

  progress(): Promise<Progress> {
    return this.get<Progress>('/api/progress');
  }

  path(): Promise<PathReply> {
    return this.get<PathReply>('/api/path');
  }

  mocks(): Promise<MockList> {
    return this.get<MockList>('/api/mocks');
  }

  mock(id: string): Promise<MockState> {
    return this.get<MockState>(`/api/mocks/${encodeURIComponent(id)}`);
  }

  mockAnswers(id: string): Promise<MockAnswers> {
    return this.get<MockAnswers>(`/api/mocks/${encodeURIComponent(id)}/answers`);
  }

  // Everything below is safe to send again: the same id never saves a second row, and the same change changes nothing more.
  // And there is one chest a day, and a treat opens once.

  startSession(session: NewSession): Promise<QuizSession> {
    return this.request<QuizSession>('POST', '/api/sessions', session);
  }

  answer(sessionId: string, answer: NewAnswer): Promise<Feedback> {
    return this.retry([1000, 2000, 4000], 'POST', `/api/sessions/${encodeURIComponent(sessionId)}/answers`, answer);
  }

  finish(sessionId: string): Promise<SessionResult> {
    return this.retry([1000], 'POST', `/api/sessions/${encodeURIComponent(sessionId)}/finish`);
  }

  changeMistake(questionId: string, change: MistakeChange): Promise<MistakeCard> {
    return this.retry([1000], 'PATCH', `/api/mistakes/${encodeURIComponent(questionId)}`, change);
  }

  changeMember(change: MemberChange): Promise<void> {
    return this.retry([1000], 'PATCH', '/api/me', change);
  }

  report(report: NewReport): Promise<void> {
    return this.retry([1000], 'POST', '/api/reports', report);
  }

  saveLesson(slug: LessonSlug, place: LessonPlace): Promise<void> {
    return this.retry([1000], 'PUT', `/api/lessons/${slug}`, place);
  }

  openChest(): Promise<ChestState> {
    return this.retry([1000], 'POST', '/api/chest');
  }

  openTreat(id: string): Promise<ChestState> {
    return this.retry([1000], 'POST', `/api/treats/${encodeURIComponent(id)}`);
  }

  // A mock has no retry here, because each new try must send her newest changes. Its screen tries again.

  startMock(mock: NewMock): Promise<MockState> {
    return this.request<MockState>('POST', '/api/mocks', mock);
  }

  saveMock(id: string, changes: DraftChanges['changes']): Promise<void> {
    return this.request<void>('PUT', `/api/mocks/${encodeURIComponent(id)}/draft`, { changes });
  }

  finishMock(id: string): Promise<MockResult> {
    return this.request<MockResult>('POST', `/api/mocks/${encodeURIComponent(id)}/finish`);
  }

  private get<T>(url: string): Promise<T> {
    return this.retry([1000], 'GET', url);
  }

  /** The connection may drop, and the free database sleeps when idle. Tries again after each delay. */
  private async retry<T>(delays: number[], method: string, url: string, body?: unknown): Promise<T> {
    for (const delay of delays) {
      try {
        return await this.request<T>(method, url, body);
      } catch (error) {
        if (!(error instanceof Failure) || error.code !== 'unavailable') throw error;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    return this.request<T>(method, url, body);
  }

  private async request<T>(method: string, url: string, body?: unknown): Promise<T> {
    let response = await this.sendWithToken(method, url, body);
    if (response.status === 401) {
      this.auth.forgetToken();
      response = await this.sendWithToken(method, url, body);
    }
    if (!response.ok) throw await failureFrom(response);
    return response.status === 204 ? (undefined as T) : read<T>(response);
  }

  private async sendWithToken(method: string, url: string, body?: unknown): Promise<Response> {
    const token = await this.auth.getToken();
    if (!token) throw new Failure('signed_out');
    const headers = { authorization: `Bearer ${token}` };
    if (body === undefined) return send(url, { method, headers });
    return send(url, {
      method,
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
}
