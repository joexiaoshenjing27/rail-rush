import { DurableObject } from "cloudflare:workers";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function hashSeedString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x13579bdf;
}

function getTodayDate() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function sanitizeName(raw) {
  return String(raw || "疾跑者").trim().slice(0, 12) || "疾跑者";
}

function sanitizeChar(raw) {
  return ["kai", "mia", "leo", "hana", "zoe", "rex"].includes(raw) ? raw : "kai";
}

/**
 * RoomDO: Stateful real-time multiplayer room supporting:
 * - race   (幽灵竞速, 2-4 players)
 * - battle (道具对抗, 2-4 players)
 * - relay  (双人接力, 2 players co-op)
 */
export class RoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.code = "ROOM";
    this.mode = "race";
    this.status = "lobby"; // lobby | countdown | running | finished
    this.seed = (Date.now() ^ 0x5241494c) >>> 0;
    this.hostId = "";
    this.rescueProgress = 0;
    this.rescueTarget = 5;
    /** @type {Map<string, { ws: WebSocket, info: any }>} */
    this.clients = new Map();
    this.countdownTimer = null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const codeParam = url.searchParams.get("code");
    if (codeParam) this.code = codeParam.toUpperCase().slice(0, 6);

    if (request.headers.get("Upgrade") !== "websocket") {
      return jsonResponse({ ok: true, code: this.code, players: this.clients.size });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const playerId = crypto.randomUUID().slice(0, 8);
    let joined = false;

    server.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (!joined) {
          if (msg.type !== "join") return;
          const maxPlayers = this.mode === "relay" ? 2 : 4;
          if (this.clients.size >= maxPlayers) {
            server.send(JSON.stringify({ type: "error", message: `房间已满（最多 ${maxPlayers} 人）` }));
            server.close(1008, "full");
            return;
          }
          if (this.status === "running" || this.status === "countdown") {
            server.send(JSON.stringify({ type: "error", message: "对局正在进行中，请等待本局结束" }));
            server.close(1008, "in_progress");
            return;
          }

          if (this.clients.size === 0) {
            this.hostId = playerId;
            if (msg.mode === "race" || msg.mode === "battle" || msg.mode === "relay") {
              this.mode = msg.mode;
            }
          }

          const info = {
            id: playerId,
            name: sanitizeName(msg.name),
            charId: sanitizeChar(msg.charId),
            ready: playerId === this.hostId,
            isHost: playerId === this.hostId,
            alive: true,
            downed: false,
            score: 0,
            dist: 0,
            coins: 0,
            eliminatedAt: 0,
          };

          this.clients.set(playerId, { ws: server, info });
          joined = true;

          server.send(JSON.stringify({ type: "welcome", playerId, room: this._snapshot() }));
          this._broadcast({ type: "room_update", room: this._snapshot() }, playerId);
          return;
        }

        this._handleMessage(playerId, msg);
      } catch {
        // ignore malformed packets
      }
    });

    const onLeave = () => {
      if (!this.clients.has(playerId)) return;
      this.clients.delete(playerId);
      if (this.clients.size === 0) {
        this._clearCountdown();
        this.status = "lobby";
        this.hostId = "";
        this.rescueProgress = 0;
        return;
      }
      if (this.hostId === playerId) {
        const nextHost = this.clients.keys().next().value;
        this.hostId = nextHost;
        for (const [id, c] of this.clients) {
          c.info.isHost = id === this.hostId;
          if (c.info.isHost) c.info.ready = true;
        }
      }
      this._broadcast({ type: "room_update", room: this._snapshot() });
      if (this.status === "running") {
        this._checkMatchEnd();
      }
    };

    server.addEventListener("close", onLeave);
    server.addEventListener("error", onLeave);

    return new Response(null, { status: 101, webSocket: client });
  }

  _handleMessage(playerId, msg) {
    const entry = this.clients.get(playerId);
    if (!entry) return;

    if (msg.type === "ready" && this.status === "lobby") {
      entry.info.ready = Boolean(msg.ready);
      this._broadcast({ type: "room_update", room: this._snapshot() });
      return;
    }

    if (msg.type === "set_mode" && this.status === "lobby" && playerId === this.hostId) {
      if (msg.mode === "race" || msg.mode === "battle" || msg.mode === "relay") {
        if (msg.mode === "relay" && this.clients.size > 2) {
          entry.ws.send(JSON.stringify({ type: "error", message: "双人接力模式最多支持 2 名玩家" }));
          return;
        }
        this.mode = msg.mode;
        this._broadcast({ type: "room_update", room: this._snapshot() });
      }
      return;
    }

    if ((msg.type === "start" || msg.type === "rematch") && playerId === this.hostId) {
      if (this.status === "countdown" || this.status === "running") return;
      if (this.mode === "relay" && this.clients.size > 2) {
        entry.ws.send(JSON.stringify({ type: "error", message: "双人接力模式最多 2 人" }));
        return;
      }
      this._startCountdown();
      return;
    }

    if (msg.type === "state" && this.status === "running") {
      const dist = Math.max(0, Math.min(200000, Number(msg.dist) || 0));
      const maxValidScore = dist * 260 + 8000;
      const score = Math.max(0, Math.min(maxValidScore, Math.floor(Number(msg.score) || 0)));
      const coins = Math.max(0, Math.min(50000, Math.floor(Number(msg.coins) || 0)));

      entry.info.score = Math.max(entry.info.score, score);
      entry.info.dist = Math.max(entry.info.dist, dist);
      entry.info.coins = Math.max(entry.info.coins, coins);

      this._broadcast(
        {
          type: "state",
          payload: {
            id: playerId,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            anim: Number(msg.anim) || 0,
            score: entry.info.score,
            dist: entry.info.dist,
            coins: entry.info.coins,
            alive: entry.info.alive,
            downed: entry.info.downed,
          },
        },
        playerId
      );

      // In Race/Battle, if only 1 player is still alive and has surpassed all eliminated scores, finish!
      if (this.mode !== "relay" && this.clients.size >= 2) {
        this._checkMatchEnd();
      }
      return;
    }

    if (msg.type === "attack" && this.status === "running" && this.mode === "battle") {
      const kind = msg.kind === "chaser" || msg.kind === "magnet_steal" ? msg.kind : "barrier";
      // Pick leading alive opponent
      let target = null;
      for (const [id, c] of this.clients) {
        if (id === playerId || !c.info.alive) continue;
        if (!target || c.info.dist > target.info.dist) {
          target = c;
        }
      }
      if (target) {
        const lane = Math.floor(Math.random() * 3);
        target.ws.send(
          JSON.stringify({
            type: "attack",
            fromId: playerId,
            fromName: entry.info.name,
            kind,
            lane,
          })
        );
      }
      return;
    }

    if (msg.type === "coin_steal_credit" && this.status === "running" && this.mode === "battle") {
      const attacker = this.clients.get(String(msg.attackerId || ""));
      if (attacker && attacker.info.alive) {
        attacker.ws.send(JSON.stringify({ type: "coins_stolen", amount: Math.min(5, Number(msg.amount) || 1) }));
      }
      return;
    }

    if (msg.type === "downed" && this.status === "running" && this.mode === "relay") {
      entry.info.alive = false;
      entry.info.downed = true;
      entry.info.score = Math.max(entry.info.score, Math.floor(Number(msg.score) || 0));
      entry.info.dist = Math.max(entry.info.dist, Math.floor(Number(msg.dist) || 0));
      entry.info.coins = Math.max(entry.info.coins, Math.floor(Number(msg.coins) || 0));
      this._broadcast({ type: "room_update", room: this._snapshot() });
      this._checkMatchEnd();
      return;
    }

    if (msg.type === "rescue_pickup" && this.status === "running" && this.mode === "relay") {
      let downedTarget = null;
      for (const [, c] of this.clients) {
        if (c.info.downed) {
          downedTarget = c;
          break;
        }
      }
      if (!downedTarget) return;

      this.rescueProgress += 1;
      if (this.rescueProgress >= this.rescueTarget) {
        this.rescueProgress = 0;
        downedTarget.info.downed = false;
        downedTarget.info.alive = true;
        this._broadcast({
          type: "relay_revive",
          revivedId: downedTarget.info.id,
          revivedName: downedTarget.info.name,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
        });
        this._broadcast({ type: "room_update", room: this._snapshot() });
      } else {
        this._broadcast({
          type: "rescue_progress",
          progress: this.rescueProgress,
          target: this.rescueTarget,
          byName: entry.info.name,
        });
      }
      return;
    }

    if (msg.type === "eliminated" && this.status === "running") {
      entry.info.alive = false;
      entry.info.downed = false;
      entry.info.eliminatedAt = Date.now();
      entry.info.score = Math.max(entry.info.score, Math.floor(Number(msg.score) || 0));
      entry.info.dist = Math.max(entry.info.dist, Math.floor(Number(msg.dist) || 0));
      entry.info.coins = Math.max(entry.info.coins, Math.floor(Number(msg.coins) || 0));
      this._broadcast({ type: "room_update", room: this._snapshot() });
      this._checkMatchEnd();
    }
  }

  _startCountdown() {
    this._clearCountdown();
    this.status = "countdown";
    this.seed = (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0;
    this.rescueProgress = 0;

    for (const [, c] of this.clients) {
      c.info.alive = true;
      c.info.downed = false;
      c.info.score = 0;
      c.info.dist = 0;
      c.info.coins = 0;
      c.info.eliminatedAt = 0;
    }

    let count = 3;
    this._broadcast({ type: "room_update", room: this._snapshot() });
    this._broadcast({ type: "countdown", count, seed: this.seed, mode: this.mode });

    this.countdownTimer = setInterval(() => {
      count -= 1;
      if (count > 0) {
        this._broadcast({ type: "countdown", count, seed: this.seed, mode: this.mode });
      } else {
        this._clearCountdown();
        this.status = "running";
        this._broadcast({ type: "match_start", seed: this.seed, mode: this.mode });
        this._broadcast({ type: "room_update", room: this._snapshot() });
      }
    }, 1000);
  }

  _clearCountdown() {
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  _checkMatchEnd() {
    if (this.status !== "running") return;
    const players = Array.from(this.clients.values()).map((c) => c.info);
    if (players.length === 0) return;

    const alivePlayers = players.filter((p) => p.alive);

    if (this.mode === "relay") {
      if (alivePlayers.length === 0) {
        this.status = "finished";
        const teamDist = players.reduce((acc, p) => acc + p.dist, 0);
        const teamScore = players.reduce((acc, p) => acc + p.score, 0);
        const rankings = [...players].sort((a, b) => b.score - a.score);
        this._broadcast({ type: "match_finished", rankings, teamDist, teamScore });
        this._broadcast({ type: "room_update", room: this._snapshot() });
      }
      return;
    }

    // Race / Battle
    let shouldEnd = alivePlayers.length === 0;
    if (!shouldEnd && players.length >= 2 && alivePlayers.length === 1) {
      const survivor = alivePlayers[0];
      const maxDeadScore = players
        .filter((p) => !p.alive)
        .reduce((mx, p) => Math.max(mx, p.score), 0);
      // Lone survivor wins immediately once they lead in score!
      if (survivor.score >= maxDeadScore) {
        shouldEnd = true;
      }
    }

    if (shouldEnd) {
      this.status = "finished";
      const rankings = [...players].sort((a, b) => {
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (b.score !== a.score) return b.score - a.score;
        return b.dist - a.dist;
      });
      this._broadcast({ type: "match_finished", rankings });
      this._broadcast({ type: "room_update", room: this._snapshot() });
    }
  }

  _snapshot() {
    return {
      code: this.code,
      mode: this.mode,
      status: this.status,
      seed: this.seed,
      hostId: this.hostId,
      rescueProgress: this.rescueProgress,
      rescueTarget: this.rescueTarget,
      players: Array.from(this.clients.values()).map((c) => ({
        id: c.info.id,
        name: c.info.name,
        charId: c.info.charId,
        ready: c.info.ready,
        isHost: c.info.isHost,
        alive: c.info.alive,
        downed: c.info.downed,
        score: c.info.score,
        dist: c.info.dist,
        coins: c.info.coins,
      })),
    };
  }

  _broadcast(obj, excludeId = null) {
    const raw = JSON.stringify(obj);
    for (const [id, c] of this.clients) {
      if (id === excludeId) continue;
      try {
        c.ws.send(raw);
      } catch {
        // ignore closed sockets
      }
    }
  }
}

/**
 * DailyDO: Per-day SQLite-backed leaderboard & ghost replay store.
 * One Durable Object instance per YYYY-MM-DD date.
 */
export class DailyDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS runs (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          char_id TEXT NOT NULL,
          score INTEGER NOT NULL,
          distance INTEGER NOT NULL,
          coins INTEGER NOT NULL,
          replay TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_runs_score ON runs(score DESC);
      `);
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const date = url.searchParams.get("date") || getTodayDate();
    const seed = hashSeedString(`rail-rush-daily-${date}`);

    if (request.method === "GET" && url.pathname.endsWith("/leaderboard")) {
      const rows = this.ctx.storage.sql
        .exec(
          `SELECT id, name, char_id, score, distance, coins,
                  CASE WHEN length(replay) > 4 THEN 1 ELSE 0 END AS has_replay,
                  created_at
           FROM runs
           ORDER BY score DESC, distance DESC
           LIMIT 20`
        )
        .toArray();

      const entries = rows.map((r) => ({
        id: r.id,
        name: r.name,
        charId: r.char_id,
        score: r.score,
        distance: r.distance,
        coins: r.coins,
        hasReplay: Boolean(r.has_replay),
        createdAt: r.created_at,
      }));
      return jsonResponse({ date, seed, entries });
    }

    if (request.method === "GET" && url.pathname.endsWith("/replay")) {
      const id = url.searchParams.get("id") || "";
      const rows = this.ctx.storage.sql
        .exec(`SELECT id, name, char_id, score, distance, replay FROM runs WHERE id = ? LIMIT 1`, id)
        .toArray();
      if (!rows.length) {
        return jsonResponse({ error: "Replay not found" }, 404);
      }
      const r = rows[0];
      let frames = [];
      try {
        frames = JSON.parse(r.replay);
      } catch {
        frames = [];
      }
      return jsonResponse({
        id: r.id,
        name: r.name,
        charId: r.char_id,
        score: r.score,
        distance: r.distance,
        frames,
      });
    }

    if (request.method === "POST" && url.pathname.endsWith("/submit")) {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
      }

      const name = sanitizeName(body.name);
      const charId = sanitizeChar(body.charId);
      const distance = Math.max(0, Math.min(200000, Math.floor(Number(body.distance) || 0)));
      const maxValidScore = distance * 260 + 8000;
      const score = Math.max(0, Math.min(maxValidScore, Math.floor(Number(body.score) || 0)));
      const coins = Math.max(0, Math.min(50000, Math.floor(Number(body.coins) || 0)));
      const rawFrames = Array.isArray(body.frames) ? body.frames.slice(0, 1600) : [];
      const replayStr = JSON.stringify(rawFrames);

      const id = crypto.randomUUID().slice(0, 10);
      const createdAt = Date.now();

      this.ctx.storage.sql.exec(
        `INSERT INTO runs (id, name, char_id, score, distance, coins, replay, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        name,
        charId,
        score,
        distance,
        coins,
        replayStr,
        createdAt
      );

      // Keep top 100 runs per day to bound storage size
      this.ctx.storage.sql.exec(`
        DELETE FROM runs WHERE id NOT IN (
          SELECT id FROM runs ORDER BY score DESC, distance DESC LIMIT 100
        )
      `);

      const rankRow = this.ctx.storage.sql
        .exec(`SELECT COUNT(*) + 1 AS rank FROM runs WHERE score > ?`, score)
        .one();

      return jsonResponse({ ok: true, id, rank: Number(rankRow.rank) || 1 });
    }

    return jsonResponse({ error: "Not found" }, 404);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === "/" || url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: "rail-rush-mp",
        modes: ["race", "battle", "relay", "daily"],
      });
    }

    // WebSocket room endpoint: /ws/room/:code
    const roomMatch = url.pathname.match(/^\/ws\/room\/([A-Za-z0-9]{2,8})$/);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const stub = env.ROOMS.getByName(`room-${code}`);
      const fwdUrl = new URL(request.url);
      fwdUrl.searchParams.set("code", code);
      return stub.fetch(new Request(fwdUrl.toString(), request));
    }

    // Daily Challenge HTTP endpoints: /api/daily/(leaderboard|replay|submit)
    if (url.pathname.startsWith("/api/daily/")) {
      const date = url.searchParams.get("date") || getTodayDate();
      const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTodayDate();
      const stub = env.DAILY.getByName(`daily-${cleanDate}`);
      const fwdUrl = new URL(request.url);
      fwdUrl.searchParams.set("date", cleanDate);
      return stub.fetch(new Request(fwdUrl.toString(), request));
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};
