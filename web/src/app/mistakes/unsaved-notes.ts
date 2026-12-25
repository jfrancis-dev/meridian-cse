import { inject, Injectable } from '@angular/core';
import { Auth } from '../auth';
import { storage } from '../storage';

/**
 * The notes she typed but did not save, so that leaving, a refresh or the end of her sign-in does not lose them.
 * Each belongs to one person and one question. The browser may refuse storage; then they last until the page loads again.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedNotes {
  private readonly auth = inject(Auth);
  /** Only those that the browser refused to store. */
  private readonly refused = new Map<string, string>();

  /** Where the note of this question belongs, for who is signed in now. Null if that is not known: then nothing is kept. */
  placeOf(questionId: string): string | null {
    const person = this.auth.person();
    return person && `unsaved-note:${person}:${questionId}`;
  }

  read(place: string | null): string | null {
    return place && (this.refused.get(place) ?? storage.get(place));
  }

  keep(place: string | null, note: string): void {
    if (!place) return;
    storage.set(place, note);
    if (storage.get(place) === note) this.refused.delete(place);
    else this.refused.set(place, note);
  }

  /** Removes this note only. A newer one, typed while this one was saved, stays. */
  drop(place: string | null, note: string): void {
    if (!place || this.read(place) !== note) return;
    this.refused.delete(place);
    storage.remove(place);
  }
}
