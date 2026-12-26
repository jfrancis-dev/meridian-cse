import { Component, computed, input } from '@angular/core';
import { bossHits, bossSize } from '../../../../shared/path';
import type { PublicQuestion } from '../../../../shared/question';
import type { Feedback, SessionResult, SubtestResult } from '../../../../shared/quiz';

/**
 * What a practice brought: a dot for each question, XP, the best run, cards and one sentence. The starting test adds
 * her score in each subtest, and a boss says whether she won.
 */
@Component({
  selector: 'app-results',
  host: { class: 'panel result' },
  template: `
    <div class="dots" aria-hidden="true">
      @for (dot of dots(); track $index) {
        <span [class.right]="dot === '✓'" [style.animation-delay.ms]="$index * step()">{{ dot }}</span>
      }
    </div>
    @for (line of lines(); track line) {
      <p class="line">{{ line }}</p>
    }
    @if (cards()?.gold; as gold) {
      <p class="line gold">{{ gold }} gold {{ gold === 1 ? 'card' : 'cards' }}</p>
    }
    @if (sentence(); as sentence) {
      <p>{{ sentence }}</p>
    }
    @if (subtests(); as subtests) {
      <p>Mixed practice now gives you more of your weakest skills. This is not a prediction of your exam score.</p>
      <ul>
        @for (subtest of subtests; track subtest.id) {
          <li><span>{{ subtest.name }}</span>&ngsp;<span>{{ subtest.correct }} of {{ subtest.answered }}</span></li>
        }
      </ul>
    }
  `,
  styles: `
    /* Rows of ten are easy to count. With very large text there is room for five, because none gets smaller than its sign. */
    .dots {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(max(1rem, (100% - 3.4rem) / 10), 1fr));
      gap: 0.375rem;
      margin-bottom: 0.5rem;
    }
    .dots span {
      display: grid;
      place-items: center;
      aspect-ratio: 1;
      border: 2px solid var(--control-line);
      border-radius: 50%;
      color: var(--soft-ink);
      font-weight: 700;
      line-height: 1;
      animation: pop 200ms ease-out backwards;
    }
    .dots .right {
      border-color: var(--right);
      background: var(--right);
      color: var(--on-accent);
    }
    @keyframes pop {
      from {
        opacity: 0;
        transform: scale(0.4);
      }
    }
    .gold {
      color: var(--gold);
    }
  `,
})
export class Results {
  readonly questions = input.required<PublicQuestion[]>();
  readonly feedback = input.required<Record<string, Feedback>>();
  /** What happened to her cards, or null if that is not known exactly. */
  readonly cards = input<{ cracked: number; gold: number } | null>(null);
  /** Only for the starting test. */
  readonly subtests = input<SubtestResult[]>();
  /** Only for a boss. */
  readonly boss = input<SessionResult>();

  /** In the order of the questions. */
  private readonly answers = computed(() => this.questions().map((q) => this.feedback()[q.id]));
  protected readonly dots = computed(() => this.answers().map((a) => (a ? (a.correct ? '✓' : '✗') : '')));
  /** Milliseconds between two dots. All of them take a second at most. */
  protected readonly step = computed(() => Math.min(80, 1000 / this.dots().length));

  protected readonly lines = computed(() => {
    const lines: string[] = [];
    const xp = this.answers().reduce((sum, a) => sum + (a?.xp ?? 0), this.boss()?.boss?.xp ?? 0);
    if (xp > 0) lines.push(`+${xp} XP`);
    let [run, best] = [0, 0];
    for (const answer of this.answers()) {
      run = answer?.correct ? run + 1 : 0;
      best = Math.max(best, run);
    }
    if (best >= 2) lines.push(`Best run: ${best} in a row`);
    const cracked = this.cards()?.cracked ?? 0;
    if (cracked > 0) lines.push(`${cracked} ${cracked === 1 ? 'card' : 'cards'} cracked`);
    return lines;
  });

  protected readonly sentence = computed(() => {
    const score = this.boss();
    if (score?.boss?.won) return `${score.correct} of ${score.answered} right. ${score.boss.topic.name} now shines on your Path.`;
    if (score && score.answered < bossSize) return "A question was withdrawn, so this try doesn't count. You can start again now.";
    if (score)
      return `${bossHits} right answers beat this boss. You lost nothing: your misses are cards now, and you can try again from the next day on.`;
    const answered = this.answers().filter((a) => a !== undefined);
    if (!answered.length) return null;
    const share = answered.filter((a) => a.correct).length / answered.length;
    if (share === 1) return 'All correct. That was strong work.';
    if (share >= 0.7) return 'Good work. Most of this is yours already.';
    return 'Every miss is now a card you can beat.';
  });
}
