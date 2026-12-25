import { TestBed } from '@angular/core/testing';
import { Sounds, type Sound } from './sounds';

/** What was asked of the browser. */
let contexts: FakeContext[];
let vibrate: ReturnType<typeof vi.fn>;
let startState: AudioContextState;

class FakeNote {
  type = '';
  frequency = { value: 0 };
  startedAt: number | null = null;
  stops: (number | undefined)[] = [];
  connect() {}
  start(at: number) {
    this.startedAt = at;
  }
  stop(at?: number) {
    this.stops.push(at);
  }
}
class FakeContext {
  state = startState;
  currentTime = 0;
  destination = {};
  notes: FakeNote[] = [];
  peaks: number[] = [];
  resume = vi.fn(async () => {});
  constructor() {
    contexts.push(this);
  }
  createOscillator() {
    const note = new FakeNote();
    this.notes.push(note);
    return note;
  }
  createGain() {
    const set = (value: number) => void this.peaks.push(value);
    return { gain: { setValueAtTime: set, linearRampToValueAtTime: set, exponentialRampToValueAtTime: set }, connect() {} };
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  contexts = [];
  startState = 'running';
  vibrate = vi.fn();
  localStorage.clear();
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('navigator', { vibrate });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});
const all: Sound[] = ['tick', 'correct', 'missed', 'cracked', 'medium', 'big'];
const pitches = () => contexts[0]!.notes.map((note) => Math.round(note.frequency.value));

test('the sound starts once, in a tap, and each sound has its notes', () => {
  const sounds = TestBed.inject(Sounds);
  expect(contexts).toHaveLength(0);
  sounds.wake();
  sounds.wake();
  expect(contexts).toHaveLength(1);
  const context = contexts[0]!;
  expect(context.resume).not.toHaveBeenCalled();
  for (const [sound, count] of [['tick', 1], ['correct', 2], ['missed', 1], ['cracked', 3], ['medium', 3], ['big', 4]] as const) {
    context.notes = [];
    sounds.play(sound);
    expect(context.notes, sound).toHaveLength(count);
    for (const note of context.notes) expect(note.stops[0]!).toBeLessThanOrEqual(1.2);
  }
  expect(Math.max(...context.peaks)).toBeLessThanOrEqual(0.2);
});

test('the slow part comes before her first tap, still silent, and not at all when it is off', () => {
  startState = 'suspended';
  const sounds = TestBed.inject(Sounds);
  vi.runAllTimers();
  expect(contexts).toHaveLength(1);
  expect(contexts[0]!.resume).not.toHaveBeenCalled();
  sounds.wake();
  expect(contexts).toHaveLength(1);
  expect(contexts[0]!.resume).toHaveBeenCalledTimes(1);

  sounds.toggle();
  TestBed.resetTestingModule();
  TestBed.inject(Sounds);
  vi.runAllTimers();
  expect(contexts).toHaveLength(1);
});

test('the chime climbs the C major scale from C5', () => {
  const sounds = TestBed.inject(Sounds);
  sounds.wake();
  for (let step = 1; step <= 8; step++) sounds.play('correct', step);
  expect(pitches().filter((_, index) => index % 2 === 0)).toEqual([523, 587, 659, 698, 784, 880, 988, 1047]);
  for (let i = 0; i < 16; i += 2) expect(pitches()[i + 1]!).toBeGreaterThan(pitches()[i]!);
});

test('a stopped sound starts with a tap: only the tick waits for it, and only the last one', () => {
  startState = 'suspended';
  const sounds = TestBed.inject(Sounds);
  sounds.wake();
  const context = contexts[0]!;
  expect(context.resume).toHaveBeenCalledTimes(1);
  sounds.play('tick');
  for (const sound of all.slice(1)) sounds.play(sound);
  expect(context.notes).toHaveLength(1);

  sounds.wake();
  sounds.play('tick');
  expect(context.resume).toHaveBeenCalledTimes(2);
  expect(context.notes).toHaveLength(2);
  expect(context.notes[0]!.stops).toHaveLength(2);
  expect(context.notes[1]!.stops).toHaveLength(1);

  context.state = 'running';
  sounds.wake();
  sounds.play('tick');
  sounds.play('correct');
  expect(context.resume).toHaveBeenCalledTimes(2);
  expect(context.notes).toHaveLength(5);
  expect(context.notes[1]!.stops).toHaveLength(1);
});

test('it vibrates for all but a right answer', () => {
  const sounds = TestBed.inject(Sounds);
  for (const sound of all) sounds.play(sound);
  expect(vibrate.mock.calls.map(([pattern]) => typeof pattern)).toEqual(['number', 'number', 'object', 'object', 'object']);
});

test('off is silent, also after a refresh, and on ticks at once', () => {
  let sounds = TestBed.inject(Sounds);
  expect(sounds.on()).toBe(true);
  expect(localStorage).toHaveLength(0);
  sounds.toggle();
  const refresh = () => {
    TestBed.resetTestingModule();
    sounds = TestBed.inject(Sounds);
  };
  for (const again of [() => {}, refresh]) {
    again();
    expect(sounds.on()).toBe(false);
    sounds.wake();
    for (const sound of all) sounds.play(sound);
    expect(contexts).toHaveLength(0);
    expect(vibrate).not.toHaveBeenCalled();
  }
  sounds.toggle();
  expect(sounds.on()).toBe(true);
  expect(contexts[0]!.notes).toHaveLength(1);
  expect(vibrate).toHaveBeenCalledTimes(1);
  refresh();
  expect(sounds.on()).toBe(true);
});

test.each<[string, () => void]>([
  ['has no sound and no vibration', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('navigator', {});
  }],
  ['refuses all of it', () => {
    const refuse = () => {
      throw new Error('refused');
    };
    vi.stubGlobal('AudioContext', class { constructor() { refuse(); } });
    vi.stubGlobal('navigator', { vibrate: refuse });
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
  }],
  ['does not let the sound go on', () => {
    startState = 'suspended';
    vi.spyOn(FakeContext.prototype, 'createGain').mockImplementation(() => {
      throw new Error('refused');
    });
  }],
])('nothing throws if the browser %s', (_name, prepare) => {
  prepare();
  const sounds = TestBed.inject(Sounds);
  sounds.wake();
  for (const sound of all) sounds.play(sound);
  sounds.toggle();
  expect(sounds.on()).toBe(false);
  sounds.toggle();
  expect(sounds.on()).toBe(true);
});
