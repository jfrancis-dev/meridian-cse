import { DatePipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { MockList } from '../../../../shared/mock';
import { mockMinutes, mockSizes } from '../../../../shared/mock-rules';
import { Api } from '../api';
import { BackLink } from '../back-link';
import { CardArt } from '../mistakes/card-art';
import { BusyLabel } from '../busy-label';
import { explain, explanations, type Failure } from '../failure';
import { Problem } from '../practice/problem';
import { Room } from '../room';
import { Session } from '../session';
import { MockClock } from './clock';

const tooFew = (count: number) => `There are not enough questions for a mock of ${count} right now. Nothing was started.`;

/** What a mock is, and the way into it: a new one, or the one that is open. */
@Component({
  imports: [BackLink, CardArt, BusyLabel, DatePipe, Problem, Room, RouterLink],
  providers: [MockClock],
  selector: 'app-start-mock',
  host: { '(document:visibilitychange)': 'look()' },
  template: `
    <main class="screen">
      <div class="top"><app-back-link /></div>
      <h1 #heading tabindex="-1">Mock exam</h1>
      @if (list(); as list) {
        @if (!offersAll()) {
          <p><strong>{{ size() }} questions in {{ timeOf(size()) }}</strong>, the pace of the real exam.</p>
        }
        <p>You can change answers, flag questions and go back. Nothing is graded before the end.</p>
        <p class="soft">
          Each subtest gets an equal part. That is our estimate: the CSC publishes no numbers. The real exam also has questions in
          Filipino, and this one doesn't.
        </p>
        @if (list.open; as open) {
          <a class="main" [routerLink]="['/mock', open.id]">Continue the mock exam</a>
          <p><strong>{{ timeLeft() }}</strong></p>
          <p class="soft">{{ clockLine }}</p>
        } @else {
          @if (offersAll()) {
            <fieldset class="choices">
              <legend>How many questions?</legend>
              <div>
                @for (count of sizes; track count) {
                  <label>
                    <input type="radio" name="size" [value]="count" [checked]="size() === count" (change)="wanted.set(count)" />
                    <span><strong>{{ count }} questions</strong> in {{ timeOf(count) }}{{ count === largest ? ', as long as the real exam' : '' }}</span>
                  </label>
                }
              </div>
            </fieldset>
          }
          <button type="button" [attr.aria-disabled]="opening()" (click)="start()">
            <app-busy-label label="Start the mock exam" [busy]="opening()" />
          </button>
          <app-room [texts]="[clockLine]" [problems]="problems">
            @if (problem(); as failure) {
              <p class="problem" role="alert">{{ reason(failure) }}</p>
            } @else {
              <p class="soft">{{ clockLine }}</p>
            }
          </app-room>
        }
        @if (list.last; as last) {
          <a class="tile" [routerLink]="['/mock', last.id]">Your last mock: {{ last.correct }} of {{ last.total }}</a>
        }
        @if (list.older.length > 0) {
          <details>
            <summary>Older mocks ({{ list.older.length }})</summary>
            <ul>
              @for (mock of list.older; track mock.id) {
                <li>
                  <a [routerLink]="['/mock', mock.id]">{{ mock.endedOn | date: 'MMMM d' }}: {{ mock.correct }} of {{ mock.total }}</a>
                </li>
              }
            </ul>
          </details>
        }
        <!-- It stands last, so that it moves nothing when it comes. -->
        @if (code(); as code) {
          <p class="soft code">If it keeps happening, send this code: {{ code }}</p>
        }
      } @else if (failure(); as failure) {
        <app-problem [failure]="failure" />
        <button type="button" (click)="heading.focus(); load()">Try again</button>
      } @else {
        <app-card-art class="picture" />
        <p class="message" role="status">Getting things ready…</p>
      }
    </main>
  `,
  styles: `
    label {
      padding: 0.75rem 0.5rem;
      font-weight: 400;
      line-height: 1.375;
    }
    label strong {
      display: block;
      font-weight: 650;
    }
    summary {
      padding-block: 0.75rem;
      color: var(--accent);
      font-weight: 650;
      cursor: pointer;
    }
    ul {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li a {
      display: inline-block;
    }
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
  /** The size that she last tried to start. */
  private readonly tried = signal<number>(mockSizes[0]);
  protected readonly opening = signal(false);
  /** The same for every try, so that a lost reply never leaves a second mock. */
  private readonly id = crypto.randomUUID();

  protected readonly sizes = mockSizes;
  protected readonly largest = mockSizes[1];
  protected readonly wanted = signal<(typeof mockSizes)[number]>(mockSizes[0]);
  /** She can choose the size: the bank has enough questions, and no mock is open. */
  protected readonly offersAll = computed(() => !!this.list()?.full && !this.list()?.open);
  /** That of the open mock, or of the one that the button starts. */
  protected readonly size = computed(() => {
    const open = this.list()?.open;
    if (open) return open.total > mockSizes[0] ? this.largest : mockSizes[0]; // without what was withdrawn, so it can be a little less
    return this.offersAll() ? this.wanted() : mockSizes[0];
  });
  /** The bank has too few questions for this size now. Nothing is broken, so there is no code to send. */
  protected readonly code = computed(() => (this.problem()?.code === 'not_found' ? null : this.problem()?.requestId));
  protected readonly timeLeft = computed(() => {
    const minutes = this.clock.minutes();
    return minutes === 0 ? 'The time is over. See how it went.' : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
  });
  /** Below the button. The reason of a start that failed takes its place. */
  protected readonly clockLine = 'The clock keeps running if you leave or close the app. When it ends, your answers are graded.';
  protected readonly problems = [...explanations, ...mockSizes.map(tooFew)];

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus()); // so that a screen reader says where she is
    void this.load();
  }

  protected timeOf(count: number): string {
    const minutes = mockMinutes(count);
    return minutes < 120 ? `${minutes} minutes` : `${Math.floor(minutes / 60)} hours ${minutes % 60} minutes`;
  }

  protected reason(failure: Failure): string {
    return failure.code === 'not_found' ? tooFew(this.tried()) : explain(failure);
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
      // Once it is there, the choice stays until she leaves: else the button would move, and start another size than she chose.
      this.list.set({ ...list, full: list.full || !!this.list()?.full });
    } catch (error) {
      if (!this.destroyRef.destroyed) this.failure.set(this.session.checkAccess(error));
    }
  }

  protected async start(): Promise<void> {
    if (this.opening()) return;
    this.opening.set(true);
    this.problem.set(null);
    this.tried.set(this.size());
    try {
      const { id } = await this.api.startMock({ id: this.id, count: this.size() });
      if (!this.destroyRef.destroyed) await this.router.navigate(['/mock', id]);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.problem.set(this.session.checkAccess(error));
    }
    this.opening.set(false);
  }
}
