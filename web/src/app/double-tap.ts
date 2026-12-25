/**
 * Ignores a tap that follows another within 400 ms at the same spot, if something else is there now.
 * Otherwise the second half of a double tap acts on whatever has just appeared. Quick taps on
 * different places, or again on the same button, still count, and the keyboard is not touched.
 */
export function ignoreDoubleTaps(page: Document): void {
  let last: { time: number; x: number; y: number; on: EventTarget | null } | null = null;
  let ignoring = false;

  // Phones send mousedown too, just before the click. Stopping it keeps the focus where it is.
  const press = (event: MouseEvent) => {
    const { timeStamp: time, clientX: x, clientY: y } = event;
    const on = controlOf(event.target);
    const again = last !== null && time - last.time < 400 && Math.hypot(x - last.x, y - last.y) < 30;
    ignoring = again && on !== last!.on;
    last = { time, x, y, on: ignoring ? last!.on : on };
    if (ignoring) stop(event);
  };
  const click = (event: MouseEvent) => {
    // A click made by the keyboard has no press before it, and its detail is 0.
    if (ignoring && event.detail > 0) stop(event);
    ignoring = false;
  };
  page.addEventListener('mousedown', press, { capture: true });
  page.addEventListener('click', click, { capture: true });
}

/** The whole button, because the text inside it may change. */
const controlOf = (target: EventTarget | null) =>
  target instanceof Element ? (target.closest('button, a, input, label') ?? target) : target;

function stop(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}
