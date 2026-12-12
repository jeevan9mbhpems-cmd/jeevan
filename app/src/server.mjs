/**
 * Standalone entrypoint used inside the Docker container and docker-compose stack.
 */

import { createStandaloneApp } from './app.mjs';

const PORT = Number(process.env.PORT) || 3000;
const { app } = createStandaloneApp();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`shipgate-task-api listening on http://0.0.0.0:${PORT}`);
});
