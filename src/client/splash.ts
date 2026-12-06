import { requestExpandedMode } from '@devvit/web/client';
import type { DailyOverviewResponse } from '../shared/api';
import { getDailyChallengeSpec } from '../shared/daily';

const startButton = document.getElementById('start-button');
const routeEl = document.getElementById('splash-route');
const streakEl = document.getElementById('splash-streak');
const bestEl = document.getElementById('splash-best');
const ridersEl = document.getElementById('splash-riders');
const playerRow = document.getElementById('splash-player');
const avatarEl = document.getElementById('splash-avatar') as HTMLImageElement | null;
const identityEl = document.getElementById('splash-identity');

startButton?.addEventListener('click', (e) => {
  void requestExpandedMode(e, 'game3d');
});

function renderFallbackSpec(): void {
  const spec = getDailyChallengeSpec();
  if (routeEl) {
    routeEl.textContent = `${spec.dateLabel} · Daily #${spec.routeNumber} · ${spec.routeTitle}`;
  }
}

async function hydrateSplash(): Promise<void> {
  renderFallbackSpec();
  try {
    const res = await fetch('/api/daily');
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !contentType.includes('application/json')) return;
    const data = (await res.json()) as DailyOverviewResponse;

    if (routeEl && data.spec) {
      routeEl.textContent = `${data.spec.dateLabel} · Daily #${data.spec.routeNumber} · ${data.spec.routeTitle}`;
    }
    if (streakEl) {
      streakEl.textContent = `${data.streak}d`;
    }
    if (bestEl) {
      bestEl.textContent = data.dailyBestScore > 0 ? `${data.dailyBestScore.toLocaleString()} pts` : '—';
    }
    if (ridersEl) {
      ridersEl.textContent = String(data.totalRidersToday);
    }

    if (playerRow && identityEl && (data.username || data.subredditName)) {
      const parts: string[] = [];
      if (data.username) parts.push(`u/${data.username}`);
      if (data.subredditName) parts.push(`r/${data.subredditName}`);
      identityEl.textContent = parts.join(' · ');
      playerRow.hidden = false;
      if (avatarEl && data.snoovatarUrl) {
        avatarEl.src = data.snoovatarUrl;
        avatarEl.hidden = false;
        avatarEl.addEventListener('error', () => {
          avatarEl.hidden = true;
        });
      }
    }
  } catch {
    // Keep clean local fallback spec
  }
}

void hydrateSplash();
