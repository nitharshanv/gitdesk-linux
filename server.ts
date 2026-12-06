import { createGitDeskApp } from './server/app.ts';

const PORT = 3000;

async function startServer() {
  const app = await createGitDeskApp({
    devVite: process.env.NODE_ENV !== 'production',
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GitDesk for Linux running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GitDesk server:', err);
  process.exit(1);
});
