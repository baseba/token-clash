import { run } from './cli.js';
import { exitAfterOutput } from './exit.js';

await exitAfterOutput(await run(process.argv.slice(2), process.cwd(), process.env.GITHUB_STEP_SUMMARY));
