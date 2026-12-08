import { requestExpandedMode } from '@devvit/web/client';
import type { DailyOverviewResponse } from '../shared/api';
import { getDailyChallengeSpec } from '../shared/daily';

const startButton = document.getElementById('start-button') as HTMLButtonElement | null;
const routeEl = document.getElementById('splash-route');
const streakEl = document.getElementById('splash-streak');
const bestEl = document.getElementById('splash-best');
const ridersEl = document.getElementById('splash-riders');
const playerRow = document.getElementById('splash-player');
const avatarEl = document.getElementById('splash-avatar') as HTMLImageElement | null;
const identityEl = document.getElementById('splash-identity');

startButton?.addEventListener('click', (e) => {
  if (!startButton || startButton.disabled) return;
  const previousLabel = startButton.textContent || 'Play';
  startButton.disabled = true;
  startButton.setAttribute('aria-busy', 'true');
  startButton.textContent = 'Loading…';
  document.body.classList.add('launching-game');
  try {
    requestExpandedMode(e, 'game3d');
  } catch (error) {
    startButton.disabled = false;
    startButton.removeAttribute('aria-busy');
    startButton.textContent = previousLabel;
    document.body.classList.remove('launching-game');
    console.error('Could not open the game:', error);
  }
});

const fallback = getDailyChallengeSpec();
if (routeEl) routeEl.textContent = `${fallback.dateLabel} · Daily #${fallback.routeNumber} · ${fallback.routeTitle}`;

try {
  const raw = window.localStorage.getItem('mine_coaster_save_v2');
  const save = raw ? JSON.parse(raw) as { story?: { currentLevel?: number; checkpointDistanceMeters?: number; collectedKeyIndices?: unknown[]; completedLevels?: unknown[] } } : null;
  const story = save?.story;
  if (story && ((story.currentLevel ?? 0) > 0 || (story.checkpointDistanceMeters ?? 0) > 0 || (story.collectedKeyIndices?.length ?? 0) > 0 || (story.completedLevels?.length ?? 0) > 0)) {
    if (startButton) startButton.textContent = 'Play / Continue';
  }
} catch { /* Keep the daily challenge entry when a local save cannot be read. */ }

async function hydrateDailyStats(): Promise<void> {
  try {
    const response = await fetch('/api/daily');
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('application/json')) return;
    const data = await response.json() as DailyOverviewResponse;
    if (routeEl) routeEl.textContent = `${data.spec.dateLabel} · Daily #${data.spec.routeNumber} · ${data.spec.routeTitle}`;
    if (streakEl) streakEl.textContent = `${data.streak}d`;
    if (bestEl) bestEl.textContent = data.dailyBestScore > 0 ? `${data.dailyBestScore.toLocaleString()} pts` : '—';
    if (ridersEl) ridersEl.textContent = String(data.totalRidersToday);
    if (playerRow && identityEl && (data.username || data.subredditName)) {
      identityEl.textContent = [data.username ? `u/${data.username}` : '', data.subredditName ? `r/${data.subredditName}` : ''].filter(Boolean).join(' · ');
      playerRow.hidden = false;
      if (avatarEl && data.snoovatarUrl) { avatarEl.src = data.snoovatarUrl; avatarEl.hidden = false; avatarEl.addEventListener('error', () => { avatarEl.hidden = true; }); }
    }
  } catch { /* Keep the local seeded challenge fallback. */ }
}
void hydrateDailyStats();
