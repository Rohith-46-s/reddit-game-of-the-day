import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'MINE-COASTER: REDSTONE RAILS — Canyon Run',
  });
};
