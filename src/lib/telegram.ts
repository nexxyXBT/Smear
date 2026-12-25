export interface TgUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: { user?: TgUser };
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramMiniApp(): {
  isTelegram: boolean;
  playerKey: string;
  username: string;
  telegramId: number | null;
  initData: string;
} {
  const tg = getTelegramWebApp();
  if (tg && tg.initDataUnsafe?.user) {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    tg.setHeaderColor?.('#F2F6FA');
    tg.setBackgroundColor?.('#F2F6FA');

    const user = tg.initDataUnsafe.user;
    const display = user.username
      ? `@${user.username}`
      : [user.first_name, user.last_name].filter(Boolean).join(' ') || `tg_${user.id}`;

    return {
      isTelegram: true,
      playerKey: `tg_${user.id}`,
      username: display,
      telegramId: user.id,
      initData: tg.initData || ''
    };
  }

  let savedKey = localStorage.getItem('smear_player_key');
  if (!savedKey) {
    savedKey = `web_${crypto.randomUUID().slice(0, 12)}`;
    localStorage.setItem('smear_player_key', savedKey);
  }
  const savedName = localStorage.getItem('smear_player_name') || 'Guest';

  return {
    isTelegram: false,
    playerKey: savedKey,
    username: savedName,
    telegramId: null,
    initData: ''
  };
}

export function triggerHaptic(kind: 'drop' | 'perfect' | 'rip') {
  const hf = getTelegramWebApp()?.HapticFeedback;
  if (!hf) return;
  if (kind === 'drop') hf.impactOccurred('light');
  else if (kind === 'perfect') hf.notificationOccurred('success');
  else hf.notificationOccurred('error');
}

export function shareScore(height: number, erasedPercent: number) {
  const text = `I stacked ${height} erasers in SMEAR STACK and erased ${erasedPercent.toFixed(1)}% of 2026. Trying to undo it, making it worse. $SMEAR`;
  const tg = getTelegramWebApp();
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(window.location.origin)}&text=${encodeURIComponent(text)}`;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
    return;
  }
  if (navigator.share) {
    navigator.share({ title: 'Smear Stack', text, url: window.location.href }).catch(() => {});
    return;
  }
  window.open(
    `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`,
    '_blank',
    'noopener,noreferrer'
  );
}
