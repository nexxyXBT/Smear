import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

interface VercelRequest {
  method?: string;
  body?: {
    initData?: string;
    playerKey?: string;
    username?: string;
    height?: number;
    streak?: number;
    shavingsGrams?: number;
    erasedPercent?: number;
  };
}

interface VercelResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
}

function verifyTelegramInitData(initData: string, botToken: string) {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const a = Buffer.from(expectedHash, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const userRaw = params.get('user');
  if (!userRaw) return null;
  return JSON.parse(userRaw) as { id: number; username?: string; first_name?: string };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  if (!supabaseUrl || !serviceKey) {
    res.status(503).json({ error: 'Supabase server credentials not configured' });
    return;
  }

  const body = req.body || {};
  const height = Math.max(0, Math.min(9999, Math.floor(Number(body.height) || 0)));
  const streak = Math.max(0, Math.min(999, Math.floor(Number(body.streak) || 0)));
  const shavingsGrams = Math.max(0, Math.min(99999, Math.floor(Number(body.shavingsGrams) || 0)));
  const erasedPercent = Math.max(0, Math.min(100, Number(body.erasedPercent) || 0));

  let playerKey = String(body.playerKey || '').trim().slice(0, 64);
  let telegramId: number | null = null;
  let username = String(body.username || 'eraser_anon').trim().slice(0, 32);

  if (body.initData && botToken) {
    const verified = verifyTelegramInitData(body.initData, botToken);
    if (!verified) {
      res.status(401).json({ error: 'Invalid Telegram initData signature' });
      return;
    }
    telegramId = verified.id;
    playerKey = `tg_${verified.id}`;
    username = verified.username ? `@${verified.username}` : verified.first_name || `tg_${verified.id}`;
  }

  if (!playerKey) {
    res.status(400).json({ error: 'Missing player identity' });
    return;
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false }
  });

  const { data, error } = await supabase.rpc('upsert_smear_score', {
    p_player_key: playerKey,
    p_telegram_id: telegramId,
    p_username: username,
    p_height: height,
    p_streak: streak,
    p_shavings_grams: shavingsGrams,
    p_erased_percent: erasedPercent
  });

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.status(200).json({ ok: true, result: Array.isArray(data) ? data[0] : data });
}
