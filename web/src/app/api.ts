import { inject, Injectable } from '@angular/core';
import type { Me } from '../../../shared/api';
import { Auth } from './auth';
import { Failure, failureFrom, send } from './failure';

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly auth = inject(Auth);

  me(): Promise<Me> {
    return this.get<Me>('/api/me');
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

  private async request<T>(url: string): Promise<T> {
    let response = await this.sendWithToken(url);
    if (response.status === 401) {
      this.auth.forgetToken();
      response = await this.sendWithToken(url);
    }
    if (!response.ok) throw await failureFrom(response);
    return (await response.json()) as T;
  }

  private async sendWithToken(url: string): Promise<Response> {
    const token = await this.auth.getToken();
    if (!token) throw new Failure('signed_out');
    return send(url, { headers: { authorization: `Bearer ${token}` } });
  }
}
