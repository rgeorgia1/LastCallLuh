import {
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from '../shared/protocol';

export { FightRoomDO } from './FightRoomDO';

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i]! % ROOM_CODE_ALPHABET.length]!;
  }
  return out;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, service: 'last-call-luh' });
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const code = generateRoomCode();
      console.log(JSON.stringify({ event: 'room_created', code }));
      return Response.json({ code }, { status: 201 });
    }

    const wsMatch = /^\/api\/rooms\/([A-Za-z0-9]{4})\/ws$/.exec(url.pathname);
    if (wsMatch) {
      const code = normalizeRoomCode(wsMatch[1] ?? '');
      if (!isValidRoomCode(code)) {
        return Response.json({ error: 'Invalid 4-character room code' }, { status: 400 });
      }
      const stub = env.FIGHT_ROOM.getByName(code);
      const doUrl = new URL(request.url);
      doUrl.searchParams.set('code', code);
      return stub.fetch(new Request(doUrl, request));
    }

    if (url.pathname.startsWith('/api/')) {
      return Response.json({ error: 'API route not found' }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
