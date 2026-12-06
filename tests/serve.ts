import { createServer, preview } from 'vite';

export default async function serve() {
  const options = { host: 'localhost', port: Number(process.env.E2E_PORT ?? 4179), strictPort: true };
  if (process.env.E2E_DEV === '1') {
    const app = await createServer({ server: options });
    await app.listen();
    return () => app.close();
  }
  const app = await preview({ preview: options });
  return () => new Promise<void>((resolve, reject) => {
    app.httpServer.close(error => error ? reject(error) : resolve());
    app.httpServer.closeAllConnections();
  });
}
