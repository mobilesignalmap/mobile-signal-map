// Runs the server on Cloudflare Workers, with a D1 database. The settings are in wrangler.jsonc.

import { createApp } from './app.js';

const app = (env) => createApp({
  db: async (statements) => {
    const answers = await env.DB.batch(statements.map(([sql, ...values]) => env.DB.prepare(sql).bind(...values)));
    return answers.map((answer) => answer.results);
  },
  mayPost: async (address) => (await env.LIMITER.limit({ key: address })).success,
  settings: env,
});

export default {
  // Cloudflare sets this header itself and overwrites what a visitor sends in it.
  fetch: (request, env) => app(env).fetch(request, request.headers.get('cf-connecting-ip') ?? ''),
  scheduled: (event, env) => app(env).jobs(),
};
