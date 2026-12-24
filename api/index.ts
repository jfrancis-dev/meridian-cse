// The one Vercel function. vercel.json sends every /api request here.
// Vercel ignores folders that start with "_", so _lib holds the rest of the API.
import { start } from './_lib/start.js';

export default start(process.env);
