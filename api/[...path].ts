import app from '../src/server/app.ts';

// Vercel Node.js function entrypoint. Keep local Vite startup out of this import graph.
export default function handler(req: Parameters<typeof app>[0], res: Parameters<typeof app>[1]) {
  return app(req, res);
}
