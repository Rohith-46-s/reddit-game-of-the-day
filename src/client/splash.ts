import { requestExpandedMode } from '@devvit/web/client';

const startButton = document.getElementById('start-button') as HTMLButtonElement | null;
startButton?.addEventListener('click', (e) => { void requestExpandedMode(e, 'game3d'); });

try {
  const raw = window.localStorage.getItem('mine_coaster_save_v2');
  if (raw && startButton) {
    const save = JSON.parse(raw) as { story?: { currentLevel?: number; checkpointDistanceMeters?: number; collectedKeyIndices?: unknown[]; completedLevels?: unknown[] } };
    const story = save.story;
    if (story && ((story.currentLevel ?? 0) > 0 || (story.checkpointDistanceMeters ?? 0) > 0 || (story.collectedKeyIndices?.length ?? 0) > 0 || (story.completedLevels?.length ?? 0) > 0)) startButton.textContent = 'Continue';
  }
} catch { /* Start a new story when there is no readable local save. */ }
