import { inject, Injectable } from '@angular/core';
import type { Me } from '../../../shared/api';
import type { NewSession, QuizSession, TopicList } from '../../../shared/quiz';
import { Auth } from './auth';
import { Failure, failureFrom, send } from './failure';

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

  /** Safe to send again with the same id: it returns the session that was saved. */
  startSession(session: NewSession): Promise<QuizSession> {
    return this.request<QuizSession>('/api/sessions', session);
  }

  /** The free database sleeps when idle, so a read that fails gets one more try. */
  private async get<T>(url: string): Promise<T> {
    try {
      return await this.request<T>(url);
    } catch (error) {
      if (!(error instanceof Failure) || error.code !== 'unavailable') throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return this.request<T>(url);
    }
  }

  private async request<T>(url: string, body?: unknown): Promise<T> {
    let response = await this.sendWithToken(url, body);
    if (response.status === 401) {
      this.auth.forgetToken();
      response = await this.sendWithToken(url, body);
    }
    if (!response.ok) throw await failureFrom(response);
    return (await response.json()) as T;
  }

  private async sendWithToken(url: string, body?: unknown): Promise<Response> {
    const token = await this.auth.getToken();
    if (!token) throw new Failure('signed_out');
    const headers = { authorization: `Bearer ${token}` };
    if (body === undefined) return send(url, { headers });
    return send(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
}
