import {
  afterNextRender, Component, DestroyRef, ElementRef, inject, Injector, input, signal, viewChild,
} from '@angular/core';
import { BusyLabel } from '../busy-label';
import type { NewReport } from '../../../../shared/quiz';
import { Api } from '../api';
import type { Failure } from '../failure';
import { Session } from '../session';
import { Problem } from './problem';

const reasons: { value: NewReport['reason']; label: string }[] = [
  { value: 'wrong_answer', label: 'The answer seems wrong' },
  { value: 'unclear', label: 'The question is unclear' },
  { value: 'display', label: "It doesn't display well" },
  { value: 'other', label: 'Something else' },
];

/** "Report a problem" for one question. Give each question its own, so that nothing carries over. */
@Component({
  imports: [BusyLabel, Problem],
  selector: 'app-report-problem',
  template: `
    @switch (state()) {
      @case ('closed') {
        <button #start type="button" class="start" (click)="show('open')">Report a problem</button>
      }
      @case ('open') {
        <form (submit)="send($event, note.value)" novalidate>
          <fieldset>
            <legend #start tabindex="-1">What is the problem?</legend>
            @for (item of reasons; track item.value) {
              <label>
                <input
                  type="radio" name="reason" [value]="item.value" [checked]="reason() === item.value"
                  (change)="reason.set(item.value)"
                />
                {{ item.label }}
              </label>
            }
          </fieldset>
          <label class="note">
            Note (optional)
            <textarea #note name="note" rows="3" maxlength="1000"></textarea>
          </label>
          @if (missing() && !reason()) {
            <p class="problem" role="alert">Choose one of the four problems first.</p>
          }
          @if (failure(); as failure) {
            <app-problem [failure]="failure" />
          }
          <button type="submit" [attr.aria-disabled]="busy()">
            <app-busy-label label="Send" busyLabel="Sending…" [busy]="busy()" />
          </button>
          <button type="button" class="quiet" [attr.aria-disabled]="busy()" (click)="cancel()">Cancel</button>
        </form>
      }
      @case ('sent') {
        <p #start tabindex="-1">Your report was sent.</p>
      }
    }
  `,
  styles: `
    :host,
    form,
    fieldset,
    .note {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
    }
    fieldset {
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
      gap: 0;
    }
    legend {
      padding: 0;
      font-weight: 650;
    }
    fieldset label {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3rem;
    }
    textarea {
      resize: vertical;
    }
    /* It looks like a link, so that it doesn't compete with the options. */
    .start,
    .start:active {
      justify-self: start;
      padding-inline: 0;
      border: 0;
      background: none;
      box-shadow: none;
      color: var(--soft-ink);
      font-weight: 400;
      text-decoration: underline;
      -webkit-tap-highlight-color: inherit;
      transform: none;
    }
    /* "Sending…" already says that it is busy, so the text stays easy to read. */
    button[aria-disabled='true'] {
      opacity: 1;
    }
  `,
})
export class ReportProblem {
  readonly questionId = input.required<string>();
  readonly version = input.required<number>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly start = viewChild.required<ElementRef<HTMLElement>>('start');
  /** The last try. It may have been saved without a reply, so the same report keeps its id and a changed one does not. */
  private last: Pick<NewReport, 'id' | 'reason' | 'note'> | null = null;

  protected readonly reasons = reasons;
  protected readonly state = signal<'closed' | 'open' | 'sent'>('closed');
  protected readonly reason = signal<NewReport['reason'] | null>(null);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  protected readonly failure = signal<Failure | null>(null);

  /** What she used is gone after this, so the focus moves to what replaced it. */
  protected show(state: 'closed' | 'open' | 'sent'): void {
    this.state.set(state);
    this.reason.set(null);
    this.missing.set(false);
    this.failure.set(null);
    afterNextRender(() => this.start().nativeElement.focus(), { injector: this.injector });
  }

  /** Not while a report is on its way: its reply would close a second one that she has started. */
  protected cancel(): void {
    if (!this.busy()) this.show('closed');
  }

  protected async send(event: Event, note: string): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    const reason = this.reason();
    this.missing.set(!reason);
    if (!reason) return;
    if (this.last?.reason !== reason || this.last.note !== note) this.last = { id: crypto.randomUUID(), reason, note };
    this.busy.set(true);
    this.failure.set(null);
    try {
      await this.api.report({ ...this.last, questionId: this.questionId(), version: this.version() });
      if (!this.destroyRef.destroyed) this.show('sent');
    } catch (error) {
      if (!this.destroyRef.destroyed) this.failure.set(this.session.checkAccess(error));
    } finally {
      this.busy.set(false);
    }
  }
}
