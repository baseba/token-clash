import { run } from './cli.js';

const result = run(process.env, process.cwd());
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode = result.code;
