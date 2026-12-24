// Local development only. On Vercel, api/index.ts is the entry.
import { serve } from '@hono/node-server';
import { start } from './start.js';

serve({ fetch: start(process.env).fetch, port: 3000 }, () => console.log('API on port 3000'));
