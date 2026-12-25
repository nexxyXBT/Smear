import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface LeaderboardEntry {
  player_key: string;
  username: string;
  best_height: number;
  best_streak: number;
  shavings_grams: number;
  erased_percent: number;
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

const LOCAL_LB_KEY = 'smear_local_leaderboard_v1';

const SEED_ENTRIES: LeaderboardEntry[] = [
  { player_key: 'seed_1', username: '@imsmear', best_height: 44, best_streak: 9, shavings_grams: 186, erased_percent: 4.4 },
  { player_key: 'seed_2', username: '@margin_called', best_height: 36, best_streak: 6, shavings_grams: 154, erased_percent: 3.6 },
  { player_key: 'seed_3', username: '@pink_crumbs', best_height: 29, best_streak: 5, shavings_grams: 120, erased_percent: 2.9 },
  { player_key: 'seed_4', username: '@ctrl_z_2026', best_height: 22, best_streak: 4, shavings_grams: 98, erased_percent: 2.2 },
  { player_key: 'seed_5', username: '@torn_paper', best_height: 15, best_streak: 2, shavings_grams: 64, erased_percent: 1.5 }
];

function readLocalBoard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_LB_KEY);
    if (!raw) return [...SEED_ENTRIES];
    const parsed = JSON.parse(raw) as LeaderboardEntry[];
    return Array.isArray(parsed) && parsed.length ? parsed : [...SEED_ENTRIES];
  } catch {
    return [...SEED_ENTRIES];
  }
}

function writeLocalBoard(entries: LeaderboardEntry[]) {
  try {
    localStorage.setItem(LOCAL_LB_KEY, JSON.stringify(entries.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchLeaderboard(limit = 20): Promise<{
  entries: LeaderboardEntry[];
  error: string | null;
}> {
  if (supabase) {
    const { data, error } = await supabase
      .from('smear_scores')
      .select('player_key, username, best_height, best_streak, shavings_grams, erased_percent')
      .order('best_height', { ascending: false })
      .order('best_streak', { ascending: false })
      .limit(limit);

    if (!error && data) {
      return { entries: data as LeaderboardEntry[], error: null };
    }
    return {
      entries: readLocalBoard().slice(0, limit),
      error: error?.message || 'Could not reach Supabase leaderboard. Showing local scores.'
    };
  }

  return {
    entries: readLocalBoard()
      .sort((a, b) => b.best_height - a.best_height || b.best_streak - a.best_streak)
      .slice(0, limit),
    error: null
  };
}

export async function submitScore(payload: {
  playerKey: string;
  telegramId: number | null;
  username: string;
  initData: string;
  height: number;
  streak: number;
  shavingsGrams: number;
  erasedPercent: number;
}): Promise<{ savedRemote: boolean; isNewBest: boolean }> {
  const localBoard = readLocalBoard();
  const idx = localBoard.findIndex((e) => e.player_key === payload.playerKey);
  let localNewBest = false;
  if (idx === -1) {
    localBoard.push({
      player_key: payload.playerKey,
      username: payload.username,
      best_height: payload.height,
      best_streak: payload.streak,
      shavings_grams: payload.shavingsGrams,
      erased_percent: payload.erasedPercent
    });
    localNewBest = true;
  } else if (payload.height > localBoard[idx].best_height) {
    localBoard[idx] = {
      ...localBoard[idx],
      username: payload.username,
      best_height: payload.height,
      best_streak: Math.max(localBoard[idx].best_streak, payload.streak),
      shavings_grams: payload.shavingsGrams,
      erased_percent: payload.erasedPercent
    };
    localNewBest = true;
  }
  writeLocalBoard(localBoard);

  if (payload.initData) {
    try {
      const res = await fetch('/api/submit-score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const json = await res.json();
        return { savedRemote: true, isNewBest: Boolean(json?.result?.is_new_best ?? localNewBest) };
      }
    } catch {
      // Fall through to direct Supabase RPC
    }
  }

  if (supabase) {
    const { data, error } = await supabase.rpc('upsert_smear_score', {
      p_player_key: payload.playerKey,
      p_telegram_id: payload.telegramId,
      p_username: payload.username,
      p_height: payload.height,
      p_streak: payload.streak,
      p_shavings_grams: payload.shavingsGrams,
      p_erased_percent: payload.erasedPercent
    });
    if (!error) {
      const row = Array.isArray(data) ? data[0] : data;
      return { savedRemote: true, isNewBest: Boolean(row?.is_new_best ?? localNewBest) };
    }
  }

  return { savedRemote: false, isNewBest: localNewBest };
}
