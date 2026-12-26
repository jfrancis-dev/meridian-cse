import { TestBed } from '@angular/core/testing';
import { BusyLabel } from './busy-label';

test('it says one label and has room for both, which nobody hears', async () => {
  const fixture = TestBed.createComponent(BusyLabel);
  const element = fixture.nativeElement as HTMLElement;
  const rooms = () => [...element.querySelectorAll<HTMLElement>('[data-longest]')].map((e) => [e.dataset['longest'], e.getAttribute('aria-hidden')]);
  fixture.componentRef.setInput('label', 'Meet the Numbers boss');
  for (const [busy, says] of [[false, 'Meet the Numbers boss'], [true, 'Opening…']] as const) {
    fixture.componentRef.setInput('busy', busy);
    await fixture.whenStable();
    expect(element.textContent.trim()).toBe(says);
    expect(rooms()).toEqual([['Meet the Numbers boss', 'true'], ['Opening…', 'true']]);
  }
});
