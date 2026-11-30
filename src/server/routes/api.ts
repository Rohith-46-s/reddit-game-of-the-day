import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type { HealthResponse } from '../../shared/api';

export const api = new Hono();

api.get('/health', (c) => {
  return c.json<HealthResponse>({ status: 'ok', postId: context.postId ?? null });
});
