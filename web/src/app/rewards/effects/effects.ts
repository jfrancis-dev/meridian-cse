import { DOCUMENT } from '@angular/common';
import {
  APP_BOOTSTRAP_LISTENER, ApplicationRef, createComponent, DestroyRef, inject, Injectable, inputBinding, signal, type Provider,
} from '@angular/core';
import { Moments, type Moment } from '../../moments';
import { TODAY_ENTRY } from '../../today-entries';
import { CardsEntry } from './cards-entry';
import { chooseEffect, type Effect, type Result } from './choose-effect';
import { EffectView, mayMove, type Shown } from './effect-view';
import { Sounds } from './sounds';
import { SoundsSetting } from './sounds-setting';

/** How long an effect lasts. A timer ends it, because with reduced motion no animation ever ends. */
const lasting: Record<Effect['size'], number> = { small: 900, medium: 900, big: 2500 };

/** Turns moments into one sound and one effect at a time. */
@Injectable({ providedIn: 'root' })
export class Effects {
  private readonly page = inject(DOCUMENT);
  private readonly app = inject(ApplicationRef);
  private readonly moments = inject(Moments);
  private readonly sounds = inject(Sounds);
  private readonly destroyRef = inject(DestroyRef);

  private readonly shown = signal<Shown | null>(null);
  /** Big effects that wait for the current one to end. */
  private readonly waiting: Effect[] = [];
  /** What was reported in this tick. */
  private batch: Result[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private run = 0;
  private best = 0;
  /** The button of the newest click, and the option she picked last. */
  private pressed: Element | null = null;
  private option: Element | null = null;

  start(): void {
    const stop = new AbortController();
    const listening = { capture: true, signal: stop.signal };
    this.page.addEventListener(
      'click',
      ({ target }) => {
        this.pressed = target instanceof Element ? target.closest('button') : null;
        this.sounds.wake();
      },
      listening,
    );
    const endBig = () => {
      if (this.shown()?.effect.size === 'big') this.end();
    };
    this.page.addEventListener('pointerdown', endBig, listening);
    this.page.addEventListener('keydown', endBig, listening);
    const stopMoments = this.moments.listen((moment) => this.hear(moment));

    const view = createComponent(EffectView, {
      environmentInjector: this.app.injector,
      bindings: [inputBinding('shown', this.shown)],
    });
    this.page.body.append(view.location.nativeElement as HTMLElement);
    this.app.attachView(view.hostView);
    this.destroyRef.onDestroy(() => {
      stop.abort();
      stopMoments();
      clearTimeout(this.timer);
      view.destroy();
    });
  }

  private hear(moment: Moment): void {
    if (moment.kind === 'picked') {
      this.option = this.pressed;
      this.sounds.play('tick'); // at once, inside her tap
      return;
    }
    if (moment.kind === 'left') return this.leave();
    // "cracked" follows its "correct" at once, and both together give one effect.
    if (this.batch.push(moment) === 1) queueMicrotask(() => this.choose());
  }

  private choose(): void {
    const { effect, run, best } = chooseEffect(this.batch, this.run, this.best);
    this.batch = [];
    this.run = run;
    this.best = best;
    if (!effect) return;
    const current = this.shown()?.effect.size;
    if (effect.size === 'big' && current) this.waiting.push(effect);
    else if (current !== 'big') this.show(effect);
  }

  private show(effect: Effect): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end(), lasting[effect.size]);
    const option = this.option?.isConnected ? this.option : null;
    this.shown.set({ effect, option });
    this.sounds.play(effect.sound, effect.step);
    if (effect.kind === 'correct' && option && mayMove())
      option.animate?.(
        { transform: ['scale(0.98)', 'scale(1.03)', 'scale(0.99)', 'none'] },
        { duration: 450, easing: 'ease-out' },
      );
  }

  /** Ends what is about an answer. A new level is hers on every screen. */
  private leave(): void {
    const levels = this.waiting.filter(({ kind }) => kind === 'levelUp');
    this.waiting.splice(0, this.waiting.length, ...levels);
    const kind = this.shown()?.effect.kind;
    if (kind && kind !== 'levelUp') this.end();
  }

  private end(): void {
    clearTimeout(this.timer);
    this.shown.set(null);
    const next = this.waiting.shift();
    if (next) this.show(next);
  }
}

/** The line of these effects in `app.config.ts`. */
export const effects: Provider[] = [
  { provide: TODAY_ENTRY, multi: true, useValue: { component: CardsEntry, setting: SoundsSetting } },
  {
    provide: APP_BOOTSTRAP_LISTENER,
    multi: true,
    useFactory: () => {
      const service = inject(Effects);
      return () => service.start();
    },
  },
];
