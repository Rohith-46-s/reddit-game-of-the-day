import type {
  StoryProgressResponse,
  StoryReportResponse,
  StoryFarmStateResponse,
  StoryRestartResponse,
  StoryPlantRequest,
  StoryWaterRequest,
  StoryHarvestRequest,
  StoryEatRequest,
} from '../../../shared/api';
import type { StoryRunReport } from '../../../shared/story/validate';

async function fetchStoryJsonSafe<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, init);
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export class StoryClient {
  public async fetchServerProgress(): Promise<StoryProgressResponse | null> {
    return fetchStoryJsonSafe<StoryProgressResponse>('/api/story/progress');
  }

  public async submitStoryReport(report: StoryRunReport): Promise<StoryReportResponse | null> {
    return fetchStoryJsonSafe<StoryReportResponse>('/api/story/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
    });
  }

  public async fetchFarmState(): Promise<StoryFarmStateResponse | null> {
    return fetchStoryJsonSafe<StoryFarmStateResponse>('/api/story/farm');
  }

  public async plantCrop(req: StoryPlantRequest): Promise<StoryFarmStateResponse | null> {
    return fetchStoryJsonSafe<StoryFarmStateResponse>('/api/story/plant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
  }

  public async waterCrop(req: StoryWaterRequest): Promise<StoryFarmStateResponse | null> {
    return fetchStoryJsonSafe<StoryFarmStateResponse>('/api/story/water', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
  }

  public async harvestCrop(req: StoryHarvestRequest): Promise<StoryFarmStateResponse | null> {
    return fetchStoryJsonSafe<StoryFarmStateResponse>('/api/story/harvest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
  }

  public async eatCrop(req: StoryEatRequest): Promise<StoryFarmStateResponse | null> {
    return fetchStoryJsonSafe<StoryFarmStateResponse>('/api/story/eat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
  }

  public async restartStory(): Promise<StoryRestartResponse | null> {
    return fetchStoryJsonSafe<StoryRestartResponse>('/api/story/restart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
