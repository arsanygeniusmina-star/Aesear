import app from '../server.ts';

// Route every /api/* request through the existing Express API.
// Use the explicit TypeScript extension so Vercel's ESM function bundler
// resolves and bundles the server entrypoint instead of leaving a bare import.
export default app;
