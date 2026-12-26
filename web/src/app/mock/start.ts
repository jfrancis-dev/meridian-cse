import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { MockList } from '../../../../shared/mock';
import { mockMinutes, mockSizes } from '../../../../shared/mock-rules';
import { Api } from '../api';
import { BusyLabel } from '../busy-label';
import { explain, explanations, type Failure } from '../failure';
import { Problem } from '../practice/problem';
import { Room } from '../room';
import { Session } from '../session';
import { MockClock } from './clock';

/** What a mock is, and the way into it: a new one, or the one that is open. */
@Component({
  imports: [BusyLabel, Problem, Room, RouterLink],
  providers: [MockClock],
  selector: 'app-start-mock',
  host: { '(document:visibilitychange)': 'look()' },
  template: `
    <main class="screen">
      <h1 #heading tabindex="-1">Mock exam</h1>
      <a routerLink="/">Back to Today</a>
      @if (list(); as list) {
        <p><strong>{{ size }} questions in {{ minutes }} minutes</strong>, the pace of the real exam.</p>
        <p>You can change answers, flag questions and go back. Nothing is graded before the end.</p>
        <p>The clock keeps running if you leave or close the app. When it ends, your answers are graded.</p>
        <p class="soft">
          Each subtest gets an equal part. That is our estimate: the CSC publishes no numbers. The real exam also has questions in
          Filipino, and this one doesn't.
        </p>
        @if (list.open; as open) {
          <a class="main" [routerLink]="['/mock', open.id]">Continue the mock exam</a>
          <p>{{ timeLeft() }}</p>
        } @else {
          <button type="button" [attr.aria-disabled]="opening()" (click)="start()">
            <app-busy-label label="Start the mock exam" [busy]="opening()" />
          </button>
          <app-room [problems]="problems">
            @if (problem(); as failure) {
              <p class="problem" role="alert">{{ explain(failure) }}</p>
            }
          </app-room>
        }
        @if (list.last; as last) {
          <a [routerLink]="['/mock', last.id]">Your last mock: {{ last.correct }} of {{ last.total }}</a>
        }
        <!-- It stands last, so that it moves nothing when it comes. -->
        @if (problem()?.requestId; as code) {
          <p class="soft code">If it keeps happening, send this code: {{ code }}</p>
        }
      } @else if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      } @else {
        <p role="status">Getting things ready…</p>
      }
    </main>
  `,
  styles: `
    .code {
      overflow-wrap: anywhere;
    }
  `,
})
export class StartMock {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly clock = inject(MockClock);
  protected readonly list = signal<MockList | null>(null);
  /** Why the screen could not load. */
  protected readonly failure = signal<Failure | null>(null);
  /** Why the last tap started nothing. */
  protected readonly problem = signal<Failure | null>(null);
  protected readonly opening = signal(false);
  /** The same for every try, so that a lost reply never leaves a second mock. */
  private readonly id = crypto.randomUUID();

  protected readonly size = mockSizes[0];
  protected readonly minutes = mockMinutes(mockSizes[0]);
  protected readonly timeLeft = computed(() => {
    const minutes = this.clock.minutes();
    return minutes === 0 ? 'The time is over. See how it went.' : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
  });
  protected readonly explain = explain;
  protected readonly problems = explanations;

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus()); // so that a screen reader says where she is
    void this.load();
  }

  /** Another device may have started or ended one meanwhile, and the phone's clock may have changed. */
  protected look(): void {
    if (document.visibilityState === 'visible' && this.list() && !this.opening()) void this.load();
  }

  protected async load(): Promise<void> {
    this.failure.set(null);
    try {
      const list = await this.api.mocks();
      if (this.destroyRef.destroyed || this.opening()) return;
      if (list.open) this.clock.sync({ now: list.now, deadline: list.open.deadline });
      this.list.set(list);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.failure.set(this.session.checkAccess(error));
    }
  }

  protected async start(): Promise<void> {
    if (this.opening()) return;
    this.opening.set(true);
    this.problem.set(null);
    try {
      const { id } = await this.api.startMock({ id: this.id, count: mockSizes[0] });
      if (!this.destroyRef.destroyed) await this.router.navigate(['/mock', id]);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.problem.set(this.session.checkAccess(error));
    }
    this.opening.set(false);
  }
}
