import type { Card, FromRoom, Refusal, ToRoom } from './protocol.ts';

/** Remembers who you are for as long as this tab is open, so that a reload or a lost connection brings you back to your own monkey. */
function token(): string {
  const fresh = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');
  try {
    const kept = sessionStorage.getItem('enchimpment-token') ?? fresh;
    sessionStorage.setItem('enchimpment-token', kept);
    return kept;
  } catch { return fresh; }
}
const WAITS = [300, 1000, 2000, 4000, 8000]; // milliseconds before each new try

export async function makeRoom(): Promise<string> {
  const answer = await fetch('/api/rooms', { method: 'POST' });
  if (!answer.ok) throw new Error(`The rooms answered ${answer.status}`);
  return ((await answer.json()) as { code: string }).code;
}

/** The line to a room. It picks itself up again when the internet drops. */
export class Link {
  readonly code: string;
  private socket: WebSocket | null = null;
  private token = token();
  private tries = 0;
  private done = false;
  private beat: ReturnType<typeof setInterval>;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private card: () => Card;
  private hear: (m: FromRoom) => void;
  private lost: (why: Refusal | 'offline' | 'wobble') => void;

  /** `lost` hears "wobble" while it is trying again, and anything else once it has given up. */
  constructor(code: string, card: () => Card, hear: (m: FromRoom) => void, lost: (why: Refusal | 'offline' | 'wobble') => void) {
    this.code = code;
    this.card = card;
    this.hear = hear;
    this.lost = lost;
    this.beat = setInterval(() => this.send({ t: 'ping' }), 10_000);
    this.open();
  }

  private open() {
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${this.code}`);
    this.socket = socket;
    socket.addEventListener('open', () => this.send({ t: 'hello', token: this.token, card: this.card() }));
    socket.addEventListener('message', (e) => {
      if (this.done) return;
      const m = JSON.parse(e.data as string) as FromRoom;
      if (m.t === 'no') { this.close(); this.lost(m.why); return; }
      this.tries = 0;
      this.hear(m);
    });
    socket.addEventListener('close', () => {
      if (this.done || socket !== this.socket) return;
      const wait = WAITS[this.tries++];
      if (wait === undefined) { this.close(); this.lost('offline'); return; }
      this.lost('wobble');
      this.retry = setTimeout(() => this.open(), wait);
    });
  }

  send(message: ToRoom) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }

  close() {
    this.done = true;
    clearInterval(this.beat);
    clearTimeout(this.retry);
    this.socket?.close();
  }
}
