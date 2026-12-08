import { reddit } from '@devvit/web/server';
import { getDailyChallengeSpec } from '../../shared/daily';

export const createPost = async () => {
  const spec = getDailyChallengeSpec();
  return await reddit.submitCustomPost({
    title: 'MINE-COASTER: REDSTONE RAILS — Rescue Fern',
    postData: {
      dateKey: spec.dateKey,
      routeNumber: spec.routeNumber,
      routeTitle: spec.routeTitle,
      seed: spec.seed,
    },
  });
};
