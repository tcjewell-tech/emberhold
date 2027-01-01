// Emberhold server: serves public/ and runs one authoritative match per room over WebSocket.
// Clients only send inputs and draw the snapshots they get back. A client that never names a room plays in MAIN,
// which speaks the same protocol the server always has.
import { createServer } from 'node:http';
import { readFile, stat, writeFile, rename, mkdir } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { networkInterfaces, hostname } from 'node:os';
import { isIP } from 'node:net';
import { createDeflateRaw, constants } from 'node:zlib';
import { WebSocketServer } from 'ws';
import {
  createGame, dailySeed, step, REWIND_TICKS, snapshot, applySandboxCommand, STRUCTS, TEAMS, TEAM_SIZE, PINGS, STAKES,
  ALL_HERO_IDS, HERO_ASPECTS, HERO_IDS, MAP_IDS, SCENARIO_IDS, ENEMIES, WORLD, teamOf, clamp, num,
} from './public/sim.js';
import { botInput, RESERVE } from './public/bots.js';
import {
  createRoomManager, createLeaderboard, sanitizeMutators, diffMutators, summarizeRoom, rematchStatus, formatRoomCode, computeRunScore, validateRoomName, MUTATOR_DEFAULTS,
} from './public/rooms.js';
import { createReplayRecorder, exportReplay } from './public/replay.js';
import { createDraft, draftAct, draftTick, draftGone, draftView } from './public/draft.js';
import { evaluateScenarioMedal } from './public/scenarios.js';
import { decodeForge, forgeOpts } from './public/challenge-forge.js';
import {
  applyCampaignAction, campaignActionError, campaignOrderWord, evaluateCampaignOutcome, getMission, loadMissionPacks, missionHeroes, readAction, sanitizeCampaignLaunch,
} from './public/campaign.js';
import {
  applyExpeditionAction, createExpedition, expeditionActionError, finishStage, isoWeek, readExpeditionAction, scoreExpedition, setOut, stagePlan,
} from './public/expedition.js';

const PUBLIC = join(import.meta.dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.mp4': 'video/mp4',
};
const TICK = 1 / 60;
const SLOTS = TEAMS.length * TEAM_SIZE;
const VOLLEYS = 3; // shoot orders a seat may have waiting: enough for a jittery line to bunch a fast gun's, no more
const FLOOD = 1000; // messages one connection may send per heartbeat; a real client sends about 150
const MAIN = 'MAIN'; // the room of every client that never asks for another
const LAG_TICKS = 60; // an aimTick further behind the server than this is no picture a player is looking at (a hidden tab draws none)
const REPLAY_TICKS = 60 * 60 * 30; // half an hour of a room's match is kept for its replay
const PASS_TRIES = 5; // wrong passcodes per room, or missing room codes, per address in one passWindow
// An aim of 2^52 or more is the same bearing, but the gun's spread is too small to change it there: wrap it first.
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const cell = (c) => (c && Number.isInteger(c.cx) && Number.isInteger(c.cy) ? { cx: c.cx, cy: c.cy } : null);
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const point = (p) => (record(p) && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= WORLD.w && p.y >= 0 && p.y <= WORLD.h ? { x: p.x, y: p.y } : null);
const heroPick = (kind, aspect) => (ALL_HERO_IDS.includes(kind) && (aspect === undefined || Number.isInteger(aspect) && aspect >= 0 && aspect < HERO_ASPECTS[kind].length)
  ? { kind, aspect: aspect ?? 0 } : null);
const goodKey = (k) => typeof k === 'string' && k.length <= 64 && k.trim().length > 0;
// One line, no control or direction-override characters, at most 24 code points: as rooms.js cleans a member's name.
const nameOf = (v) => (typeof v === 'string' ? Array.from(v.slice(0, 96).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().replace(/\s+/g, ' ')).slice(0, 24).join('').trim() : '');
const daily = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '');
// A Daily Run is ranked only near its own day (any time zone's), so nobody can fill tomorrow's board tonight.
const today = (d) => Math.abs(Date.parse(`${d}T12:00:00Z`) - Date.now()) <= 36 * 3600e3;
const HOUSE_RULES = ['teams', 'startScrap', 'dayLength', 'pvp', 'botDifficulty']; // the mutators that make a match easier or harder
const teamsIn = (opts, game) => (game?.citadel || opts.citadel ? 1 : opts.mutators?.teams ?? TEAMS.length);
/** Whether nobody may sit on this team: a match of fewer teams has no such team, and a mission's players all keep its one hold. */
const shut = (team, opts, game) => (opts.campaign ? team !== getMission(opts.campaign.missionId).team : team >= teamsIn(opts, game));
const SANDBOX_ENEMIES = 512; // on the field at once in a sandbox, as many as it lets a player place: a late wave asks for tens of thousands, and every room shares this process
const ROOM_ORDERS = 120; // draft and Waystation orders one connection may send per heartbeat: each that works is told to the whole room
const CAMPAIGN_ORDERS = 8; // campaign actions a player may have waiting for the sim

/** Everything a client sends is untrusted: rebuild its input from scratch with known types. */
function readInput(m, seat, rt) {
  seat.held = { mx: clamp(num(m.mx), -1, 1), my: clamp(num(m.my), -1, 1), aim: angle(num(m.aim)), use: m.use === true };
  if (m.shoot === true) seat.shots = Math.min(seat.shots + 1, VOLLEYS);
  if (m.sprint === true) seat.sprint = true;
  if (m.q === true) seat.q = true;
  if (m.r === true) seat.r = true;
  if (Number.isInteger(m.pick) && m.pick >= 0 && m.pick < 3) seat.pick = m.pick;
  if (m.reroll === true) seat.reroll = true;
  if (PINGS.includes(m.ping)) { // a call to the team's bots: one of the known words, or it is dropped
    seat.ping = m.ping;
    seat.pingPos = point(m.pingPos); // a spot off the map drops the spot, not the call
  }
  // The server tick of the picture the player aimed at, for lag-compensated hits; held with the aim it came with.
  seat.aimTick = rt.game?.lagComp && Number.isInteger(m.aimTick) && m.aimTick <= rt.tickCount && rt.tickCount - m.aimTick <= LAG_TICKS ? m.aimTick : null;
  if (Number.isSafeInteger(m.seq) && m.seq > 0) seat.seq = m.seq; // echoed in snapshots so the client can tell lag from error
  if (seat.orders.length >= 32) return;
  const build = cell(m.build), remove = cell(m.remove);
  if (build && typeof m.build.type === 'string' && Object.hasOwn(STRUCTS, m.build.type)) seat.orders.push({ seq: seat.seq, build: { type: m.build.type, ...build } });
  if (remove) seat.orders.push({ seq: seat.seq, remove });
}

/** words: campaign actions the sim has not had yet. They are the seat's own, so a player who leaves takes them along and fills up nobody else's. */
const newSeat = (ws, key, playerName) => ({
  ws, key, playerName, held: {}, sprint: false, q: false, r: false, ping: null, pingPos: null, aimTick: null, pick: null, reroll: false, shots: 0, seq: 0, orders: [], words: [],
});

/**
 * The last input of this seat's whose orders the sim has tried. Held keys, Q and R are taken up by the very next
 * tick, so for them hearing an input is acting on it; but orders wait their turn at one a tick, and an input is
 * not done until its orders have left the queue. A client that sees its order done and no structure there knows
 * it was refused.
 */
const doneTo = (seat) => (seat.orders.length ? seat.orders[0].seq - 1 : seat.seq);

/**
 * A browser names the page that opened a WebSocket in its Origin header and lets any page open one, so without
 * this a site the player visits could join, flood or restart a match bound to this computer. No Origin is a
 * non-browser client (a test), which the bind already decides about. DNS rebinding passes it: see ownHost.
 */
function sameSite({ origin, req }) {
  if (!origin) return true;
  try {
    return new URL(origin).host === String(req.headers.host).toLowerCase();
  } catch {
    return false; // e.g. "null" from a file:// page
  }
}

const NAMES = new Set(['localhost', hostname().toLowerCase(), `${hostname().toLowerCase()}.local`]);

/**
 * DNS rebinding: a site can point its own name at this computer, and its page's requests then carry that name
 * as Host and as Origin, so sameSite lets them in. A Host that is an IP address or one of this computer's own
 * names cannot be a rebound page's, so only those are served. Skipped on a public host (Render), where a name
 * is how everyone arrives and anyone may connect anyway.
 */
function ownHost(host) {
  try {
    const name = new URL(`http://${host}`).hostname;
    return isIP(name.replace(/^\[|\]$/g, '')) > 0 || NAMES.has(name);
  } catch {
    return false; // missing or malformed Host
  }
}

/** Test aid: hold each message back as a slow, uneven line would. Order is kept, as TCP keeps it. */
function slowLine(ms, jitter) {
  let due = 0;
  const waiting = [];
  return (deliver) => {
    if (!ms && !jitter) return deliver();
    due = Math.max(due, performance.now() + ms + Math.random() * jitter);
    waiting.push(deliver);
    // Each timer delivers the oldest message waiting, not its own: two that fall due in the same millisecond may fire in either order.
    setTimeout(() => waiting.shift()(), due - performance.now());
  };
}

/** The match a MAIN join asks for. Whoever starts the match picks its mode; a mutator sets what a flag leaves out. */
function mainPlan(req) {
  const raw = record(req.mutators) ? req.mutators : null, mut = raw && sanitizeMutators(raw);
  const citadel = req.citadel === true || !!mut?.citadel;
  const march = req.march === true || !!mut?.march; // never endless, never the day's run
  const endless = !citadel && !march && (req.endless === true || !!mut?.endless);
  const mode = {
    endless, citadel,
    stake: Number.isInteger(req.stake) && req.stake >= 0 && req.stake < STAKES.length ? req.stake : mut?.stake ?? 0,
    daily: march ? '' : daily(req.daily) || (mut?.daily ?? ''),
  };
  const opts = { ...mode }, diff = raw ? diffMutators(raw) : {};
  if (citadel) delete diff.endless; // createGame also reads the mutators on replay
  if (march) opts.march = true; // not in mode: begin() lays mode over the state, where s.march is the Cradle itself
  if (mode.daily) delete diff.map; // the day's match is the same for everyone
  else if (MAP_IDS.includes(req.map)) opts.map = req.map;
  if (Object.keys(diff).length) opts.mutators = diff; // only what differs, so the Stake still sets the day's length
  return { opts, mode, seed: mut?.seed ?? null, anyMap: req.map === '' && !march && !mode.daily };
}

/**
 * newGame is injectable so tests can start from a prepared match.
 * grace: seconds an empty match is kept, so a dropped connection is not the end of it.
 * hostWait: seconds a Waystation waits for a host who is not ready, once everybody else is.
 * beat: ms between heartbeats; a connection silent for a whole beat is dropped.
 * lag, jitter: simulate a slow line (round-trip ms, plus up to jitter ms each way) to try the game under internet conditions.
 * anyHost: serve any Host name (a public host reached by its domain); otherwise only IP addresses and this computer's names.
 * trustProxy: the server sits behind an edge that names the real client in cf-connecting-ip (Render's): take a client's
 *   address from it. Never set it on a server reached directly, where a client could write that header itself.
 * maxRooms: rooms that may exist at once, MAIN included.
 * maxPerIp, maxRoomsPerIp: active connections and non-MAIN rooms created by one address.
 * passWindow: ms from an address's first wrong guess until its allowance resets.
 * leaderboardPath: a JSON file the Daily and Scenario boards are kept in across restarts; null keeps them in memory only.
 */
export async function startServer({
  port = 3000, host = '127.0.0.1', seed = Date.now() & 0x7fffffff, newGame = createGame,
  grace = 60, hostWait = 60, beat = 5000, maxClients = 40, lag = 0, jitter = 0, anyHost = false, trustProxy = false, maxRooms = 32, leaderboardPath = null,
  maxPerIp = 10, maxRoomsPerIp = 6, passWindow = 60_000,
} = {}) {
  await loadMissionPacks(); // before any campaign match is made
  const manager = createRoomManager({ maxRooms });
  const runtimes = new Map(); // room code -> the room's match and everything about it that is not the manager's
  const files = new Map(); // static asset cache: name -> { etag, body }, revalidated against mtime/size
  const passFails = new Map(); // "room address" -> { count, until }
  const leaderboard = createLeaderboard();
  const known = (req) => anyHost || ownHost(req.headers.host);
  // Whose guesses are whose. Behind a proxy every socket comes from the proxy, so one player's wrong guesses would
  // shut the door on everyone: there the address is the one in cf-connecting-ip, which the edge (Cloudflare, in
  // front of Render) always writes itself. No other header is read: a client can write true-client-ip or the head
  // of x-forwarded-for, and each made-up address would be a new allowance. Without the header it is the socket's.
  const addrOf = (req) => (trustProxy && String(req.headers['cf-connecting-ip'] ?? '').trim().slice(0, 45)) || req.socket.remoteAddress || '';
  const boot = crypto.randomUUID(); // every match's name starts with it, so a returning player's match can be told from one of an earlier server's
  let closing = false, saving = Promise.resolve(), matches = 0;

  if (leaderboardPath) {
    try {
      if ((await stat(leaderboardPath)).size <= 4 << 20) leaderboard.loadJSON(await readFile(leaderboardPath, 'utf8')); // a damaged file loads nothing
      else { // too large to trust: set it aside, so the first save does not overwrite it with an empty board
        await rename(leaderboardPath, `${leaderboardPath}.too-large`);
        console.error(`The leaderboard file was over 4 MB and was set aside as ${leaderboardPath}.too-large`);
      }
    } catch { /* no file yet */ }
  }

  /** Written whole to a temporary file and renamed over the old one, so a crash never leaves half a board. */
  function saveBoard() {
    if (!leaderboardPath) return;
    for (const board of leaderboard.listBoards()) { // a new Daily board every day: keep a week of them, or the file grows for ever
      const old = board.startsWith('daily:') ? Date.now() - Date.parse(`${board.slice(6)}T12:00:00Z`) > 8 * 86400e3
        : board.startsWith('expedition:') && board.slice(11) < isoWeek(Date.now() - 35 * 86400e3); // and five weeks of the Weekly Expedition
      if (old) for (const e of leaderboard.getBoard(board)) leaderboard.remove(e.id);
    }
    const text = JSON.stringify(leaderboard.toJSON()), tmp = `${leaderboardPath}.${process.pid}.tmp`;
    saving = saving.then(async () => {
      await mkdir(dirname(leaderboardPath), { recursive: true });
      await writeFile(tmp, text);
      await rename(tmp, leaderboardPath);
    }).catch((err) => console.error(`Could not save the leaderboard: ${err.message}`));
  }

  function addRoom(rec, ownerAddr = null) {
    const rt = {
      code: rec.code, rec, game: null, plan: null, idle: null, paused: false, seats: new Map(), skipVotes: new Set(),
      recorder: null, liveReplay: null, replayData: null, tickCount: 0, owed: 0, heroChoices: new Map(), lastBroadcast: 0,
      matchRecorded: false, match: null, scenarioId: null, clients: new Set(), ownerAddr, memberIds: new Map(), nextMemberId: 1,
      campaign: null, // the launch of a campaign room's mission
      draft: null, // the draft before the room's next match: { d, plan, keys (member key -> slot), late, sent }
      expedition: null, weekly: false, ready: new Set(), // an Expedition room's run, whether it is the week's, and the seats ready to leave the Waystation
      late: null, // while only the host is not ready: when the run goes on without them, and its timer
      waits: new Map(), // member key -> when this Waystation stops waiting for them, set as their line first drops at it
      last: [], // slot -> the key that last sat there in this match: whose seat in a fallen team it is
      ends: new Map(), // member key -> { slot, end }: how the match before this one ended for them, for one whose line was down (keepEnd)
      kicked: new Set(), // keys of the players removed while their line was down, who have not been told yet
    };
    runtimes.set(rec.code, rt);
    return rt;
  }
  const main = addRoom(manager.createRoom({ code: MAIN, name: 'Main' })); // hostless: nobody can configure or kick in it
  /**
   * May this connection's address open one more room? The room it would close by leaving does not count, and at the
   * limit the room that has stood empty longest gives way: a page that reloads has a new key, so it leaves such rooms behind.
   */
  function roomFor(ws) {
    const own = [...runtimes.values()].filter((rt) => rt.ownerAddr === ws.addr && !(rt === ws.rt && rt.clients.size === 1));
    if (own.length < maxRoomsPerIp) return true;
    const [empty] = own.filter((rt) => !rt.clients.size).sort((a, b) => a.rec.lastActiveAt - b.rec.lastActiveAt); // last touched as its last member went
    if (empty) dropRoom(empty);
    return Boolean(empty);
  }

  const playersIn = (rt) => (rt === main ? rt.seats.size : rt.rec.members.size);
  /** The open match is over: whoever takes a seat now starts the next one, as they would with none running. */
  const ended = (rt) => rt === main && rt.game?.phase === 'over';
  const statusOf = (rt) => (!rt.game || ended(rt) ? 'lobby' : rt.game.phase === 'over' ? 'over' : 'playing');
  const publicRooms = () => manager.listPublic().map((r) => {
    const rt = runtimes.get(r.code);
    if (!rt) return r;
    const status = statusOf(rt), idle = rt === main && status === 'lobby';
    const set = (idle || (rt.game && fixed(rt))) && { mutators: { ...r.mutators, map: idle ? '' : rt.game.map } }; // not a map the host chose, and none yet in an idle open match
    return { ...r, ...(rt === main && { players: playersIn(rt) }), status, ...set, ...(rt.expedition && { expedition: rt.expedition.stage + 1 }) };
  }).filter((r) => r.code === MAIN || runtimes.get(r.code)?.rec.members.size || r.status !== 'lobby'); // an empty lobby is only kept for its host to come back to
  const boardView = (board, limit) => {
    const name = typeof board === 'string' ? board.slice(0, 80) : '';
    return { board: name, entries: leaderboard.getBoard(name, { limit }), boards: leaderboard.listBoards() };
  };

  async function loadPublic(name) {
    const file = join(PUBLIC, name), info = await stat(file);
    const etag = `W/"${info.size}-${Math.trunc(info.mtimeMs)}"`;
    const cached = files.get(name);
    if (cached && cached.etag === etag) return cached;
    const entry = { etag, body: await readFile(file) };
    files.set(name, entry);
    return entry;
  }

  const http = createServer(async (req, res) => {
    if (!known(req)) return res.writeHead(403).end();
    const [path, query = ''] = req.url.split('?');
    if (path === '/api/rooms' || path === '/api/leaderboard') {
      if (req.method !== 'GET') return res.writeHead(405).end();
      const q = new URLSearchParams(query);
      const body = path === '/api/rooms' ? { rooms: publicRooms() } : boardView(q.get('board') ?? '', q.has('limit') ? Number(q.get('limit')) : undefined);
      return res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(body));
    }
    // Only literal filenames directly in public/ or image assets inside public/assets/ are served.
    const name = path === '/' ? 'index.html' : path.slice(1);
    if (req.method !== 'GET' || !/^(?:[\w-]+\.(?:html|js|css|webmanifest|ico|png|svg|webp|mp4)|assets\/[\w-]+\.(?:png|webp|svg|ico))$/.test(name)) return res.writeHead(404).end();
    try {
      const { etag, body } = await loadPublic(name);
      if (req.headers['if-none-match']?.split(',').some((t) => t.trim() === etag)) {
        return res.writeHead(304, { etag, 'cache-control': 'no-cache' }).end();
      }
      const head = { 'content-type': MIME[extname(name)], etag, 'cache-control': 'no-cache' };
      if (extname(name) === '.mp4') { // Safari plays a video only from a server that answers byte ranges
        head['accept-ranges'] = 'bytes';
        const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(req.headers['if-range'] ? '' : req.headers.range ?? '') ?? [];
        if (from || to) {
          const start = from ? Number(from) : Math.max(0, body.length - Number(to)), end = from && to ? Math.min(Number(to), body.length - 1) : body.length - 1;
          if (start > end) return res.writeHead(416, { 'content-range': `bytes */${body.length}` }).end();
          return res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${body.length}` }).end(body.subarray(start, end + 1));
        }
      }
      res.writeHead(200, head).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });

  // Snapshots are the whole state as JSON. Each one is nearly the same as the last, so one
  // deflate stream per player takes about 700 KB/s down to about 40. It is done here rather than
  // by the WebSocket's own compression, which some hosts' proxies strip (Render's does).
  const wss = new WebSocketServer({ server: http, maxPayload: 2048, verifyClient: (info) => known(info.req) && sameSite(info) });
  const humans = (rt) => Array.from({ length: SLOTS }, (_, i) => rt.seats.has(i));
  const post = (ws, text) => ws.down(() => {
    if (ws.readyState !== 1) return;
    ws.z.write(`${text}
`);
    ws.z.flush(constants.Z_SYNC_FLUSH, () => {
      if (ws.readyState === 1 && ws.out.length) ws.send(Buffer.concat(ws.out.splice(0)));
    });
  });
  const send = (ws, msg) => post(ws, JSON.stringify(msg));
  const deny = (ws, why) => send(ws, { t: 'denied', why, reason: why });

  /** What a member sees of a room: never its passcode, nor anyone's key. */
  const roomView = (rt, ws) => ({
    ...summarizeRoom(rt.rec), players: playersIn(rt), status: statusOf(rt), scenario: rt.scenarioId, expedition: !!rt.expedition,
    host: !!ws?.key && ws.key === rt.rec.hostKey, rematch: { ...rematchStatus(rt.rec), voted: rt.rec.rematchVotes.has(ws?.key), ...(hostAway(rt) && { held: true }) },
    members: [...[...rt.rec.members].map(([key, member]) => ({
      id: rt.memberIds.get(key), playerName: member.playerName, host: key === rt.rec.hostKey,
      slot: [...rt.seats].find(([, seat]) => seat.key === key)?.[0] ?? null,
    })), ...[...rt.rec.away].filter(([key]) => !rt.rec.members.has(key)).map(([key, place]) => ({ // listed, so that the host can let them go
      id: rt.memberIds.get(key), playerName: `${place.playerName} (away)`, host: false, slot: place.slot < 0 ? null : place.slot,
    }))].sort((a, b) => a.id - b.id),
    seats: [...rt.seats].sort(([a], [b]) => a - b).map(([slot, seat]) => ({ slot, playerName: seat.playerName, host: !!seat.key && seat.key === rt.rec.hostKey })),
  });
  const lobby = (rt, ws) => {
    const { game } = rt, away = held(rt, ws?.key), ready = [...rt.ready, ...[...rt.rec.away.values()].filter((p) => p.slot >= 0 && !p.waits).map((p) => p.slot)]; // nobody waits for those
    const opts = game ? rt.plan.opts : rt === main ? {} : fixed(rt) ? rt.plan?.opts ?? {} : roomPlan(rt).opts;
    return {
      t: 'lobby', humans: humans(rt), running: game !== null, over: ended(rt), match: rt.match, endless: game?.endless ?? false,
      citadel: game?.citadel ?? false, march: game?.march !== undefined, stake: game?.stake ?? 0, daily: game?.daily ?? '', paused: rt.paused,
      drafted: game !== null && rt.plan.drafted === true, // this match, whatever the room's rules say of the next
      out: ended(rt) ? TEAMS.map(() => false) : game && game.phase !== 'over' && !rt.campaign ? game.teams.map((T) => !T.alive) : TEAMS.map((_, k) => shut(k, opts, game)),
      ...(rt.expedition && game && { expedition: { ...rt.expedition, ready, away, ...(rt.late && { leaves: Math.ceil((rt.late.until - performance.now()) / 1000) }) } }),
      names: Object.fromEntries([...rt.seats].map(([slot, seat]) => [slot, seat.playerName])), // here and not in a snapshot: a replay and a kept end carry no names
      away, room: rt.code, heroChoices: Object.fromEntries(rt.heroChoices), ...(rt !== main && { info: roomView(rt, ws) }),
      ...(ws && (waiting(rt) || rt.draft) && { seat: ws.slot }), // the seat they wait or draft in; -1 for none
    };
  };
  function tellRoom(rt) {
    watchHost(rt); // whatever changed, the room hears of it here
    rt.clients.forEach((ws) => send(ws, lobby(rt, ws)));
  }

  /** A room's next match follows its mutators as they stand now, so the host's changes apply from the next one. */
  function roomPlan(rt) {
    const mut = rt.rec.mutators, mode = { endless: mut.endless, citadel: mut.citadel, stake: mut.stake, daily: mut.daily };
    const diff = diffMutators(mut);
    delete diff.draftPick; // the room's business, not the match's
    return { opts: Object.keys(diff).length ? { ...mode, mutators: diff } : { ...mode }, mode, seed: mut.seed };
  }
  /** A room whose match is not made from its mutators: MAIN, a scenario's, a campaign's and an Expedition's. */
  const fixed = (rt) => rt === main || !!rt.scenarioId || !!rt.campaign || !!rt.expedition;
  const replan = (rt) => (fixed(rt) ? rt.plan : roomPlan(rt));

  /** The seed a plan's match is made from: the Daily Run's own, a mutator's, or the server's next. */
  const seedOf = (plan) => (plan.opts.daily ? dailySeed(plan.opts.daily) : plan.seed ?? seed++);

  /** Does this room draft before a match? MAIN, a scenario and a campaign never do. */
  const drafts = (rt) => !fixed(rt) && rt.rec.mutators.draftPick;
  /** Seats taken in a room that drafts, waiting for the draft to be started. */
  const waiting = (rt) => !rt.game && !rt.draft && drafts(rt);

  /** The next match: at once, or through a draft first. */
  function play(rt, plan) {
    if (!drafts(rt) || !rt.seats.size) return begin(rt, plan);
    keepEnd(rt);
    const gameSeed = seedOf(plan), teams = teamsIn(plan.opts, null);
    for (const seat of [...rt.seats.values()]) if (rt.game) send(seat.ws, { t: 'left' }); // from the last match's end screen back to the room
    for (const [slot, seat] of rt.seats) if (teamOf(slot) >= teams) unseat(rt, seat.ws); // the host cut their team
    endGame(rt);
    manager.clearRematchVotes(rt.code);
    const players = [...rt.seats].map(([slot, seat]) => ({ slot, name: seat.playerName, choice: rt.heroChoices.get(slot) }));
    rt.draft = { d: createDraft({ seed: gameSeed, teams, players }), plan: { ...plan, seed: gameSeed }, keys: new Map([...rt.seats].map(([slot, seat]) => [seat.key, slot])), late: new Set([...rt.clients].filter((ws) => ws.slot < 0)), sent: '' };
  }

  /** What has changed of the draft goes to everyone in the room. */
  function tellDraft(rt, everyone = false) {
    const { d } = rt.draft, sig = JSON.stringify(draftView(d));
    if (!everyone && sig === rt.draft.sent) return;
    rt.draft.sent = sig;
    for (const ws of rt.clients) send(ws, { t: 'draft', view: draftView(d, ws.slot) });
  }

  /** The draft is made: the match starts on the map voted, with the heroes picked, and whoever was in the room without a seat gets a bot's. */
  function drafted(rt) {
    const { d, plan, late } = rt.draft;
    rt.draft = null;
    for (const [slot, pick] of Object.entries(d.picks)) rt.heroChoices.set(Number(slot), { ...pick });
    for (const ws of rt.clients) send(ws, { t: 'draft', view: null });
    begin(rt, { ...plan, drafted: true, opts: { ...plan.opts, map: d.map } });
    for (const [slot, seat] of rt.seats) send(seat.ws, { t: 'joined', slot });
    for (const ws of [...late].sort((a, b) => (b.wish >= 0) - (a.wish >= 0))) { // whoever has a seat to come back to goes first
      if (ws.slot >= 0 || !rt.clients.has(ws) || [...rt.seats.values()].some((seat) => seat.key === ws.key)) continue;
      const crew = (k) => [...rt.seats.keys()].filter((slot) => teamOf(slot) === k).length;
      const free = Array.from({ length: teamsIn(plan.opts, rt.game) * TEAM_SIZE }, (_, i) => i).filter((i) => !rt.seats.has(i) && !held(rt, ws.key).includes(i));
      const [slot] = free.includes(ws.wish) ? [ws.wish] : free.sort((a, b) => crew(teamOf(a)) - crew(teamOf(b)) || a % TEAM_SIZE - b % TEAM_SIZE);
      if (slot === undefined) continue;
      sit(rt, ws, slot, ws.key);
      send(ws, { t: 'joined', slot });
    }
    tellRoom(rt);
  }

  /** The seat a player gets: a challenge has one hero for its player, and every other seat is a bot's. */
  const seatIn = (rt, slot) => (Number.isInteger(rt.game?.scenarioProgress?.slot) ? rt.game.scenarioProgress.slot : slot);

  /** Every way into a seat. One key holds one seat: another connection that has one with it gives it up. */
  function sit(rt, ws, slot, key, playerName = rt.rec.members.get(key)?.playerName ?? 'Player') {
    for (const [at, seat] of key ? [...rt.seats] : []) {
      if (seat.key !== key || seat.ws === ws) continue;
      if (at === slot) seat.ws.slot = -1; // so its close does not give the seat away
      else unseat(rt, seat.ws);
      seat.ws.terminate();
    }
    clearTimeout(rt.idle);
    rt.idle = null;
    rt.rec.away.delete(key);
    ws.slot = slot;
    rt.last[slot] = key;
    rt.seats.set(slot, newSeat(ws, key, playerName));
  }

  /** The live connections of an address. */
  const linesOf = (addr) => [...wss.clients].filter((o) => o.addr === addr && o.readyState === 1).length;
  /** The seats kept for players whose line dropped, but not the one of whoever has this key. */
  const held = (rt, key) => [...rt.rec.away].flatMap(([k, place]) => (k !== key && place.slot >= 0 ? [place.slot] : []));

  /**
   * A member's line dropped. Their place (the seat, the room for one more, the host's crown) is kept until one deadline, whoever else
   * comes or goes; the host may let it go before that (Kick). A Waystation waits for them until the deadline of their first drop there
   * and no later, so that a line that comes and goes does not keep the others for ever.
   */
  function hold(rt, ws) {
    const { key, slot } = ws, { away, members } = rt.rec, now = performance.now(), camp = rt.expedition?.status === 'waystation';
    if (away.has(key)) return; // they were back in the room but not in the seat
    const kept = [...runtimes.values()].flatMap((r) => [...r.rec.away.values()]).filter((p) => p.addr === ws.addr).length;
    if (kept + linesOf(ws.addr) >= maxPerIp) return; // an address takes up no more places than it may have connections, or one could fill a room by coming and going
    const first = camp ? rt.waits.get(key) : undefined, until = first > now ? first : now + grace * 1000;
    if (camp && !first) rt.waits.set(key, until);
    const host = isHost(ws) && ![...away.values()].some((p) => p.host); // whoever wears it for an away host only minds it
    const place = { addr: ws.addr, slot, until, host, ended: ws.kept, rules: ws.rules, ready: camp && rt.ready.has(slot), waits: camp && slot >= 0 && !rt.ready.has(slot) && !(first <= now), playerName: members.get(key)?.playerName ?? 'Player' };
    away.set(key, place);
    setTimeout(() => away.get(key) === place && release(rt, key), until - now).unref();
  }
  const forget = (rt, key) => (rt.memberIds.delete(key), rt.ends.delete(key));
  /** Nobody waits for this dropped player any more. False if nobody did. */
  function release(rt, key) {
    if (!rt.rec.away.delete(key)) return false;
    if (!rt.rec.members.has(key)) forget(rt, key);
    resolveReady(rt);
    recheckRematch(rt); // the host was all a full vote waited for
    tellRoom(rt);
    return true;
  }
  /** When the last dropped player's place is given up, or 0 with nobody away. */
  const lastHold = (rt) => Math.max(0, ...[...rt.rec.away.values()].map((place) => place.until));

  /** Back in the room during a draft, on a new connection: their seat in it is theirs again. */
  function redraft(rt, ws) {
    const slot = rt.draft.keys.get(ws.key);
    if (slot === undefined) return ws.wish = rt.rec.away.get(ws.key)?.slot, void rt.draft.late.add(ws);
    sit(rt, ws, slot, ws.key);
    draftGone(rt.draft.d, slot, false);
  }

  /** The host starts a drafting room's match, once somebody is seated. */
  function startDraft(ws) {
    const rt = ws.rt;
    if (!isHost(ws)) return deny(ws, 'not_host');
    if (!waiting(rt) || !rt.seats.size) return deny(ws, 'bad');
    play(rt, roomPlan(rt));
    tellRoom(rt);
    tellDraft(rt, true);
  }

  /** A player's vote, pointed-at hero, ban or pick. The draft refuses what is not theirs to do. */
  function draftCmd(ws, m) {
    const rt = ws.rt;
    if (!rt.draft || ws.slot < 0) return deny(ws, 'bad');
    if (++ws.orders > ROOM_ORDERS) return deny(ws, 'busy');
    if (!draftAct(rt.draft.d, ws.slot, { type: m.action, map: m.map, kind: m.kind, aspect: m.aspect })) return deny(ws, 'turn');
    tellDraft(rt, true); // a chosen hero is in its owner's view alone, so the shared one does not show the change
  }

  /** The match of the run's present stage. The seats stay as they are. */
  function beginStage(rt) {
    const { match } = rt;
    rt.ready.clear();
    rt.waits.clear();
    for (const place of rt.rec.away.values()) place.ready = false; // for the Waystation behind us
    begin(rt, { ...stagePlan(rt.expedition), mode: null });
    if (rt.expedition.stage) rt.match = match; // a run is one match to a player whose line dropped, whichever stage it has reached
  }
  /** A run from its first stage: the week's own, or one of the server's choosing. */
  function beginRun(rt) {
    rt.expedition = createExpedition(rt.weekly ? { week: isoWeek(Date.now()) } : { seed: seed++ });
    beginStage(rt);
  }
  /** The host, gone from this match's end screen to the room's rules (Main menu), with the seat they left. */
  const atRules = (rt) => [...rt.clients].find((ws) => isHost(ws) && ws.slot < 0 && ws.rules?.match === rt.match);
  const hostAway = (rt) => [...rt.rec.away.values()].some((place) => place.host && place.slot < 0 && place.rules?.match === rt.match);
  /** What a room plays when its players ask for another match. A host at the rules comes along in the old seat. */
  function again(rt) {
    const host = atRules(rt), slot = host?.rules.slot;
    if (host && !rt.seats.has(slot) && !held(rt, host.key).includes(slot)) sit(rt, host, slot, host.key);
    if (rt.expedition) beginRun(rt);
    else play(rt, replan(rt));
    if (host?.slot >= 0 && !rt.draft) send(host, { t: 'joined', slot });
  }
  /** The same from a timer, where a fault is no one message's: the other rooms play on. */
  function tryAgain(rt, next = again) {
    try {
      next(rt);
    } catch (err) {
      console.error(`Room ${rt.code}'s next match could not be made:`, err);
    }
    tellRoom(rt);
  }
  /** All who are still seated have voted: whoever went from the end screen (a host at the rules, a player in the Theater) gets `grace` to come back and vote, and then the match begins. */
  function waitHost(rt) {
    if (!rt.rec.rematchVotes.size) return;
    const { match, rec } = rt, ready = () => rt.match === match && rt.seats.size && [...rt.seats.values()].every((seat) => rec.rematchVotes.has(seat.key));
    if (!ready()) return;
    setTimeout(() => {
      if (ready()) tryAgain(rt);
    }, grace * 1000).unref();
  }
  /** Off to the next stage once every seated player is ready; a leaver may have been the last one waited for. */
  function resolveReady(rt) {
    if (rt.expedition?.status !== 'waystation' || !rt.seats.size || [...rt.rec.away.values()].some((place) => place.waits) || rt.ready.size < rt.seats.size) return;
    nextStage(rt);
  }
  function nextStage(rt) {
    rt.expedition = setOut(rt.expedition);
    beginStage(rt);
  }
  /** Nobody can Kick the host. So once they are all a Waystation waits for, the run goes on after `hostWait`, and the host keeps seat and crown. */
  function watchHost(rt) {
    const late = [...rt.seats].filter(([slot]) => !rt.ready.has(slot));
    const on = rt.expedition?.status === 'waystation' && rt.seats.size > 1 && late.length === 1 && late[0][1].key === rt.rec.hostKey && ![...rt.rec.away.values()].some((place) => place.waits);
    if (!on) return stopWatch(rt);
    rt.late ??= { until: performance.now() + hostWait * 1000, timer: setTimeout(() => tryAgain(rt, nextStage), hostWait * 1000).unref() };
  }
  function stopWatch(rt) {
    clearTimeout(rt.late?.timer);
    rt.late = null;
  }

  /**
   * A match that is over gives way to the next: its end is kept for each of its players, and sent to one who comes back later on a new
   * line. For those still seated too: a dead line is found out only some seconds on. The browser knows which ends it has counted.
   */
  function keepEnd(rt) {
    if (rt === main || !rt.matchRecorded) return;
    rt.matchRecorded = false; // once, before anybody changes seats
    const crew = [...[...rt.seats].map(([slot, seat]) => [seat.key, slot]), ...[...rt.rec.away].filter(([, place]) => !place.ended).map(([key, place]) => (place.ended = true, [key, place.slot]))].filter(([, slot]) => slot >= 0);
    if (!crew.length) return;
    for (const seat of rt.seats.values()) seat.ws.kept = true; // until we hear from them: a dead line's place must keep this end, as an away player's does
    const outcome = rt.game.campaign ? outcomeOf(rt) : undefined;
    const end = `${JSON.stringify({ match: rt.match, drafted: rt.plan.drafted === true, weekly: rt.weekly, outcome }).slice(0, -1)},"s":${snapshot(rt.game)}}`;
    for (const [key, slot] of crew) rt.ends.set(key, { slot, end });
  }

  function begin(rt, plan) {
    keepEnd(rt);
    if (plan.anyMap) plan = { ...plan, opts: { ...plan.opts, map: MAP_IDS[seed % MAP_IDS.length] } }; // Random, for a rematch too: seeds count up, so no map comes twice in a row
    const opts = { ...plan.opts };
    if (rt.heroChoices.size) opts.heroChoices = Object.fromEntries(rt.heroChoices);
    const gameSeed = seedOf(plan);
    Object.assign(rt, { plan, paused: false, matchRecorded: false, match: `${boot} ${++matches}`, recorder: null, liveReplay: null });
    rt.last = Array.from({ length: SLOTS }, (_, i) => rt.seats.get(i)?.key);
    rt.skipVotes.clear();
    for (const [slot, seat] of rt.seats) { // the host cut a team (or made it a Citadel) since the last match: its players go back to hero select
      seat.words.length = 0; // meant for the last match
      if (!shut(teamOf(slot), opts, null)) continue;
      unseat(rt, seat.ws);
      send(seat.ws, { t: 'left' });
    }
    rt.game = newGame(gameSeed, opts);
    if (plan.mode) Object.assign(rt.game, plan.mode);
    // Sandbox commands change the match outside step(), so a sandbox is not recorded.
    if (rt.game.sandbox !== true) {
      try {
        rt.recorder = createReplayRecorder({ seed: gameSeed, opts, header: { room: rt.code, scenario: rt.scenarioId }, maxTicks: REPLAY_TICKS });
      } catch { /* options the format cannot hold: play on without a replay */ }
    }
    if (rt !== main) manager.clearRematchVotes(rt.code);
  }

  function endGame(rt) {
    keepEnd(rt);
    if (rt.draft) for (const ws of rt.clients) send(ws, { t: 'draft', view: null });
    Object.assign(rt, { game: null, match: null, paused: false, recorder: null, liveReplay: null, draft: null });
    rt.skipVotes.clear();
    if (rt === main) rt.heroChoices.clear(); // MAIN starts afresh, as it always has
  }

  /** [votes, voters] for skipping the day. Who is out of the match only watches: they have no button, and are not waited for. */
  function skipTally(rt) {
    const voters = [...rt.seats.keys()].filter((slot) => !rt.game.heroes[slot].out);
    return [voters.filter((slot) => rt.skipVotes.has(slot)).length, voters.length];
  }

  function unseat(rt, ws) {
    if (rt.draft) draftGone(rt.draft.d, ws.slot, true);
    rt.seats.delete(ws.slot);
    rt.skipVotes.delete(ws.slot);
    rt.ready.delete(ws.slot);
    ws.slot = -1;
  }

  function markEvents(recorder, tick, game, wave, eclipse, nextId) {
    if (game.wave > wave) recorder.recordEvent(tick, 'wave', { wave: game.wave });
    if (game.eclipse && game.eclipse !== eclipse) recorder.recordEvent(tick, 'eclipse', { eclipse: game.eclipse, wave: game.wave });
    // Enemy and FX ids share the sim's monotonic counter, even when an older entry expires this tick.
    if (game.nextId === nextId) return;
    for (const e of game.enemies) if (e.id >= nextId && ENEMIES[e.type]?.boss && !e.mini) {
      recorder.recordEvent(tick, 'boss', { type: e.type, wave: game.wave });
    }
    for (const fx of game.fx) if (fx.id >= nextId && (fx.kind === 'capture' || fx.kind === 'shrine')) {
      recorder.recordEvent(tick, 'capture', { kind: fx.kind, team: fx.team });
    }
  }

  const maySkip = (game) => game?.phase === 'day' && game.campaign?.clock !== 'held'; // a mission that holds the day waits for its objective

  /** Leaving on purpose: a bot takes the hero over, and a match with nobody left in it, nor on the way back to it, ends at once. */
  function leaveMatch(rt, ws) {
    unseat(rt, ws);
    if (rt.seats.size) return resolveReady(rt);
    if (!held(rt).length) return endGame(rt);
    rt.paused = false;
    linger(rt, lastHold(rt));
  }

  function dropRoom(rt) {
    clearTimeout(rt.idle);
    stopWatch(rt);
    runtimes.delete(rt.code);
    manager.deleteRoom(rt.code);
  }

  /** Nobody is seated. Bots play on for a while in case the last player's line only dropped. Only sitting down moves the deadline: a visitor does not. */
  function linger(rt, until = performance.now() + grace * 1000) {
    rt.idle ??= setTimeout(() => {
      rt.idle = null;
      if (rt !== main && !rt.clients.size) return dropRoom(rt);
      endGame(rt);
      tellRoom(rt);
    }, until - performance.now());
  }

  function removeMember(rt, ws) {
    if (rt === main || !ws.key || [...rt.clients].some(o => o.key === ws.key)) return false;
    if (!rt.rec.away.has(ws.key)) forget(rt, ws.key);
    return manager.leaveRoom(rt.code, ws.key);
  }
  /** A member left: the votes already in may now be enough. */
  const recheckRematch = (rt) => {
    if (rt === main || !rt.clients.size || rt.game?.phase !== 'over') return;
    if (!rematchStatus(rt.rec).ready || hostAway(rt)) return waitHost(rt);
    tryAgain(rt);
  };

  /** Out of the room the connection is in, on purpose. A room nobody is left in, nor on the way back to, goes at once. */
  function exitRoom(ws) {
    const rt = ws.rt;
    if (ws.slot >= 0) leaveMatch(rt, ws);
    rt.clients.delete(ws);
    if (rt !== main) {
      if (removeMember(rt, ws)) release(rt, ws.key); // the host's crown passes on
      if (!rt.clients.size && rt.rec.away.size) linger(rt, lastHold(rt));
      if (!rt.clients.size && !rt.idle) return dropRoom(rt);
      recheckRematch(rt);
    }
    tellRoom(rt);
  }

  function enter(ws, rt, key) {
    if (ws.rt) exitRoom(ws);
    Object.assign(ws, { rt, key });
    rt.clients.add(ws);
    if (rt !== main && !rt.memberIds.has(key)) rt.memberIds.set(key, rt.nextMemberId++);
  }

  function toMain(ws, msg) {
    const moved = ws.rt !== main;
    if (moved) enter(ws, main, '');
    send(ws, msg);
    if (moved) tellRoom(main);
    else send(ws, lobby(main, ws));
  }

  function failures(key, now) {
    const entry = passFails.get(key);
    return entry && entry.until > now ? entry : { count: 0, until: now + passWindow };
  }

  /** Into the room a code names, past its passcode and capacity. Answers the client either way; true if it got in. */
  function enterRoom(ws, m) {
    const code = formatRoomCode(m.code);
    if (code === ws.rt.code) return send(ws, { t: 'roomJoined', room: roomView(ws.rt, ws) }), true;
    if (code === MAIN) return toMain(ws, { t: 'roomJoined', room: roomView(main, ws) }), true;
    // Wrong passcodes are counted for the room and the address, not the connection: a new socket is no new allowance.
    // So are codes that name no room, for the address alone: an unlisted room is not to be found by trying them all.
    const tries = `${code} ${ws.addr}`, misses = `? ${ws.addr}`;
    const now = performance.now(), wrong = failures(tries, now), missing = failures(misses, now);
    if (Math.max(wrong.count, missing.count) >= PASS_TRIES) return deny(ws, 'slow_down'), false;
    const rt = runtimes.get(code);
    if (!rt) {
      missing.count++;
      passFails.set(misses, missing);
      return deny(ws, 'missing'), false;
    }
    if (!goodKey(m.key)) return deny(ws, 'key'), false;
    // Removed while their line was down: the page asks for its old place by itself. It is told once, and after that it is the player who asks.
    if (ws.rt === main && ws.slot < 0 && rt.kicked.delete(m.key)) return send(ws, { t: 'kicked', room: code }), false;
    const res = manager.joinRoom(code, { key: m.key, passcode: m.passcode, playerName: m.playerName });
    if (!res.ok) {
      if (res.error === 'passcode' && m.passcode) { // with none it only asked whether the room is locked
        wrong.count++;
        passFails.set(tries, wrong);
      }
      return deny(ws, res.error), false;
    }
    enter(ws, rt, m.key);
    const place = rt.rec.away.get(m.key);
    if (place?.host) manager.transferHost(rt.code, m.key);
    ws.rules = place?.rules;
    if (place?.slot < 0) rt.rec.away.delete(m.key); // a seat is kept until they sit in it
    if (rt.draft) redraft(rt, ws);
    send(ws, { t: 'roomJoined', room: roomView(rt, ws) });
    const last = rt.ends.get(m.key);
    if (last && ws.missed !== last) { // once for each line: it is a whole snapshot, and a line may come and go in a room its key stays in
      ws.missed = last;
      post(ws, `{"t":"missed","slot":${last.slot},${last.end.slice(1)}`); // before anything of the match running now
    }
    if (place?.host) recheckRematch(rt); // a full vote may have waited for them
    tellRoom(rt);
    if (rt.draft) tellDraft(rt, true);
    return true;
  }

  function createRoom(ws, m) {
    if (!goodKey(m.key)) return deny(ws, 'key');
    if (m.passcode !== undefined && (typeof m.passcode !== 'string' || m.passcode.length > 64)) return deny(ws, 'bad');
    if (!roomFor(ws)) return deny(ws, 'rooms');
    const rec = manager.createRoom({ name: m.name, passcode: m.passcode ?? '', public: m.public, mutators: m.mutators, hostKey: m.key });
    if (!rec) return deny(ws, 'full');
    manager.joinRoom(rec.code, { key: m.key, passcode: m.passcode ?? '', playerName: m.playerName });
    const rt = addRoom(rec, ws.addr);
    enter(ws, rt, m.key);
    send(ws, { t: 'roomJoined', room: roomView(rt, ws) });
    tellRoom(rt);
  }

  /** A solo room of its own: a challenge from scenarios.js, a player's own (`forge`), the tutorial (a Citadel), or the sandbox. */
  function startScenario(ws, m) {
    const id = m.id;
    if (id !== 'tutorial' && id !== 'sandbox' && id !== 'forge' && !SCENARIO_IDS.includes(id)) return deny(ws, 'bad');
    const forge = id === 'forge' ? decodeForge(m.code) : null; // the server reads the code itself: a client's idea of it counts for nothing
    if (forge && !forge.ok) return deny(ws, 'bad');
    if (!goodKey(m.key)) return deny(ws, 'key');
    if (!roomFor(ws)) return deny(ws, 'rooms');
    const rec = manager.createRoom({ name: id, public: false, hostKey: m.key, mutators: { maxPlayers: 1 } }); // unlisted, and nobody else fits
    if (!rec) return deny(ws, 'full');
    manager.joinRoom(rec.code, { key: m.key, playerName: m.playerName });
    const rt = addRoom(rec, ws.addr);
    rt.scenarioId = id;
    enter(ws, rt, m.key);
    let slot = Number.isInteger(m.slot) && m.slot >= 0 && m.slot < TEAM_SIZE ? m.slot : 0, opts;
    if (id === 'sandbox') {
      opts = { sandbox: true, ...(MAP_IDS.includes(m.map) && { map: m.map }) };
      if (record(m.heroChoices) || Array.isArray(m.heroChoices)) {
        for (let i = 0; i < SLOTS; i++) {
          const c = Object.hasOwn(m.heroChoices, i) ? m.heroChoices[i] : null, pick = record(c) && heroPick(c.kind, c.aspect);
          if (pick) rt.heroChoices.set(i, pick);
        }
      }
    } else if (forge) opts = forgeOpts(forge.def, record(m.pick) && heroPick(m.pick.kind, m.pick.aspect));
    else opts = id === 'tutorial' ? { citadel: true, scenario: 'tutorial' } : { scenario: id };
    // A challenge is ranked, so its seed is the server's: a seed of the player's choosing could be tried until one was easy.
    begin(rt, { opts, mode: null, seed: !forge && !SCENARIO_IDS.includes(id) && Number.isInteger(m.seed) && m.seed >= 0 && m.seed <= 0x7fffffff ? m.seed : null });
    slot = seatIn(rt, slot);
    sit(rt, ws, slot, m.key);
    send(ws, { t: 'roomJoined', room: roomView(rt, ws), scenario: id });
    send(ws, { t: 'joined', slot });
    tellRoom(rt);
  }

  const isHost = (ws) => ws.rt !== main && !!ws.key && ws.key === ws.rt.rec.hostKey;

  /**
   * Begins a mission in a campaign room. Whoever is seated keeps their place in the crew: a mission may be on another
   * team than the last, so each seat and each hero chosen moves to the same place on that team.
   */
  function launchMission(rt, launch) {
    keepEnd(rt);
    const first = getMission(launch.missionId).team * TEAM_SIZE, seats = [...rt.seats], picks = [...rt.heroChoices];
    rt.seats.clear();
    rt.heroChoices.clear();
    for (const [slot, pick] of picks) if (mayPlay(launch, pick)) rt.heroChoices.set(first + slot % TEAM_SIZE, pick);
    for (const [slot, seat] of seats) {
      seat.ws.slot = first + slot % TEAM_SIZE;
      seat.orders.length = 0; // cells of the last mission's hold
      rt.seats.set(seat.ws.slot, seat);
    }
    for (const place of rt.rec.away.values()) if (place.slot >= 0) place.slot = first + place.slot % TEAM_SIZE; // and the seats kept for dropped players
    if (launch.heroKind) rt.heroChoices.set(launch.slot, { kind: launch.heroKind, aspect: launch.aspect });
    const { act, title } = getMission(launch.missionId);
    rt.campaign = launch;
    rt.rec.campaign = { missionId: launch.missionId, act, title, difficulty: launch.difficulty, travelerPack: launch.travelerPack };
    begin(rt, { opts: { campaign: launch }, mode: null, seed: null });
    for (const [slot, seat] of rt.seats) send(seat.ws, { t: 'joined', slot });
  }
  /** The campaign keeps to the five of the chronicle unless the Traveler's Pack is on, and then to those the mission lets in. */
  const mayPlay = (launch, pick) => missionHeroes(getMission(launch.missionId), launch.travelerPack).includes(pick.kind);

  /** A mission in a room of its own, which friends may join; or, from a campaign room's host, that room's next one. */
  function startCampaign(ws, m) {
    const launch = sanitizeCampaignLaunch(m);
    if (!launch) return deny(ws, 'bad');
    if (ws.rt.campaign) {
      if (!isHost(ws)) return deny(ws, 'not_host');
      const rt = ws.rt, taken = [...rt.seats.keys(), ...held(rt, ws.key)].map((slot) => slot % TEAM_SIZE);
      const k = ws.slot >= 0 ? ws.slot % TEAM_SIZE : [launch.slot % TEAM_SIZE, 0, 1, 2, 3, 4].find((i) => !taken.includes(i));
      if (k === undefined) return deny(ws, 'full');
      if (ws.slot < 0) sit(rt, ws, k, ws.key);
      // The room keeps its listing and passcode; the rest of the launch is the new mission's, with no fewer seats than players.
      const maxPlayers = Math.max(launch.maxPlayers, summarizeRoom(rt.rec).players);
      manager.updateConfig(rt.code, ws.key, { mutators: { maxPlayers } });
      launchMission(rt, { ...launch, slot: launch.slot - launch.slot % TEAM_SIZE + k, maxPlayers, public: rt.rec.public });
      return tellRoom(rt);
    }
    if (!goodKey(m.key)) return deny(ws, 'key');
    if (m.passcode !== undefined && (typeof m.passcode !== 'string' || m.passcode.length > 64)) return deny(ws, 'bad');
    if (!roomFor(ws)) return deny(ws, 'rooms'); // only a new room counts: the next mission above reuses this one
    const passcode = m.passcode ?? '';
    const rec = manager.createRoom({ name: getMission(launch.missionId).title, passcode, public: launch.public, hostKey: m.key, mutators: { maxPlayers: launch.maxPlayers } });
    if (!rec) return deny(ws, 'full');
    manager.joinRoom(rec.code, { key: m.key, passcode, playerName: m.playerName });
    const rt = addRoom(rec, ws.addr);
    enter(ws, rt, m.key);
    sit(rt, ws, launch.slot, m.key);
    rt.campaign = launch;
    send(ws, { t: 'roomJoined', room: roomView(rt, ws), campaign: launch.missionId });
    launchMission(rt, launch);
    tellRoom(rt);
  }

  /**
   * A player's campaign action. While the match runs it waits at their seat as a word and goes to the sim as the next input of
   * that hero's (tick), so a replay has it. After the end there is no next input, so it is done at once.
   */
  function campaignAction(ws, m) {
    const rt = ws.rt, { game } = rt, action = readAction(typeof m.action === 'string' ? { type: m.action, call: m.call } : m.action);
    const answer = (error, more) => send(ws, { t: 'campaignResult', action: action?.type ?? null, ok: !error, ...(error && { error }), ...more });
    const error = rt.paused ? 'paused' : campaignActionError(game, ws.slot, action, isHost(ws));
    if (error) return answer(error);
    if (game.phase !== 'over') {
      const { words } = rt.seats.get(ws.slot);
      if (words.length >= CAMPAIGN_ORDERS) return answer('busy');
      words.push(campaignOrderWord(action));
      return answer(null);
    }
    const { ok, type, ...more } = applyCampaignAction(game, ws.slot, action, isHost(ws));
    answer(null, more);
    if (type === 'requestNext') launchMission(rt, sanitizeCampaignLaunch({ ...rt.campaign, missionId: more.missionId, travelerPack: game.campaign.travelerPack }));
    // shortcut: a stretch played again after a defeat is not recorded: the replay ends at the defeat. Record a second one if that matters.
    else if (type === 'retryCheckpoint') {
      rt.matchRecorded = false;
      manager.clearRematchVotes(rt.code);
    }
    tellRoom(rt);
  }

  /** An Expedition run in a room of its own, which friends may join. */
  function startExpedition(ws, m) {
    if (!goodKey(m.key)) return deny(ws, 'key');
    if (m.passcode !== undefined && (typeof m.passcode !== 'string' || m.passcode.length > 64)) return deny(ws, 'bad');
    if (!roomFor(ws)) return deny(ws, 'rooms');
    const maxPlayers = Number.isInteger(m.maxPlayers) ? clamp(m.maxPlayers, 1, TEAM_SIZE) : 1, passcode = m.passcode ?? '';
    const rec = manager.createRoom({
      name: m.weekly === true ? 'Weekly Expedition' : 'Expedition', passcode, public: maxPlayers > 1 && m.public === true, hostKey: m.key, mutators: { citadel: true, maxPlayers },
    });
    if (!rec) return deny(ws, 'full');
    manager.joinRoom(rec.code, { key: m.key, passcode, playerName: m.playerName });
    const rt = addRoom(rec, ws.addr);
    enter(ws, rt, m.key);
    rt.weekly = m.weekly === true;
    sit(rt, ws, Number.isInteger(m.slot) && m.slot >= 0 && m.slot < TEAM_SIZE ? m.slot : 0, m.key);
    const pick = heroPick(m.kind, m.aspect);
    if (pick) rt.heroChoices.set(ws.slot, pick);
    beginRun(rt);
    send(ws, { t: 'roomJoined', room: roomView(rt, ws), expedition: true });
    send(ws, { t: 'joined', slot: ws.slot });
    tellRoom(rt);
  }

  /** A Waystation order: one's own hero's reforging, the host's purchases, or being ready to leave. */
  function expeditionAction(ws, m) {
    const rt = ws.rt, action = readExpeditionAction(m.action);
    const error = ++ws.orders > ROOM_ORDERS ? 'busy' : expeditionActionError(rt.expedition, ws.slot, action, isHost(ws));
    send(ws, { t: 'expeditionResult', action: action?.type ?? null, ok: !error, ...(error && { error }) });
    if (error) return;
    const more = rt.late && isHost(ws);
    if (more) stopWatch(rt); // the host is there after all: tellRoom starts the wait afresh
    if (action.type === 'ready') {
      if (rt.ready.has(ws.slot) === action.on) return more ? tellRoom(rt) : undefined; // "More time"
      if (action.on) rt.ready.add(ws.slot);
      else rt.ready.delete(ws.slot);
      resolveReady(rt);
    } else rt.expedition = applyExpeditionAction(rt.expedition, ws.slot, action);
    tellRoom(rt);
  }

  function roomConfig(ws, m) {
    if (!isHost(ws)) return deny(ws, 'not_host');
    if (ws.rt.scenarioId) return deny(ws, 'scenario'); // a solo room stays solo
    if (ws.rt.campaign && m.mutators !== undefined) return deny(ws, 'campaign'); // the mission sets the rules
    if (ws.rt.expedition && m.mutators !== undefined) return deny(ws, 'expedition'); // and the run
    const patch = {};
    for (const k of ['mutators', 'name', 'public']) if (m[k] !== undefined) patch[k] = m[k];
    const wasWaiting = waiting(ws.rt);
    if (!manager.updateConfig(ws.rt.code, ws.key, patch)) return deny(ws, m.name === undefined || validateRoomName(m.name) ? 'crowd' : 'bad'); // a good name: then it was the seats
    if (wasWaiting && !drafts(ws.rt)) for (const seat of [...ws.rt.seats.values()]) unseat(ws.rt, seat.ws); // the draft was switched off: choose again, which starts the match
    tellRoom(ws.rt);
  }

  /** Choose one's own next hero. Only an unseated room host can also set free slots. */
  function selectHero(ws, m) {
    const pick = heroPick(m.kind, m.aspect), rt = ws.rt;
    if (!pick || !Number.isInteger(m.slot) || m.slot < 0 || m.slot >= SLOTS) return deny(ws, 'bad');
    if (ws.slot >= 0) {
      if (m.slot !== ws.slot) return deny(ws, 'taken');
    } else {
      if (rt === main) return deny(ws, 'not_host');
      if (rt.seats.has(m.slot) || held(rt, ws.key).includes(m.slot)) return deny(ws, 'taken');
      if (!isHost(ws)) return deny(ws, 'not_host');
    }
    if (rt.campaign && !mayPlay(rt.campaign, pick)) return deny(ws, 'canon');
    rt.heroChoices.set(m.slot, pick);
    tellRoom(rt);
  }

  /** Out of the room, or out of the place it keeps for a dropped player. */
  function kick(ws, m) {
    if (!isHost(ws)) return deny(ws, 'not_host');
    const rt = ws.rt;
    const target = Number.isInteger(m.targetId) ? [...rt.memberIds].find(([, id]) => id === m.targetId)?.[0]
      : typeof m.targetKey === 'string' ? m.targetKey : Number.isInteger(m.slot) ? rt.seats.get(m.slot)?.key ?? [...rt.rec.away].find(([, place]) => place.slot === m.slot)?.[0] : undefined;
    if (!target) return deny(ws, 'missing');
    if (target === ws.key) return deny(ws, 'self');
    const place = rt.rec.away.get(target);
    if (place?.host && !rt.rec.members.has(target)) { // the host's own: a stand-in may stop waiting for them and free the seat, but the crown is theirs until the deadline
      Object.assign(place, { slot: -1, waits: false });
      resolveReady(rt);
      return tellRoom(rt);
    }
    const away = release(rt, target);
    if (away && !rt.rec.members.has(target)) rt.kicked.add(target);
    if (!manager.kick(rt.code, ws.key, target) && !away) return deny(ws, 'missing');
    for (const o of [...rt.clients]) if (o.key === target) toMain(o, { t: 'kicked', room: rt.code });
  }

  function rematch(ws) {
    const rt = ws.rt;
    if (rt === main) return deny(ws, 'no_room'); // MAIN has Play again
    if (rt.game?.phase !== 'over' || rt.expedition?.status === 'waystation') return deny(ws, 'not_over'); // a run goes on from its Waystation
    const status = manager.voteRematch(rt.code, ws.key);
    if (!status) return deny(ws, 'member');
    if (status.ready && !hostAway(rt)) again(rt); // same seats, same mutators, same heroes (or a new draft)
    else waitHost(rt);
    tellRoom(rt);
    if (rt.draft) tellDraft(rt, true);
  }

  /** Only a sandbox match, and only its one human: in any other match a command would be cheating. */
  function sandboxCmd(ws, m) {
    const rt = ws.rt;
    if (rt.game?.sandbox !== true || ws.slot < 0 || rt.seats.size !== 1 || rt.seats.get(ws.slot)?.ws !== ws) {
      return send(ws, { t: 'error', error: 'sandbox_forbidden' });
    }
    if (++ws.orders > ROOM_ORDERS) return send(ws, { t: 'error', error: 'busy' }); // a late wave takes a while to draw up
    send(ws, { ...applySandboxCommand(rt.game, ws.slot, m.cmd), t: 'sandboxResult' });
  }

  /** A live match's replay is made at most every few seconds however often it is asked for: it costs a whole export. */
  function getReplay(ws) {
    if (ws.bufferedAmount + ws.z.writableLength > 256 * 1024) return send(ws, { t: 'error', error: 'slow_down' }); // the last one is still on its way
    const now = performance.now(), rt = ws.rt;
    if (now - ws.replayAt < 1000) return send(ws, { t: 'error', error: 'rate_limited' });
    ws.replayAt = now;
    if (rt.recorder?.tickCount() && !(now - rt.liveReplay?.at < 5000)) rt.liveReplay = { at: now, text: exportReplay(rt.recorder) };
    send(ws, { t: 'replay', code: rt.code, replay: rt.recorder?.tickCount() ? rt.liveReplay.text : rt.replayData });
  }

  /**
   * key: a secret the client made up. Showing it again takes the seat back from a connection that died unnoticed.
   * match: the match a player is coming back to after a dropped line. If it is gone they are told so, not started a new one.
   */
  function join_(ws, request) {
    let { slot, key } = request;
    const back = typeof request.match === 'string' ? request.match : '';
    if (!Number.isInteger(slot) || slot < 0 || slot >= SLOTS) return deny(ws, 'bad');
    if (ws.slot >= 0 && !waiting(ws.rt)) return deny(ws, 'seated');
    if (back && !back.startsWith(boot)) return deny(ws, 'restarted');
    if (request.code !== undefined && formatRoomCode(request.code) !== ws.rt.code && !enterRoom(ws, request)) return;
    if (ws.slot >= 0 && !waiting(ws.rt)) return deny(ws, 'seated'); // a host's way in may have begun the match a full vote waited for, with them in it
    const rt = ws.rt, game = ended(rt) && !back ? null : rt.game;
    if (rt.draft) return deny(ws, ws.slot >= 0 ? 'seated' : 'draft'); // back in the seat they draft in (redraft); a newcomer watches, and gets one when the match starts
    key = rt === main ? (typeof key === 'string' ? key.slice(0, 64) : '') : ws.key; // in a room, the key it was let in with
    const kept = back && game ? rt.rec.away.get(key)?.slot ?? -1 : -1; // the next mission may have moved it to another team
    slot = seatIn(rt, kept >= 0 ? kept : slot);
    const old = rt.seats.get(slot), ours = Boolean(key) && old?.key === key;
    if (back && back !== rt.match && !ours && kept < 0) return deny(ws, 'ended'); // a seat still held for them goes on into the next match
    if (old && !ours || held(rt, key).includes(slot)) return deny(ws, 'taken');
    const plan = game ? rt.plan : rt === main ? mainPlan(request) : replan(rt);
    if (shut(teamOf(slot), plan.opts, game)) return deny(ws, 'out');
    if (game && game.phase !== 'over' && !game.teams[teamOf(slot)].alive && !(back && key && rt.last[slot] === key)) return deny(ws, 'out'); // one who watches their lost match may come back to it
    const pick = heroPick(request.kind, request.aspect);
    if (pick && (!rt.campaign || mayPlay(rt.campaign, pick))) rt.heroChoices.set(slot, pick);
    if (waiting(rt)) { // a drafting room: take a seat (or move to another) and wait for the host to start
      if (ws.slot >= 0) unseat(rt, ws);
      sit(rt, ws, slot, key);
      return tellRoom(rt);
    }
    if (!game && request.match === '') return; // back to a seat that waited for a draft, which is off: nobody asked for a match
    if (!game) rt.expedition ? beginRun(rt) : begin(rt, plan); // a run everybody left is over; whoever starts the match picks its mode
    slot = seatIn(rt, slot); // of the match just made
    const ready = kept === slot && rt.rec.away.get(key).ready; // they had said so before their line dropped
    sit(rt, ws, slot, key, rt === main ? nameOf(request.playerName) : undefined);
    if (rt.seats.size > 1) rt.paused = false;
    send(ws, { t: 'joined', slot });
    if (game?.campaign && rt.matchRecorded) send(ws, outcomeOf(rt)); // back after the mission ended: the debrief, and the win for their save
    if (ready) {
      rt.ready.add(slot);
      resolveReady(rt);
    }
    tellRoom(rt);
  }

  function handle(ws, m) {
    switch (m.t) {
      case 'join': return join_(ws, m);
      case 'listRooms': return send(ws, { t: 'rooms', rooms: publicRooms() });
      case 'createRoom': return createRoom(ws, m);
      case 'joinRoom': return void enterRoom(ws, m);
      case 'leaveRoom': return toMain(ws, { t: 'leftRoom' });
      case 'roomConfig': return roomConfig(ws, m);
      case 'selectHero': return selectHero(ws, m);
      case 'kick': return kick(ws, m);
      case 'rematchVote': return rematch(ws);
      case 'startScenario': return startScenario(ws, m);
      case 'startCampaign': return startCampaign(ws, m);
      case 'campaignAction': return campaignAction(ws, m);
      case 'startExpedition': return startExpedition(ws, m);
      case 'expeditionAction': return expeditionAction(ws, m);
      case 'sandboxCmd': return sandboxCmd(ws, m);
      case 'startDraft': return startDraft(ws);
      case 'draft': return draftCmd(ws, m);
      case 'getLeaderboard': return send(ws, { t: 'leaderboard', ...boardView(m.board, m.limit) });
      case 'getReplay': return getReplay(ws);
    }
    const rt = ws.rt, { game, seats } = rt;
    if (ws.slot < 0) return;
    if (m.t === 'input' && !rt.paused) readInput(m, seats.get(ws.slot), rt);
    else if (m.t === 'pause' && seats.size === 1 && game && game.phase !== 'over') {
      rt.paused = !rt.paused;
      if (rt.paused) {
        for (const seat of seats.values()) {
          seat.held = { mx: 0, my: 0, aim: seat.held.aim ?? 0, use: false };
          seat.shots = 0;
          seat.sprint = seat.q = seat.r = false;
          seat.ping = seat.pingPos = seat.aimTick = null;
          seat.pick = null;
          seat.reroll = false;
          seat.orders.length = 0;
        }
      }
      tellRoom(rt);
    } else if (m.t === 'skipDay' && !rt.paused && maySkip(game)) {
      if (rt.skipVotes.has(ws.slot)) rt.skipVotes.delete(ws.slot);
      else rt.skipVotes.add(ws.slot);
    } else if (m.t === 'leave') {
      if (game?.phase === 'over' && isHost(ws)) ws.rules = { slot: ws.slot, match: rt.match };
      leaveMatch(rt, ws);
      if (rt.seats.size && rt.rec.rematchVotes.size) waitHost(rt);
      send(ws, { t: 'left' });
      tellRoom(rt);
    } else if (m.t === 'restart' && rt !== main) rematch(ws); // in a room, Play again is a vote
    else if (m.t === 'restart' && game?.phase === 'over') {
      begin(rt, rt.plan);
      tellRoom(rt);
    }
  }

  wss.on('connection', (ws, req) => {
    ws.on('error', () => {}); // e.g. an oversized message; ws then closes the socket and 'close' cleans up
    const addr = addrOf(req);
    if (wss.clients.size > maxClients || linesOf(addr) >= maxPerIp) return ws.close(1013, 'full');
    Object.assign(ws, {
      slot: -1, alive: true, msgs: 0, orders: 0, addr, replayAt: -1e9, missed: null, rules: null, rt: null, key: '',
      up: slowLine(lag / 2, jitter), down: slowLine(lag / 2, jitter), z: createDeflateRaw(), out: [],
    });
    ws.z.on('data', (chunk) => ws.out.push(chunk));
    enter(ws, main, '');
    send(ws, lobby(main, ws));
    ws.on('pong', () => (ws.alive = true));
    ws.on('message', (data) => ws.up(() => {
      if (ws.readyState !== 1) return; // held back by a simulated slow line past its own close
      ws.alive = true;
      ws.kept = false;
      if (++ws.msgs > FLOOD) return ws.terminate();
      let m;
      try {
        m = JSON.parse(data);
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      try {
        handle(ws, m);
      } catch (err) {
        console.error('A message could not be handled:', err); // one bad message must not take every match down
      }
    }));
    ws.on('close', (code) => {
      ws.z.close();
      if (closing || !ws.rt) return;
      const rt = ws.rt, seated = ws.slot >= 0;
      rt.clients.delete(ws);
      // 1001: the page was closed or reloaded. Only one with a seat leaves its key to the next page (client.js, kept and spare).
      const gone = !seated && (code === 1001 || [...rt.clients].some((o) => o.key === ws.key)); // or the same player is here on another line
      if (rt !== main && !gone) hold(rt, ws);
      let changed = removeMember(rt, ws);
      if (seated) {
        unseat(rt, ws); // a bot takes the hero over (or a draft stops waiting for them)
        if (!rt.seats.size && rt.rec.mutators.maxPlayers > 1) rt.paused = false; // a room of one stands still until its player is back, or the room goes
        else resolveReady(rt);
        changed = true;
      }
      if (changed && rt.seats.size) recheckRematch(rt); // once they are out of their seat, or the next match would count on them
      if (changed) tellRoom(rt);
      if (!rt.seats.size && (seated || (rt !== main && !rt.clients.size))) linger(rt);
    });
  });

  const heart = setInterval(() => {
    const now = performance.now();
    for (const [key, entry] of passFails) if (entry.until <= now) passFails.delete(key);
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate(); // not a word, nor an answer to the last ping: the line is dead
      else {
        Object.assign(ws, { alive: false, msgs: 0, orders: 0 });
        ws.ping();
      }
    }
  }, beat);

  /**
   * A player's gun fires once for each `shoot` order, not for as long as a trigger is held: the client sends an order
   * with every volley it draws, so both sides count the same shots however the line treats the press and the release.
   * The sim still paces them. An order waits (as `fire` held down) until the hero's own cooldown lets the volley go,
   * so sending orders faster than the gun fires gains nothing.
   */
  function tick(rt) {
    const { game, seats } = rt;
    const [votes, voters] = skipTally(rt), skip = voters > 0 && maySkip(game) && votes === voters; // counted each tick, so a voter who leaves may settle it
    let crewed = 0; // bitmask of teams with a human on them
    for (const [i, seat] of seats) {
      crewed |= 1 << teamOf(i);
      seat.prevCd = game.heroes[i].fireCd;
    }
    const inputs = game.heroes.map((h) => {
      const seat = seats.get(h.i);
      if (!seat) return botInput(game, h.i, true, crewed & (1 << h.team) ? RESERVE : 0); // bots build on every team, but leave a human's team its reserve
      if (!h.alive || h.stun > 0 || game.phase === 'over') seat.shots = 0; // it cannot fire: what it asked for lapses, and does not go off when it gets up
      const inp = { ...seat.held, fire: seat.shots > 0, sprint: seat.sprint, q: seat.q, r: seat.r, ping: seat.ping, pick: seat.pick, reroll: seat.reroll, ...seat.orders.shift() };
      if (seat.pingPos) inp.pingPos = seat.pingPos;
      if (seat.words.length && !inp.ping) inp.ping = seat.words.shift(); // a call of the player's own goes first, a tick ahead
      // The sim counts in ticks ago (rewindHitCheck), and an aim held over goes stale a tick at a time. Only a gun is judged in the past.
      const ago = seat.aimTick === null ? 0 : rt.tickCount - seat.aimTick;
      if (inp.fire && ago > 0 && ago <= LAG_TICKS) inp.aimTick = Math.min(ago, REWIND_TICKS);
      if (skip) inp.skipDay = true;
      seat.pick = null;
      seat.reroll = false;
      seat.sprint = seat.q = seat.r = false;
      seat.ping = seat.pingPos = null;
      return inp;
    });
    const recorder = rt.recorder, n = recorder?.tickCount();
    const room = SANDBOX_ENEMIES - game.enemies.length, held = game.sandbox === true && game.spawn.length > room ? game.spawn.splice(Math.max(0, room)) : null;
    if (recorder && game.phase !== 'over' && recorder.recordTick(n, inputs)) {
      const { wave, eclipse, nextId } = game, alive = game.teams.map(T => T.alive);
      step(game, recorder.getLastInputs(), TICK);
      markEvents(recorder, n, game, wave, eclipse, nextId);
      for (let k = 0; k < alive.length; k++) if (alive[k] && !game.teams[k].alive) {
        recorder.recordEvent(n, 'ember', { team: k, wave: game.wave });
      }
      if (game.phase === 'over') recorder.recordEvent(n, 'end', { winner: game.winner, wave: game.wave });
    } else step(game, inputs, TICK); // sandbox or the recorder reached its limit: never repeat a stale sample
    if (held && game.phase === 'night') game.spawn = game.spawn.concat(held); // they come as others fall
    for (const [i, seat] of seats) if (seat.shots && game.heroes[i].fireCd > seat.prevCd) seat.shots--; // only firing raises a cooldown
  }

  const outcomeOf = (rt) => ({ t: 'campaignOutcome', match: rt.match, ...evaluateCampaignOutcome(rt.game) }); // match: so a browser told twice saves the win once

  /** Once, when a match ends: keep its replay, and rank a Daily Run or a challenge on its board. */
  function finish(rt) {
    const game = rt.game;
    rt.matchRecorded = true;
    if (rt.recorder) {
      try {
        const stats = game.heroes.map((h) => ({ ...h.stats }));
        rt.recorder.seal({ durationTicks: rt.recorder.tickCount(), winner: game.winner ?? null, wave: game.wave, stats });
        rt.replayData = exportReplay(rt.recorder);
      } catch { /* a summary the format refuses: no replay, but the match still counts */ }
      Object.assign(rt, { recorder: null, liveReplay: null });
    }
    if (game.campaign) { // kept in each player's own browser, not on a board
      const outcome = outcomeOf(rt);
      return rt.clients.forEach((ws) => send(ws, outcome));
    }
    if (rt.expedition) {
      const run = rt.expedition = finishStage(rt.expedition, game);
      // A line that dropped shortly before the stage was won is waited for as one that drops here, until the deadline it has already.
      if (run.status === 'waystation') for (const [key, place] of rt.rec.away) if (place.slot >= 0) {
        place.waits = true;
        rt.waits.set(key, place.until);
      }
      if (run.status !== 'waystation' && run.week) {
        let ranked = false;
        for (const [slot, seat] of rt.seats) {
          const { kind, aspect } = run.kit[slot];
          ranked = !!leaderboard.submit({
            board: `expedition:${run.week}`, player: seat.playerName || 'Player', hero: kind, aspect, map: game.map, wave: run.nights,
            score: scoreExpedition(run).total, seconds: run.seconds, recordedAt: Date.now(), verified: true,
          }) || ranked;
        }
        if (ranked) saveBoard();
      }
      return tellRoom(rt); // the Waystation, or the end of the run
    }
    if (rt === main) tellRoom(rt); // whoever is at hero select may start the next one
    const scenario = SCENARIO_IDS.includes(rt.scenarioId) ? rt.scenarioId : null;
    // A Daily Run under house rules (more Scrap, easier bots, fewer teams, no rivals, a longer day, another map) is not the day's match, and is not ranked.
    const house = HOUSE_RULES.some((k) => Object.hasOwn(rt.plan?.opts.mutators ?? {}, k)) || teamsIn(rt.plan.opts, game) < TEAMS.length || game.map !== MUTATOR_DEFAULTS.map;
    const board = scenario ? `scenario:${scenario}` : daily(game.daily) && today(game.daily) && !house ? `daily:${game.daily}` : null;
    if (!board) return;
    const medal = scenario ? evaluateScenarioMedal(scenario, game) : null;
    let ranked = false;
    for (const [slot, seat] of rt.seats) {
      const h = game.heroes[slot];
      ranked = !!leaderboard.submit({
        board, player: seat.playerName || 'Player', hero: h.kind, aspect: h.aspect ?? 0, map: game.map, stake: game.stake, wave: game.wave,
        score: medal ? medal.value : computeRunScore({ stats: h.stats, stake: game.stake }), seconds: Math.round(num(game.t)),
        medal: medal?.medal ?? 'none', recordedAt: Date.now(), verified: true, // the server played it, so the result is its own
      }) || ranked;
    }
    if (ranked) saveBoard();
  }

  function run(rt, elapsed, now) {
    if (rt.draft) {
      draftTick(rt.draft.d, elapsed);
      if (rt.draft.d.phase === 'done') drafted(rt);
      else tellDraft(rt);
    }
    rt.owed = Math.min(rt.owed + elapsed, 0.25); // after a stall, drop the backlog rather than fast-forward
    const { game } = rt;
    if (!game) return void (rt.owed = 0);
    if (game.phase === 'over') rt.paused = false;
    if (rt.paused) rt.owed = 0;
    let send30 = rt.paused && now - rt.lastBroadcast >= 250;
    for (; rt.owed >= TICK; rt.owed -= TICK) {
      tick(rt);
      if (++rt.tickCount % 2 === 0) send30 = true;
    }
    if (game.phase !== 'day') rt.skipVotes.clear();
    if (game.phase === 'over' && !rt.matchRecorded) finish(rt);
    if (!send30 || !rt.clients.size) return;
    rt.lastBroadcast = now;
    const acks = Array.from({ length: SLOTS }, (_, i) => rt.seats.get(i)?.seq ?? 0);
    const done = Array.from({ length: SLOTS }, (_, i) => {
      const seat = rt.seats.get(i);
      return seat ? doneTo(seat) : 0;
    });
    const msg = `{"t":"state","n":${rt.tickCount},"paused":${rt.paused},"skip":${JSON.stringify(skipTally(rt))},"acks":${JSON.stringify(acks)},"done":${JSON.stringify(done)},"humans":${JSON.stringify(humans(rt))},"s":${snapshot(game)}}`;
    // Skip clients that cannot keep up, and any whose last snapshot still waits to be compressed (bufferedAmount does not
    // count that): on a busy host those piled up until it ran out of memory. Each is the whole state, so the next one makes up for it.
    for (const ws of rt.clients) if (ws.bufferedAmount < 1e6 && !ws.z.writableLength) post(ws, msg);
  }

  let last = performance.now();
  const loop = setInterval(() => {
    const now = performance.now(), elapsed = (now - last) / 1000;
    last = now;
    for (const rt of runtimes.values()) { // each room keeps its own clock
      try {
        run(rt, elapsed, now);
      } catch (err) { // one room's match must not take the other rooms down: end it and send its players back to hero select
        console.error(`Room ${rt.code}'s match failed and was ended:`, err);
        rt.draft = null;
        rt.matchRecorded = false;
        for (const seat of [...rt.seats.values()]) {
          unseat(rt, seat.ws);
          send(seat.ws, { t: 'left' });
        }
        endGame(rt);
        tellRoom(rt);
      }
    }
  }, 8);

  await new Promise((resolve, reject) => http.once('error', reject).listen(port, host, resolve));
  return {
    port: http.address().port,
    async close() {
      closing = true; // shutting down: no close may start an empty-match countdown or move anyone
      clearInterval(loop);
      clearInterval(heart);
      for (const rt of runtimes.values()) clearTimeout(rt.idle);
      for (const ws of wss.clients) ws.terminate();
      http.closeAllConnections();
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => http.close(resolve));
      await saving;
    },
  };
}

if (import.meta.main) {
  const render = process.env.RENDER === 'true'; // Render sets RENDER; its proxy needs us on every interface, reached by its domain
  const lan = process.argv.includes('--lan') || render;
  const flag = (name) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]) || 0;
  const lag = flag('lag'), jitter = flag('jitter');
  const anyHost = render || process.argv.includes('--any-host');
  const leaderboardPath = join(import.meta.dirname, 'data', 'leaderboard.json');
  const { port } = await startServer({ port: Number(process.env.PORT) || 3000, host: lan ? '0.0.0.0' : '127.0.0.1', lag, jitter, anyHost, trustProxy: render, leaderboardPath });
  if (lag || jitter) console.log(`Simulating a slow line: ${lag} ms round trip, up to ${jitter} ms of jitter each way.`);
  console.log(`Emberhold is running: http://localhost:${port}`);
  if (lan) {
    const addresses = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
    for (const a of addresses) console.log(`Others on your network can join at http://${a.address}:${port}`);
  } else console.log('Only this computer can connect. Run "npm run lan" to let others on your network join.');
}
