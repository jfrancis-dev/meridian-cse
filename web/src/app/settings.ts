import { NgComponentOutlet } from '@angular/common';
import { afterNextRender, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { DailyMinutes } from './daily-minutes';
import type { Failure } from './failure';
import { SignOutButton } from './sign-out-button';
import { ThemeSwitch } from './theme-switch';
import { TODAY_ENTRY } from './today-entries';
import { TodayLink } from './today-link';

/** What she sets once and then forgets, away from the practice on Today. A module adds its own with `setting`. */
@Component({
  imports: [DailyMinutes, NgComponentOutlet, SignOutButton, ThemeSwitch, TodayLink],
  selector: 'app-settings',
  template: `
    <main class="screen">
      <div class="top"><app-today-link /></div>
      <h1 #heading tabindex="-1">Settings</h1>
      <app-daily-minutes (failed)="keepCode($event)" />
      <app-theme-switch />
      @for (setting of settings; track setting) {
        <ng-container [ngComponentOutlet]="setting" />
      }
      <app-sign-out-button />
      <!-- It stands last, so that it moves nothing when it comes. -->
      @if (code(); as id) {
        <p class="soft code">If it keeps happening, send this code: {{ id }}</p>
      }
    </main>
  `,
  styles: `
    .code {
      overflow-wrap: anywhere;
    }
  `,
})
export class Settings {
  protected readonly settings = (inject(TODAY_ENTRY, { optional: true }) ?? []).flatMap((entry) => entry.setting ?? []);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  /** The code of a choice of minutes that was not saved. */
  protected readonly code = signal<string | null>(null);

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus()); // so that a screen reader says where she is
  }

  protected keepCode(failure: Failure | null): void {
    this.code.set(failure?.requestId ?? null);
  }
}
