import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import { storage } from './storage';

export type ThemeChoice = 'auto' | 'light' | 'dark';

/**
 * Light, dark, or whatever her phone uses. The script in index.html does the same before the first paint, so change both.
 * If the browser refuses storage, a choice lasts until a reload.
 */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly root = inject(DOCUMENT).documentElement;
  /** Kept in a field, so that the browser goes on telling about changes. */
  private readonly phone = phoneTheme();
  private readonly chosen = signal(readChoice());
  readonly choice = this.chosen.asReadonly();

  constructor() {
    this.phone?.addEventListener?.('change', () => this.show());
    this.show();
  }

  choose(choice: ThemeChoice): void {
    this.chosen.set(choice);
    if (choice === 'auto') storage.remove('theme');
    else storage.set('theme', choice);
    this.show();
  }

  private show(): void {
    const choice = this.choice();
    const theme = choice === 'auto' ? (this.phone?.matches ? 'dark' : 'light') : choice;
    this.root.dataset['theme'] = theme;
    this.setMeta('color-scheme', theme);
    // The colour of the browser's own bar.
    const page = getComputedStyle(this.root).getPropertyValue('--page').trim();
    if (page) this.setMeta('theme-color', page);
  }

  private setMeta(name: string, content: string): void {
    this.root.querySelector(`meta[name="${name}"]`)?.setAttribute('content', content);
  }
}

function readChoice(): ThemeChoice {
  const stored = storage.get('theme');
  return stored === 'light' || stored === 'dark' ? stored : 'auto';
}

/** Null if the browser can't tell. Then "Automatic" is light. */
function phoneTheme(): MediaQueryList | null {
  try {
    return matchMedia('(prefers-color-scheme: dark)');
  } catch {
    return null;
  }
}
