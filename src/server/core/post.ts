import { reddit } from '@devvit/web/server';
import { getDailyChallengeSpec } from '../../shared/daily';

export const createPost = async () => {
  const spec = getDailyChallengeSpec();
  return await reddit.submitCustomPost({
    title: `MINE-COASTER: REDSTONE RAILS — Daily #${spec.routeNumber}: ${spec.routeTitle}`,
    postData: {
      dateKey: spec.dateKey,
      routeNumber: spec.routeNumber,
      routeTitle: spec.routeTitle,
      seed: spec.seed,
    },
  });
};
