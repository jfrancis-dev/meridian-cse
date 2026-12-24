import { ignoreDoubleTaps } from './double-tap';

const page = document.implementation.createHTMLDocument();
ignoreDoubleTaps(page);
let now = 0;

/** Shows these buttons, and lists the ones that hear a click. */
function show(...names: string[]) {
  const heard: string[] = [];
  page.body.replaceChildren(
    ...names.map((name) => {
      const button = page.createElement('button');
      button.append(page.createElement('span'));
      button.addEventListener('click', () => heard.push(name));
      return button;
    }),
  );
  return { heard, buttons: [...page.querySelectorAll('button')] };
}
function send(target: Element, type: string, [x, y]: [number, number], detail = 1) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail });
  Object.defineProperty(event, 'timeStamp', { value: now });
  target.dispatchEvent(event);
  return event;
}
function tap(target: Element, after: number, place: [number, number] = [100, 100]) {
  now += after;
  const press = send(target, 'mousedown', place);
  send(target, 'click', place);
  return press;
}

test('a second tap on something that has just appeared does nothing, and does not move the focus', () => {
  tap(show('old').buttons[0]!, 1000);
  const { heard, buttons } = show('new');
  expect(tap(buttons[0]!, 200, [110, 105]).defaultPrevented).toBe(true);
  tap(buttons[0]!, 300); // still the same burst
  expect(heard).toEqual([]);
  tap(buttons[0]!, 400);
  expect(heard).toEqual(['new']);
});

test('quick taps on another place or the same button count, and so does the keyboard', () => {
  const { heard, buttons } = show('a', 'b');
  tap(buttons[0]!, 1000);
  expect(tap(buttons[1]!, 60, [100, 160]).defaultPrevented).toBe(false);
  tap(buttons[1]!.firstElementChild!, 60, [100, 160]);
  expect(heard).toEqual(['a', 'b', 'b']);

  tap(show('old').buttons[0]!, 1000);
  const next = show('new');
  tap(next.buttons[0]!, 60);
  send(next.buttons[0]!, 'click', [100, 100], 0);
  expect(next.heard).toEqual(['new']);
});
