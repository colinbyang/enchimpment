import { DurableObject } from 'cloudflare:workers';
import { BEAT, Room, tell, type Line } from '../net/room.ts';
import { CODE_LENGTH, LETTERS, isCode, type Refusal } from '../net/protocol.ts';

// The part of the website that runs on Cloudflare. The game's own files are served without it: only addresses under /api/ come here.
//   POST /api/rooms        makes a room and answers its code
//   GET  /api/rooms/CODE   opens a WebSocket to that room

interface Env { ROOMS: DurableObjectNamespace<RoomObject> }
const KEPT = 60_000;       // how long a new room waits for its first monkey
const LONGEST = 8000;      // characters in one message
const MOST_MESSAGES = 60;  // per second and line

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== url.host) return new Response('Not from here', { status: 403 }); // other websites cannot use the rooms
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      for (let i = 0; i < 8; i++) {
        const code = [...crypto.getRandomValues(new Uint32Array(CODE_LENGTH))].map((n) => LETTERS[n % LETTERS.length]).join('');
        if (await env.ROOMS.getByName(code).open(code)) return Response.json({ code });
      }
      return new Response('No free codes', { status: 503 });
    }
    const code = url.pathname.match(/^\/api\/rooms\/([A-Z]+)$/)?.[1];
    if (code && isCode(code) && request.headers.get('Upgrade') === 'websocket') return env.ROOMS.getByName(code).fetch(request);
    return new Response('Nothing here', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/** There is one of these for every room code, and Cloudflare makes sure that everyone with the same code reaches the same one. */
export class RoomObject extends DurableObject<Env> {
  private room: Room | null = null;
  private openUntil = 0;
  private beat: ReturnType<typeof setInterval> | null = null;

  /** Claims this code. Answers false if a room is already using it. */
  open(code: string): boolean {
    if (this.room && (!this.room.empty || Date.now() < this.openUntil)) return false;
    this.room = new Room(code, Date.now());
    this.openUntil = Date.now() + KEPT;
    return true;
  }

  override async fetch(): Promise<Response> {
    const { 0: theirs, 1: ours } = new WebSocketPair();
    ours.accept();
    const line: Line = {
      send: (text) => { try { ours.send(text); } catch { /* they just left */ } },
      close: () => { try { ours.close(1000); } catch { /* already closed */ } },
    };
    let id = 0;
    let [second, count] = [0, 0];
    const refuse = (why: Refusal) => { tell(line, { t: 'no', why }); line.close(); };
    ours.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string' || data.length > LONGEST) return;
      const now = Date.now();
      if (Math.floor(now / 1000) !== second) { second = Math.floor(now / 1000); count = 0; }
      if (++count > MOST_MESSAGES) return;
      if (id) { this.room?.hear(id, data, now); return; }
      let hello: { t?: unknown; token?: unknown; card?: unknown };
      try { hello = JSON.parse(data) ?? {}; } catch { return; }
      if (hello.t !== 'hello' || typeof hello.token !== 'string' || hello.token.length < 16 || hello.token.length > 64) return;
      if (!this.room) return refuse('missing');
      const answer = this.room.join(line, hello.token, hello.card, now);
      if (typeof answer !== 'number') return refuse(answer);
      id = answer;
      this.beat ??= setInterval(() => this.pulse(), BEAT);
    });
    const gone = () => { if (id) this.room?.leave(id, line); id = 0; };
    ours.addEventListener('close', () => { gone(); line.close(); });
    ours.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  private emptySince = 0;
  private pulse() {
    const now = Date.now();
    this.room?.advance(now);
    if (!this.room?.empty) { this.emptySince = 0; return; }
    this.emptySince ||= now;
    if (now - this.emptySince < 20_000) return; // someone may be reloading the page
    clearInterval(this.beat!);
    this.beat = null;
    this.room = null;
    this.emptySince = 0;
  }
}
