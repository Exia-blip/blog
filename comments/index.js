import { createWalineWorker } from '@waline/worker';

const app = createWalineWorker();

export default {
  fetch(request, env, ctx) {
    if (typeof env?.JWT_TOKEN !== 'string' || env.JWT_TOKEN.trim().length < 32) {
      return new Response('Configure JWT_TOKEN as a Worker secret (at least 32 characters).', {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    return app.fetch(request, env, ctx);
  },
};
