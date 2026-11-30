import app from '../server';

// Route every /api/* request through the existing Express API.
// Vercel serves the Vite dist/ output separately as static assets.
export default app;
