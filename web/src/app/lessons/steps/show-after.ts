import { afterNextRender, type ElementRef, type Injector, type Signal } from '@angular/core';

/** Shows what a reply brought, because it may be below the screen. The focus stays on her answer. */
export function showAfter(after: Signal<ElementRef<HTMLElement>>, injector: Injector): void {
  afterNextRender(() => after().nativeElement.scrollIntoView({ block: 'nearest' }), { injector });
}
