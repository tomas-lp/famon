import { createClient, type RealtimeChannel, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  ACTIVITY_META,
  normalizeAvatarConfig,
  type ActivityCategory,
  type AvatarConfig,
  type ChatMessage,
  type GridPos,
  type HouseMember,
} from '../types/famon';

export const MAIN_ROOM_CODE = 'FAMON-HQ';

export interface ProfileRecord {
  id: string;
  display_name: string;
  handle: string | null;
  avatar: AvatarConfig;
}

export interface HouseRecord {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  theme: string;
}

export interface RoomPresencePayload {
  id: string;
  name: string;
  handle: string;
  activity: ActivityCategory;
  manualOverride: boolean;
  detail: string;
  appName?: string;
  nowPlaying?: string | null;
  since: number;
  avatar: AvatarConfig;
  targetPos?: GridPos;
}

interface TrackedRoomPresencePayload extends RoomPresencePayload {
  _trackedAt?: number;
  presence_ref?: string;
}

export interface RoomHandlers {
  onPresenceSync: (members: HouseMember[]) => void;
  onChat: (msg: ChatMessage) => void;
  onPoke: (targetId: string, fromName: string, emoji: string) => void;
  onStatusChange?: (connected: boolean) => void;
}

export interface FamonRealtimeOptions {
  client?: SupabaseClient;
  trackRetryBaseMs?: number;
  trackRetryMaxMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  heartbeatIntervalMs?: number;
  heartbeatRetrackAfterMs?: number;
  focusRetrackMinIntervalMs?: number;
}

const SUPABASE_URL = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const SUPABASE_KEY = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const DEFAULT_TRACK_RETRY_BASE_MS = 1_000;
const DEFAULT_TRACK_RETRY_MAX_MS = 15_000;
const DEFAULT_RECONNECT_BASE_MS = 1_500;
const DEFAULT_RECONNECT_MAX_MS = 15_000;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;
const DEFAULT_HEARTBEAT_RETRACK_AFTER_MS = 60_000;
const DEFAULT_FOCUS_RETRACK_MIN_INTERVAL_MS = 15_000;

function isActivityCategory(value: unknown): value is ActivityCategory {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ACTIVITY_META, value);
}

function sanitizeGridPos(value: unknown): GridPos | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const obj = value as Record<string, unknown>;
  if (typeof obj.x !== 'number' || typeof obj.y !== 'number') return undefined;
  if (!Number.isFinite(obj.x) || !Number.isFinite(obj.y)) return undefined;
  return { x: Math.round(obj.x), y: Math.round(obj.y) };
}

function comparePresenceEntries(
  a: { raw: Record<string, unknown>; index: number },
  b: { raw: Record<string, unknown>; index: number },
): number {
  const aValid = typeof a.raw.id === 'string' && a.raw.id.length > 0 && typeof a.raw.name === 'string' && a.raw.name.length > 0 ? 1 : 0;
  const bValid = typeof b.raw.id === 'string' && b.raw.id.length > 0 && typeof b.raw.name === 'string' && b.raw.name.length > 0 ? 1 : 0;
  if (aValid !== bValid) return aValid - bValid;

  const aTrackedAt = typeof a.raw._trackedAt === 'number' && Number.isFinite(a.raw._trackedAt) ? a.raw._trackedAt : -1;
  const bTrackedAt = typeof b.raw._trackedAt === 'number' && Number.isFinite(b.raw._trackedAt) ? b.raw._trackedAt : -1;
  if (aTrackedAt !== bTrackedAt) return aTrackedAt - bTrackedAt;

  const aSince = typeof a.raw.since === 'number' && Number.isFinite(a.raw.since) ? a.raw.since : -1;
  const bSince = typeof b.raw.since === 'number' && Number.isFinite(b.raw.since) ? b.raw.since : -1;
  if (aSince !== bSince) return aSince - bSince;

  // Phoenix Presence unshifts older metas to index 0 and keeps newer metas at the tail.
  return a.index - b.index;
}

/**
 * Produces a deterministic serialization of user-facing presence fields (excluding internal
 * `_trackedAt` timestamps) so deduplication is stable across re-tracks and heartbeats.
 */
export function serializePresencePayload(payload: RoomPresencePayload): string {
  return JSON.stringify({
    id: payload.id,
    name: payload.name,
    handle: payload.handle,
    activity: payload.activity,
    manualOverride: payload.manualOverride,
    detail: payload.detail,
    appName: payload.appName ?? '',
    nowPlaying: payload.nowPlaying ?? null,
    since: payload.since,
    avatar: payload.avatar,
    targetPos: payload.targetPos ? { x: payload.targetPos.x, y: payload.targetPos.y } : null,
  });
}

/**
 * Deterministically parses a Supabase/Phoenix Presence state map into sanitized `HouseMember[]`.
 * When multiple metas exist for the same key (e.g. reconnect overlap or multi-tab session),
 * selects the newest valid meta instead of blindly reading index 0.
 */
export function parsePresenceState(
  state: Record<string, unknown>,
  selfUserId: string,
  now = Date.now(),
): HouseMember[] {
  const bestByMemberId = new Map<string, { raw: Record<string, unknown>; index: number; key: string }>();

  for (const key of Object.keys(state)) {
    const rawList = state[key];
    if (!Array.isArray(rawList) || rawList.length === 0) continue;

    let chosen: { raw: Record<string, unknown>; index: number } | null = null;
    for (let i = 0; i < rawList.length; i++) {
      const entry = rawList[i];
      if (!entry || typeof entry !== 'object') continue;
      const candidate = { raw: entry as Record<string, unknown>, index: i };
      if (!chosen || comparePresenceEntries(chosen, candidate) < 0) {
        chosen = candidate;
      }
    }

    if (!chosen) continue;

    const rawId = typeof chosen.raw.id === 'string' && chosen.raw.id.trim().length > 0
      ? chosen.raw.id.trim()
      : key;
    if (!rawId) continue;

    const existing = bestByMemberId.get(rawId);
    if (!existing || comparePresenceEntries(existing, chosen) < 0) {
      bestByMemberId.set(rawId, { ...chosen, key });
    }
  }

  const members: HouseMember[] = [];
  for (const [id, { raw }] of bestByMemberId.entries()) {
    const activity: ActivityCategory = isActivityCategory(raw.activity) ? raw.activity : 'chill';
    const name = typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name : 'Amigo';
    const handle =
      typeof raw.handle === 'string' && raw.handle.trim().length > 0
        ? raw.handle
        : `@${name.toLowerCase().replace(/\s+/g, '') || 'amigo'}`;
    const detail =
      typeof raw.detail === 'string' && raw.detail.length > 0
        ? raw.detail
        : ACTIVITY_META[activity].label;
    const since = typeof raw.since === 'number' && Number.isFinite(raw.since) ? raw.since : now;

    members.push({
      id,
      name,
      handle,
      activity,
      manualOverride: Boolean(raw.manualOverride),
      detail,
      appName: typeof raw.appName === 'string' ? raw.appName : undefined,
      nowPlaying: typeof raw.nowPlaying === 'string' ? raw.nowPlaying : null,
      since,
      avatar: normalizeAvatarConfig(raw.avatar),
      targetPos: sanitizeGridPos(raw.targetPos),
      online: true,
      isSelf: id === selfUserId,
    });
  }

  members.sort((a, b) => a.id.localeCompare(b.id));
  return members;
}

/**
 * Merges incoming presence members with previously rendered remote members so active
 * chat speech bubbles survive frequent presence syncs until they expire.
 */
export function mergePresenceWithSpeech(
  prev: HouseMember[],
  next: HouseMember[],
  speechCache?: ReadonlyMap<string, { text: string; expiresAt: number }>,
  now = Date.now(),
): HouseMember[] {
  const prevSpeechById = new Map<string, { text: string; expiresAt: number }>();
  for (const m of prev) {
    if (m.speech && m.speech.expiresAt > now) {
      prevSpeechById.set(m.id, m.speech);
    }
  }

  return next.map((m) => {
    const cached = speechCache?.get(m.id);
    const validCached = cached && cached.expiresAt > now ? cached : undefined;
    const validPrev = prevSpeechById.get(m.id);
    const speech =
      validCached && validPrev
        ? validCached.expiresAt >= validPrev.expiresAt
          ? validCached
          : validPrev
        : (validCached ?? validPrev);

    return speech ? { ...m, speech } : m;
  });
}

export function isSupabaseEnvReady(): boolean {
  return SUPABASE_URL.startsWith('https://') && SUPABASE_KEY.length > 20;
}

export class FamonRealtimeClient {
  private client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private channelSubscribed = false;
  private roomGeneration = 0;
  private isLeaving = false;

  private latestPayload: RoomPresencePayload | null = null;
  private handlers: RoomHandlers | null = null;

  private lastConfirmedHash = '';
  private lastConfirmedAt = 0;
  private trackInFlight = false;
  private pendingTrackForce = false;
  private trackRetryCount = 0;
  private trackRetryTimer: ReturnType<typeof setTimeout> | null = null;

  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnecting = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lifecycleCleanup: (() => void) | null = null;

  private readonly trackRetryBaseMs: number;
  private readonly trackRetryMaxMs: number;
  private readonly reconnectBaseMs: number;
  private readonly reconnectMaxMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly heartbeatRetrackAfterMs: number;
  private readonly focusRetrackMinIntervalMs: number;

  constructor(options: FamonRealtimeOptions = {}) {
    this.client =
      options.client ??
      createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    this.trackRetryBaseMs = options.trackRetryBaseMs ?? DEFAULT_TRACK_RETRY_BASE_MS;
    this.trackRetryMaxMs = options.trackRetryMaxMs ?? DEFAULT_TRACK_RETRY_MAX_MS;
    this.reconnectBaseMs = options.reconnectBaseMs ?? DEFAULT_RECONNECT_BASE_MS;
    this.reconnectMaxMs = options.reconnectMaxMs ?? DEFAULT_RECONNECT_MAX_MS;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
    this.heartbeatRetrackAfterMs =
      options.heartbeatRetrackAfterMs ?? DEFAULT_HEARTBEAT_RETRACK_AFTER_MS;
    this.focusRetrackMinIntervalMs =
      options.focusRetrackMinIntervalMs ?? DEFAULT_FOCUS_RETRACK_MIN_INTERVAL_MS;
  }

  get supabase(): SupabaseClient {
    return this.client;
  }

  async getSessionUser(): Promise<User | null> {
    const { data } = await this.client.auth.getSession();
    return data.session?.user ?? null;
  }

  async signUpWithEmail(
    email: string,
    password: string,
    displayName: string,
  ): Promise<User | null> {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
      },
    });
    if (error) throw error;
    if (data.session?.user) {
      return data.session.user;
    }
    return await this.signInWithEmail(email, password);
  }

  async signInWithEmail(email: string, password: string): Promise<User | null> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    return data.user ?? null;
  }

  async signOut(): Promise<void> {
    this.leaveRoom();
    await this.client.auth.signOut();
  }

  async ensureProfile(user: User, fallbackName: string, fallbackAvatar: AvatarConfig): Promise<ProfileRecord> {
    const { data: existing } = await this.client
      .from('profiles')
      .select('id, display_name, handle, avatar')
      .eq('id', user.id)
      .maybeSingle();

    if (existing) {
      return {
        ...(existing as ProfileRecord),
        avatar: normalizeAvatarConfig((existing as ProfileRecord).avatar),
      };
    }

    const emailPrefix = user.email?.split('@')[0] ?? 'amigo';
    const metaName = (user.user_metadata?.display_name as string | undefined)
      || (user.user_metadata?.full_name as string | undefined)
      || fallbackName
      || emailPrefix;
    const cleanName = metaName.slice(0, 24);
    const handle = `${emailPrefix.toLowerCase().replace(/[^a-z0-9_]/g, '')}_${user.id.slice(0, 4)}`;

    const { error: upsertError } = await this.client
      .from('profiles')
      .upsert(
        {
          id: user.id,
          display_name: cleanName,
          handle,
          avatar: fallbackAvatar,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );

    if (upsertError) throw upsertError;

    const { data: ensured, error: selectError } = await this.client
      .from('profiles')
      .select('id, display_name, handle, avatar')
      .eq('id', user.id)
      .single();

    if (selectError) throw selectError;
    return {
      ...(ensured as ProfileRecord),
      avatar: normalizeAvatarConfig((ensured as ProfileRecord).avatar),
    };
  }

  async updateProfile(userId: string, patch: { display_name?: string; avatar?: AvatarConfig }): Promise<void> {
    const { error } = await this.client
      .from('profiles')
      .update({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);
    if (error) throw error;
  }

  async joinMainHouse(): Promise<HouseRecord> {
    const { data, error } = await this.client.rpc('join_or_create_house', {
      p_invite_code: MAIN_ROOM_CODE,
    });
    if (error) throw error;
    return data as HouseRecord;
  }

  async loadMessages(houseId: string, limit = 40): Promise<ChatMessage[]> {
    const { data, error } = await this.client
      .from('house_messages')
      .select('id, user_id, body, kind, created_at, profiles(display_name)')
      .eq('house_id', houseId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data) return [];

    return data.reverse().map((row) => {
      const prof = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {
        id: row.id as string,
        memberId: row.user_id as string,
        memberName: (prof as { display_name?: string } | null)?.display_name ?? 'Amigo',
        color: row.kind === 'poke' ? '#c084fc' : '#00e5ff',
        text: row.body as string,
        timestamp: new Date(row.created_at as string).getTime(),
        kind: (row.kind as 'chat' | 'poke') ?? 'chat',
      };
    });
  }

  async saveMessage(houseId: string, userId: string, body: string, kind: 'chat' | 'poke' = 'chat'): Promise<void> {
    await this.client.from('house_messages').insert({
      house_id: houseId,
      user_id: userId,
      body: body.slice(0, 200),
      kind,
    });
  }

  joinRoom(selfPayload: RoomPresencePayload, handlers: RoomHandlers): void {
    this.clearTimers();
    this.detachLifecycleListeners();

    this.isLeaving = false;
    this.latestPayload = selfPayload;
    this.handlers = handlers;
    this.lastConfirmedHash = '';
    this.lastConfirmedAt = 0;
    this.trackInFlight = false;
    this.pendingTrackForce = false;
    this.trackRetryCount = 0;
    this.reconnectAttempts = 0;
    this.reconnecting = false;
    this.channelSubscribed = false;

    const gen = ++this.roomGeneration;
    this.attachLifecycleListeners();
    this.startHeartbeat();
    void this.openChannel(gen);
  }

  async updatePresence(payload: RoomPresencePayload): Promise<void> {
    this.latestPayload = payload;
    if (this.isLeaving || !this.channel || !this.channelSubscribed) return;
    await this.trackLatestPresence({ force: false });
  }

  async handleAuthTokenRefresh(accessToken?: string | null): Promise<void> {
    try {
      await this.client.realtime.setAuth(accessToken ?? undefined);
    } catch {
      // ignore realtime setAuth errors; reconnect check below will recover
    }
    this.ensurePresenceHealthy({ forceRetrack: true, immediateReconnect: true });
  }

  ensurePresenceHealthy(
    opts: { forceRetrack?: boolean; heartbeat?: boolean; immediateReconnect?: boolean } = {},
  ): void {
    if (this.isLeaving || !this.latestPayload || !this.handlers) return;

    const ch = this.channel;
    const isJoining = ch?.state === 'joining';
    const isBroken =
      !ch ||
      ch.state === 'closed' ||
      ch.state === 'errored' ||
      (!this.channelSubscribed && !isJoining);

    if (isBroken) {
      if (opts.immediateReconnect) {
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        this.reconnectAttempts = 0;
        if (!this.reconnecting) {
          void this.reconnectNow(this.roomGeneration);
        }
      } else if (!this.reconnectTimer && !this.reconnecting) {
        void this.reconnectNow(this.roomGeneration);
      }
      return;
    }

    if (isJoining || !this.channelSubscribed) {
      return;
    }

    const state = ch.presenceState<TrackedRoomPresencePayload>();
    const selfId = this.latestPayload.id;
    const selfPresent = Array.isArray(state[selfId]) && state[selfId].length > 0;
    const currentHash = serializePresencePayload(this.latestPayload);
    const hashMismatch = currentHash !== this.lastConfirmedHash;
    const retrackThreshold = opts.heartbeat
      ? this.heartbeatRetrackAfterMs
      : this.focusRetrackMinIntervalMs;
    const isStale = Date.now() - this.lastConfirmedAt >= retrackThreshold;

    if (!opts.heartbeat) {
      this.emitPresenceSync(ch, this.roomGeneration);
    }

    if (!selfPresent || hashMismatch || opts.forceRetrack || isStale) {
      if (!selfPresent) {
        this.lastConfirmedHash = '';
      }
      void this.trackLatestPresence({ force: true, generation: this.roomGeneration });
    }
  }

  async sendChat(msg: ChatMessage): Promise<void> {
    if (!this.channel) return;
    await this.channel.send({
      type: 'broadcast',
      event: 'chat',
      payload: msg,
    });
  }

  async sendPoke(targetId: string, fromName: string, emoji: string): Promise<void> {
    if (!this.channel) return;
    await this.channel.send({
      type: 'broadcast',
      event: 'poke',
      payload: { targetId, fromName, emoji },
    });
  }

  leaveRoom(): void {
    this.isLeaving = true;
    this.roomGeneration += 1;
    this.clearTimers();
    this.detachLifecycleListeners();

    this.channelSubscribed = false;
    this.latestPayload = null;
    this.handlers = null;
    this.lastConfirmedHash = '';
    this.lastConfirmedAt = 0;
    this.trackInFlight = false;
    this.pendingTrackForce = false;
    this.trackRetryCount = 0;
    this.reconnectAttempts = 0;
    this.reconnecting = false;

    const old = this.channel;
    this.channel = null;
    if (old) {
      void this.teardownChannel(old);
    }
  }

  private async teardownChannel(ch: RealtimeChannel): Promise<void> {
    try {
      const status = await this.client.removeChannel(ch);
      if (status !== 'ok') {
        ch.teardown();
      }
    } catch {
      try {
        ch.teardown();
      } catch {
        // ignore
      }
    }
  }

  private async openChannel(gen: number): Promise<void> {
    const previous = this.channel;
    this.channel = null;
    this.channelSubscribed = false;
    if (previous) {
      await this.teardownChannel(previous);
    }

    if (this.isLeaving || gen !== this.roomGeneration || !this.latestPayload || !this.handlers) {
      return;
    }

    const ch = this.client.channel(`room:${MAIN_ROOM_CODE}`, {
      config: { presence: { key: this.latestPayload.id, enabled: true } },
    });
    this.channel = ch;

    ch.on('presence', { event: 'sync' }, () => {
      this.handlePresenceSync(ch, gen);
    });

    ch.on('presence', { event: 'leave' }, ({ key, currentPresences }) => {
      if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch) return;

      // If our own key completely vanished while still subscribed (e.g. overlapping ref expired), re-track immediately.
      if (
        this.channelSubscribed &&
        this.latestPayload &&
        key === this.latestPayload.id &&
        (!Array.isArray(currentPresences) || currentPresences.length === 0)
      ) {
        this.lastConfirmedHash = '';
        void this.trackLatestPresence({ force: true, generation: gen });
      }
    });

    ch.on('broadcast', { event: 'chat' }, ({ payload }) => {
      if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch) return;
      this.handlers?.onChat(payload as ChatMessage);
    });

    ch.on('broadcast', { event: 'poke' }, ({ payload }) => {
      if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch) return;
      const p = payload as { targetId: string; fromName: string; emoji: string };
      this.handlers?.onPoke(p.targetId, p.fromName, p.emoji);
    });

    ch.subscribe((status) => {
      if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch) return;

      if (status === 'SUBSCRIBED') {
        this.channelSubscribed = true;
        this.reconnectAttempts = 0;
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        // Always re-track the freshest payload on every (re-)subscribe because server presence resets on disconnect.
        this.lastConfirmedHash = '';
        this.handlers?.onStatusChange?.(true);
        void this.trackLatestPresence({ force: true, generation: gen });
        return;
      }

      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.channelSubscribed = false;
        this.lastConfirmedHash = '';
        if (this.trackRetryTimer) {
          clearTimeout(this.trackRetryTimer);
          this.trackRetryTimer = null;
        }
        this.handlers?.onStatusChange?.(false);
        this.scheduleReconnect(gen);
      }
    });
  }

  private emitPresenceSync(ch: RealtimeChannel, gen: number): void {
    if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch || !this.latestPayload) {
      return;
    }
    const state = ch.presenceState<TrackedRoomPresencePayload>();
    const members = parsePresenceState(state, this.latestPayload.id);
    this.handlers?.onPresenceSync(members);
  }

  private handlePresenceSync(ch: RealtimeChannel, gen: number): void {
    if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch || !this.latestPayload) {
      return;
    }
    const state = ch.presenceState<TrackedRoomPresencePayload>();
    const members = parsePresenceState(state, this.latestPayload.id);
    this.handlers?.onPresenceSync(members);

    // Self-heal if server presence snapshot does not contain us while we are subscribed and idle.
    const selfId = this.latestPayload.id;
    const selfPresent = Array.isArray(state[selfId]) && state[selfId].length > 0;
    if (this.channelSubscribed && !selfPresent && !this.trackInFlight && !this.trackRetryTimer) {
      this.lastConfirmedHash = '';
      void this.trackLatestPresence({ force: true, generation: gen });
    }
  }

  private async trackLatestPresence(
    opts: { force?: boolean; generation?: number } = {},
  ): Promise<void> {
    const gen = opts.generation ?? this.roomGeneration;
    if (this.isLeaving || gen !== this.roomGeneration) return;

    const ch = this.channel;
    const payload = this.latestPayload;
    if (!ch || !payload || !this.channelSubscribed) return;

    const hash = serializePresencePayload(payload);
    if (!opts.force && hash === this.lastConfirmedHash) return;

    if (this.trackInFlight) {
      this.pendingTrackForce = this.pendingTrackForce || Boolean(opts.force);
      return;
    }

    this.trackInFlight = true;
    this.pendingTrackForce = false;
    if (this.trackRetryTimer) {
      clearTimeout(this.trackRetryTimer);
      this.trackRetryTimer = null;
    }

    let succeeded = false;
    try {
      const trackedPayload: TrackedRoomPresencePayload = {
        ...payload,
        _trackedAt: Date.now(),
      };
      const res = await ch.track(trackedPayload);
      if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch) {
        return;
      }
      if (res === 'ok') {
        succeeded = true;
        this.lastConfirmedHash = hash;
        this.lastConfirmedAt = Date.now();
        this.trackRetryCount = 0;
      }
    } catch {
      succeeded = false;
    } finally {
      this.trackInFlight = false;
    }

    if (this.isLeaving || gen !== this.roomGeneration || this.channel !== ch) {
      return;
    }

    if (!succeeded) {
      const delay = Math.min(
        this.trackRetryBaseMs * 2 ** this.trackRetryCount,
        this.trackRetryMaxMs,
      );
      this.trackRetryCount += 1;
      this.trackRetryTimer = setTimeout(() => {
        this.trackRetryTimer = null;
        void this.trackLatestPresence({ force: true, generation: gen });
      }, delay);
      return;
    }

    const latest = this.latestPayload;
    if (
      latest &&
      (this.pendingTrackForce || serializePresencePayload(latest) !== this.lastConfirmedHash)
    ) {
      const nextForce = this.pendingTrackForce;
      this.pendingTrackForce = false;
      void this.trackLatestPresence({ force: nextForce, generation: gen });
    }
  }

  private scheduleReconnect(gen: number): void {
    if (this.isLeaving || gen !== this.roomGeneration || this.reconnectTimer) return;
    const delay = Math.min(
      this.reconnectBaseMs * 2 ** this.reconnectAttempts,
      this.reconnectMaxMs,
    );
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.reconnectNow(gen);
    }, delay);
  }

  private async reconnectNow(expectedGen: number): Promise<void> {
    if (
      this.isLeaving ||
      this.reconnecting ||
      expectedGen !== this.roomGeneration ||
      !this.latestPayload ||
      !this.handlers
    ) {
      return;
    }

    this.reconnecting = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    try {
      try {
        const { data } = await this.client.auth.getSession();
        if (data.session?.access_token) {
          await this.client.realtime.setAuth(data.session.access_token);
        }
      } catch {
        // proceed with channel reopen even if getSession/setAuth failed transiently
      }

      if (this.isLeaving || expectedGen !== this.roomGeneration || !this.latestPayload || !this.handlers) {
        return;
      }

      const nextGen = ++this.roomGeneration;
      await this.openChannel(nextGen);
    } finally {
      this.reconnecting = false;
    }
  }

  private attachLifecycleListeners(): void {
    if (typeof window === 'undefined') return;

    const onOnline = () => {
      this.ensurePresenceHealthy({ forceRetrack: true, immediateReconnect: true });
    };
    const onFocus = () => {
      this.ensurePresenceHealthy();
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        this.ensurePresenceHealthy();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    this.lifecycleCleanup = () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }

  private detachLifecycleListeners(): void {
    this.lifecycleCleanup?.();
    this.lifecycleCleanup = null;
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    this.heartbeatTimer = setInterval(() => {
      this.ensurePresenceHealthy({ heartbeat: true });
    }, this.heartbeatIntervalMs);
  }

  private clearTimers(): void {
    if (this.trackRetryTimer) {
      clearTimeout(this.trackRetryTimer);
      this.trackRetryTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
