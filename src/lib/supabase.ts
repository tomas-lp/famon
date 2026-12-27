import { createClient, type RealtimeChannel, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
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

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export function isSupabaseEnvReady(): boolean {
  return SUPABASE_URL.startsWith('https://') && SUPABASE_KEY.length > 20;
}

export class FamonRealtimeClient {
  private client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private lastTrackedHash = '';

  constructor() {
    this.client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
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

  joinRoom(
    selfPayload: RoomPresencePayload,
    handlers: {
      onPresenceSync: (members: HouseMember[]) => void;
      onChat: (msg: ChatMessage) => void;
      onPoke: (targetId: string, fromName: string, emoji: string) => void;
    },
  ): void {
    this.leaveRoom();
    const ch = this.client.channel(`room:${MAIN_ROOM_CODE}`, {
      config: { presence: { key: selfPayload.id } },
    });

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState<RoomPresencePayload>();
      const members: HouseMember[] = [];
      for (const key of Object.keys(state)) {
        const latest = state[key]?.[0];
        if (!latest) continue;
        members.push({
          ...latest,
          avatar: normalizeAvatarConfig(latest.avatar),
          online: true,
          isSelf: latest.id === selfPayload.id,
        });
      }
      handlers.onPresenceSync(members);
    });

    ch.on('broadcast', { event: 'chat' }, ({ payload }) => {
      handlers.onChat(payload as ChatMessage);
    });

    ch.on('broadcast', { event: 'poke' }, ({ payload }) => {
      const p = payload as { targetId: string; fromName: string; emoji: string };
      handlers.onPoke(p.targetId, p.fromName, p.emoji);
    });

    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        this.lastTrackedHash = JSON.stringify(selfPayload);
        await ch.track(selfPayload);
      }
    });

    this.channel = ch;
  }

  async updatePresence(payload: RoomPresencePayload): Promise<void> {
    if (!this.channel) return;
    const hash = JSON.stringify(payload);
    if (hash === this.lastTrackedHash) return;
    this.lastTrackedHash = hash;
    await this.channel.track(payload);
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
    this.lastTrackedHash = '';
    if (this.channel) {
      this.client.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
