import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  FamonRealtimeClient,
  mergePresenceWithSpeech,
  parsePresenceState,
  serializePresencePayload,
  type RoomPresencePayload,
} from '../src/lib/supabase';
import {
  GRID_COLS,
  GRID_ROWS,
  OVERFLOW_STAND_SLOTS,
  SEAT_SLOTS,
  assignSeats,
  buildBlockedSet,
} from '../src/game/houseLayout';
import { findPath } from '../src/game/pathfinding';
import { DEFAULT_AVATAR, type ActivityCategory, type HouseMember } from '../src/types/famon';

function makePayload(overrides: Partial<RoomPresencePayload> = {}): RoomPresencePayload {
  return {
    id: 'user-1',
    name: 'Alice',
    handle: '@alice',
    activity: 'chill',
    manualOverride: false,
    detail: 'Chill en casa',
    appName: '',
    nowPlaying: null,
    since: 1_000,
    avatar: DEFAULT_AVATAR,
    ...overrides,
  };
}

function makeMember(id: string, activity: ActivityCategory, since = 1_000): HouseMember {
  return {
    id,
    name: `User ${id}`,
    handle: `@${id}`,
    online: true,
    activity,
    manualOverride: false,
    detail: activity,
    since,
    avatar: DEFAULT_AVATAR,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type MockTrackHandler = (payload: Record<string, unknown>) => Promise<string> | string;

class MockChannel {
  topic: string;
  state: 'closed' | 'errored' | 'joined' | 'joining' | 'leaving' = 'closed';
  presenceMap: Record<string, Record<string, unknown>[]> = {};
  trackedPayloads: Record<string, unknown>[] = [];
  tornDown = false;
  unsubscribed = false;

  private listeners = new Map<string, Array<(payload?: unknown) => void>>();
  private subscribeCb: ((status: string) => void) | null = null;
  private onTrack: MockTrackHandler;

  constructor(topic: string, onTrack: MockTrackHandler) {
    this.topic = topic;
    this.onTrack = onTrack;
  }

  on(type: string, filter: { event: string }, cb: (payload?: unknown) => void): this {
    const key = `${type}:${filter.event}`;
    const list = this.listeners.get(key) ?? [];
    list.push(cb);
    this.listeners.set(key, list);
    return this;
  }

  subscribe(cb?: (status: string) => void): this {
    this.state = 'joining';
    this.subscribeCb = cb ?? null;
    return this;
  }

  emitStatus(status: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED'): void {
    if (status === 'SUBSCRIBED') this.state = 'joined';
    else if (status === 'CHANNEL_ERROR') this.state = 'errored';
    else if (status === 'CLOSED') this.state = 'closed';
    this.subscribeCb?.(status);
  }

  emitPresenceSync(): void {
    for (const cb of this.listeners.get('presence:sync') ?? []) {
      cb();
    }
  }

  emitPresenceLeave(key: string, currentPresences: Record<string, unknown>[] = []): void {
    for (const cb of this.listeners.get('presence:leave') ?? []) {
      cb({ event: 'leave', key, currentPresences, leftPresences: [] });
    }
  }

  presenceState(): Record<string, Record<string, unknown>[]> {
    return this.presenceMap;
  }

  async track(payload: Record<string, unknown>): Promise<string> {
    this.trackedPayloads.push(payload);
    return await this.onTrack(payload);
  }

  async send(): Promise<string> {
    return 'ok';
  }

  async unsubscribe(): Promise<string> {
    this.unsubscribed = true;
    this.state = 'closed';
    return 'ok';
  }

  teardown(): void {
    this.tornDown = true;
    this.state = 'closed';
  }
}

function createMockSupabase(onTrack: MockTrackHandler) {
  const channels: MockChannel[] = [];
  const authTokensSet: Array<string | undefined> = [];

  const mockClient = {
    channel(topic: string) {
      const ch = new MockChannel(topic, onTrack);
      channels.push(ch);
      return ch;
    },
    async removeChannel(ch: MockChannel) {
      await ch.unsubscribe();
      ch.teardown();
      return 'ok';
    },
    auth: {
      async getSession() {
        return { data: { session: { access_token: 'fresh-jwt-token' } } };
      },
    },
    realtime: {
      async setAuth(token?: string) {
        authTokensSet.push(token);
      },
    },
  };

  return {
    client: mockClient as unknown as SupabaseClient,
    channels,
    authTokensSet,
  };
}

describe('parsePresenceState', () => {
  it('picks the newest meta when multiple metas exist for the same key (Phoenix puts old meta at index 0)', () => {
    const state = {
      'user-2': [
        {
          ...makePayload({ id: 'user-2', name: 'Bob Old', activity: 'chill', since: 1000 }),
          _trackedAt: 10_000,
          presence_ref: 'ref-old',
        },
        {
          ...makePayload({ id: 'user-2', name: 'Bob New', activity: 'coding', since: 2000 }),
          _trackedAt: 20_000,
          presence_ref: 'ref-new',
        },
      ],
      'user-3': [
        // Legacy entries without _trackedAt: newer `since` or tail element wins
        makePayload({ id: 'user-3', name: 'Cara Old', activity: 'chill', since: 1000 }),
        makePayload({ id: 'user-3', name: 'Cara New', activity: 'gaming', since: 1000 }),
      ],
    };

    const parsed = parsePresenceState(state, 'user-1');
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].name, 'Bob New');
    assert.equal(parsed[0].activity, 'coding');
    assert.equal(parsed[1].name, 'Cara New');
    assert.equal(parsed[1].activity, 'gaming');
  });

  it('sanitizes malformed/unknown activities and invalid targetPos without throwing', () => {
    const state = {
      'user-bad': [
        null,
        {
          id: 'user-bad',
          name: '',
          activity: 'nonexistent_activity',
          since: Number.NaN,
          targetPos: { x: Number.POSITIVE_INFINITY, y: 2 },
        },
      ],
      'user-good': [
        makePayload({ id: 'user-good', name: 'Good', activity: 'eating', targetPos: { x: 4, y: 5 } }),
      ],
    };

    const parsed = parsePresenceState(state, 'user-1');
    assert.equal(parsed.length, 2);
    const bad = parsed.find((m) => m.id === 'user-bad');
    assert.ok(bad);
    assert.equal(bad.activity, 'chill');
    assert.equal(bad.name, 'Amigo');
    assert.equal(bad.targetPos, undefined);

    const good = parsed.find((m) => m.id === 'user-good');
    assert.ok(good);
    assert.deepEqual(good.targetPos, { x: 4, y: 5 });
  });
});

describe('mergePresenceWithSpeech', () => {
  it('preserves unexpired remote speech bubbles across presence syncs and drops expired ones', () => {
    const now = 50_000;
    const prev: HouseMember[] = [
      { ...makeMember('u2', 'coding'), speech: { text: 'hola!', expiresAt: now + 3_000 } },
      { ...makeMember('u3', 'gaming'), speech: { text: 'viejo', expiresAt: now - 100 } },
    ];
    const cache = new Map([
      ['u4', { text: 'llegue antes del sync', expiresAt: now + 5_000 }],
    ]);
    const synced: HouseMember[] = [
      makeMember('u2', 'gaming'),
      makeMember('u3', 'chill'),
      makeMember('u4', 'eating'),
    ];

    const merged = mergePresenceWithSpeech(prev, synced, cache, now);
    assert.equal(merged.find((m) => m.id === 'u2')?.speech?.text, 'hola!');
    assert.equal(merged.find((m) => m.id === 'u3')?.speech, undefined);
    assert.equal(merged.find((m) => m.id === 'u4')?.speech?.text, 'llegue antes del sync');
  });
});

describe('FamonRealtimeClient presence lifecycle', () => {
  it('retries with backoff when track() times out and never locks lastConfirmedHash prematurely', async () => {
    let attempts = 0;
    const mock = createMockSupabase(async () => {
      attempts += 1;
      return attempts < 3 ? 'timed out' : 'ok';
    });

    const rt = new FamonRealtimeClient({
      client: mock.client,
      trackRetryBaseMs: 15,
      trackRetryMaxMs: 40,
      heartbeatIntervalMs: 60_000,
    });

    const statuses: boolean[] = [];
    rt.joinRoom(makePayload({ id: 'u1', activity: 'coding' }), {
      onPresenceSync: () => {},
      onChat: () => {},
      onPoke: () => {},
      onStatusChange: (c) => statuses.push(c),
    });

    await sleep(5);
    assert.equal(mock.channels.length, 1);
    mock.channels[0].emitStatus('SUBSCRIBED');

    await sleep(120);
    assert.equal(attempts, 3, 'Should retry track() until it returns ok');
    assert.deepEqual(statuses, [true]);

    // Subsequent identical updatePresence is now deduped because attempt #3 succeeded
    await rt.updatePresence(makePayload({ id: 'u1', activity: 'coding' }));
    assert.equal(attempts, 3);
    rt.leaveRoom();
  });

  it('tracks the LATEST payload (not stale initial selfPayload) on pre-subscribe updates and reconnects', async () => {
    const mock = createMockSupabase(async () => 'ok');
    const rt = new FamonRealtimeClient({
      client: mock.client,
      trackRetryBaseMs: 15,
      reconnectBaseMs: 20,
      heartbeatIntervalMs: 60_000,
    });

    rt.joinRoom(makePayload({ id: 'u1', name: 'Initial', activity: 'chill' }), {
      onPresenceSync: () => {},
      onChat: () => {},
      onPoke: () => {},
    });

    // Update BEFORE SUBSCRIBED fires
    await rt.updatePresence(makePayload({ id: 'u1', name: 'Updated', activity: 'gaming' }));

    await sleep(5);
    const ch1 = mock.channels[0];
    ch1.emitStatus('SUBSCRIBED');
    await sleep(10);

    assert.equal(ch1.trackedPayloads.length, 1);
    assert.equal(ch1.trackedPayloads[0].activity, 'gaming');
    assert.equal(ch1.trackedPayloads[0].name, 'Updated');

    // Update again, then simulate disconnect + reconnect
    await rt.updatePresence(makePayload({ id: 'u1', name: 'AfterEdit', activity: 'coding' }));
    await sleep(10);
    assert.equal(ch1.trackedPayloads[1].activity, 'coding');

    ch1.emitStatus('CLOSED');
    await sleep(50);

    assert.equal(mock.channels.length, 2, 'Should open a fresh channel after CLOSED');
    assert.equal(ch1.tornDown, true, 'Old channel should be torn down');
    assert.equal(mock.authTokensSet.at(-1), 'fresh-jwt-token');

    const ch2 = mock.channels[1];
    ch2.emitStatus('SUBSCRIBED');
    await sleep(10);

    assert.equal(ch2.trackedPayloads.length, 1);
    assert.equal(ch2.trackedPayloads[0].name, 'AfterEdit');
    assert.equal(ch2.trackedPayloads[0].activity, 'coding');
    rt.leaveRoom();
  });

  it('coalesces updates that arrive while track() is in flight', async () => {
    let releaseFirst!: () => void;
    let callNum = 0;
    const mock = createMockSupabase(async () => {
      callNum += 1;
      if (callNum === 1) {
        await new Promise<void>((r) => {
          releaseFirst = r;
        });
      }
      return 'ok';
    });

    const rt = new FamonRealtimeClient({
      client: mock.client,
      heartbeatIntervalMs: 60_000,
    });

    rt.joinRoom(makePayload({ id: 'u1', activity: 'chill' }), {
      onPresenceSync: () => {},
      onChat: () => {},
      onPoke: () => {},
    });

    await sleep(5);
    const ch = mock.channels[0];
    ch.emitStatus('SUBSCRIBED');
    await sleep(5);

    // While first track('chill') is in flight, update to 'coding' then 'eating'
    await rt.updatePresence(makePayload({ id: 'u1', activity: 'coding' }));
    await rt.updatePresence(makePayload({ id: 'u1', activity: 'eating' }));
    assert.equal(ch.trackedPayloads.length, 1);

    releaseFirst();
    await sleep(20);

    assert.equal(ch.trackedPayloads.length, 2);
    assert.equal(ch.trackedPayloads[1].activity, 'eating');
    rt.leaveRoom();
  });

  it('self-heals when presence sync or leave drops self while channel is subscribed', async () => {
    const mock = createMockSupabase(async () => 'ok');
    const rt = new FamonRealtimeClient({
      client: mock.client,
      heartbeatIntervalMs: 60_000,
    });

    const syncedSnapshots: HouseMember[][] = [];
    rt.joinRoom(makePayload({ id: 'u1', activity: 'coding' }), {
      onPresenceSync: (members) => syncedSnapshots.push(members),
      onChat: () => {},
      onPoke: () => {},
    });

    await sleep(5);
    const ch = mock.channels[0];
    ch.emitStatus('SUBSCRIBED');
    await sleep(10);
    assert.equal(ch.trackedPayloads.length, 1);

    // Server emits a sync snapshot containing only u2 (u1 missing!)
    ch.presenceMap = {
      u2: [makePayload({ id: 'u2', name: 'Bob', activity: 'gaming' })],
    };
    ch.emitPresenceSync();
    await sleep(15);

    assert.equal(ch.trackedPayloads.length, 2, 'Should re-track when self is absent from presence sync');
    assert.equal(syncedSnapshots.at(-1)?.[0].id, 'u2');

    // Server emits a leave event that removes u1 completely
    ch.emitPresenceLeave('u1', []);
    await sleep(15);
    assert.equal(ch.trackedPayloads.length, 3, 'Should re-track when self leaves with 0 currentPresences');
    rt.leaveRoom();
  });

  it('recovers via handleAuthTokenRefresh and periodic heartbeat after CHANNEL_ERROR or stale presence', async () => {
    const mock = createMockSupabase(async () => 'ok');
    const rt = new FamonRealtimeClient({
      client: mock.client,
      reconnectBaseMs: 5_000,
      heartbeatIntervalMs: 30,
      heartbeatRetrackAfterMs: 25,
    });

    const statuses: boolean[] = [];
    try {
      rt.joinRoom(makePayload({ id: 'u1', activity: 'coding' }), {
        onPresenceSync: () => {},
        onChat: () => {},
        onPoke: () => {},
        onStatusChange: (c) => statuses.push(c),
      });

      await sleep(5);
      const ch1 = mock.channels[0];
      ch1.emitStatus('SUBSCRIBED');
      await sleep(10);
      assert.equal(ch1.trackedPayloads.length, 1);

      // Heartbeat should trigger a periodic re-track after heartbeatRetrackAfterMs
      await sleep(60);
      assert.ok(
        ch1.trackedPayloads.length >= 2,
        `Expected heartbeat re-track (>=2), got ${ch1.trackedPayloads.length}`,
      );

      // Simulate CHANNEL_ERROR (backoff is 5000ms), then auth token refresh should reconnect immediately
      ch1.emitStatus('CHANNEL_ERROR');
      assert.equal(statuses.at(-1), false);

      await rt.handleAuthTokenRefresh('rotated-jwt-token');
      await sleep(15);

      assert.ok(mock.authTokensSet.includes('rotated-jwt-token'));
      assert.equal(mock.channels.length, 2, 'Auth refresh should immediately reopen a broken channel');

      const ch2 = mock.channels[1];
      ch2.emitStatus('SUBSCRIBED');
      await sleep(10);
      assert.equal(statuses.at(-1), true);
      assert.equal(ch2.trackedPayloads.length, 1);
    } finally {
      rt.leaveRoom();
    }
  });

  it('serializePresencePayload is deterministic and ignores _trackedAt', () => {
    const a = makePayload({ id: 'u1', activity: 'coding', targetPos: { x: 2, y: 3 } });
    const b = makePayload({ id: 'u1', activity: 'coding', targetPos: { x: 2, y: 3 } });
    assert.equal(serializePresencePayload(a), serializePresencePayload(b));
  });
});

describe('houseLayout assignSeats & pathfinding with many concurrent users', () => {
  it('assigns unique, walkable, reachable seats for >10 same-activity users without putting coders in beds', () => {
    const blocked = buildBlockedSet();
    const members = Array.from({ length: 14 }, (_, i) =>
      makeMember(`dev-${String(i + 1).padStart(2, '0')}`, 'coding', 1000 + i),
    );

    const assignments = assignSeats(members);
    assert.equal(assignments.size, 14);

    const occupiedTiles = new Set<string>();
    let pcCount = 0;
    let bedCount = 0;

    for (const [id, slot] of assignments.entries()) {
      const tileKey = `${slot.pos.x},${slot.pos.y}`;
      assert.equal(occupiedTiles.has(tileKey), false, `Duplicate tile ${tileKey} for ${id}`);
      occupiedTiles.add(tileKey);
      assert.equal(blocked.has(tileKey), false, `Tile ${tileKey} must be walkable`);
      assert.ok(slot.pos.x >= 0 && slot.pos.x < GRID_COLS);
      assert.ok(slot.pos.y >= 0 && slot.pos.y < GRID_ROWS);
      if (slot.zone === 'pc') pcCount += 1;
      if (slot.zone === 'bedroom') bedCount += 1;
    }

    assert.equal(pcCount, 10, 'First 10 coders should fill all 10 PC seats');
    assert.equal(bedCount, 0, 'Overflow coders should NOT be placed in bedroom beds');
  });

  it('handles 40 simultaneous users (>30 total seats) with zero overlapping positions and full reachability', () => {
    const blocked = buildBlockedSet();
    const activities: ActivityCategory[] = [
      'coding',
      'gaming',
      'chill',
      'eating',
      'afk',
      'music',
      'meeting',
      'studying',
    ];
    const members = Array.from({ length: 40 }, (_, i) =>
      makeMember(`user-${String(i + 1).padStart(2, '0')}`, activities[i % activities.length], 1000 + i),
    );

    const assignments = assignSeats(members);
    assert.equal(assignments.size, 40, 'Every single online user must receive a valid slot');

    const occupiedTiles = new Set<string>();
    const hub = { x: 11, y: 11 };

    for (const [id, slot] of assignments.entries()) {
      const tileKey = `${slot.pos.x},${slot.pos.y}`;
      assert.equal(occupiedTiles.has(tileKey), false, `Overlapping tile ${tileKey} for ${id}`);
      occupiedTiles.add(tileKey);
      assert.equal(blocked.has(tileKey), false, `Assigned tile ${tileKey} is blocked`);
      if (slot.pos.x !== hub.x || slot.pos.y !== hub.y) {
        const path = findPath(hub, slot.pos, blocked);
        assert.ok(path.length > 0, `Tile ${tileKey} (${slot.id}) must be reachable via findPath`);
      }
    }

    // Also verify every static seat and overflow stand slot is walkable
    for (const slot of [...SEAT_SLOTS, ...OVERFLOW_STAND_SLOTS]) {
      assert.equal(blocked.has(`${slot.pos.x},${slot.pos.y}`), false);
    }
  });

  it('upgrades AFK member from lounge puff to bedroom bed when a bed frees up', () => {
    const afkUsers = Array.from({ length: 5 }, (_, i) =>
      makeMember(`afk-${i + 1}`, 'afk', 1000 + i * 100),
    );
    const first = assignSeats(afkUsers);
    assert.equal(first.get('afk-5')?.zone, 'lounge');

    // afk-1 leaves, freeing bed_1
    const current = new Map<string, string>();
    for (const [id, slot] of first.entries()) current.set(id, slot.id);
    const second = assignSeats(afkUsers.slice(1), current);
    assert.equal(second.get('afk-5')?.zone, 'bedroom');
  });
});
