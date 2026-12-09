import { run } from './cli.js';

process.exit(await run(process.argv.slice(2), process.cwd(), process.env.GITHUB_STEP_SUMMARY));
