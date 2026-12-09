export type ChangedFile = { readonly status: 'added' | 'modified' | 'deleted'; readonly path: string } | { readonly status: 'renamed'; readonly path: string; readonly from: string };

export interface Commit {
  readonly sha: string;
  readonly subject: string;
  readonly files: readonly ChangedFile[];
}

export interface PullRequestChanges {
  readonly title: string;
  readonly files: readonly ChangedFile[];
  readonly commits: readonly Commit[];
}

export interface GitOutput {
  title: string;
  nameStatus: string;
  log: string;
}

export const COMMIT_START = '\u001e';
export const SUBJECT_START = '\u001f';

export class UnreadableGitOutput extends Error {}

const SINGLE_PATH: Readonly<Record<string, 'added' | 'modified' | 'deleted'>> = { A: 'added', M: 'modified', T: 'modified', D: 'deleted' };

function parseFiles(nameStatus: string): ChangedFile[] {
  const words = nameStatus.split('\0').filter((word) => word !== '');
  const files: ChangedFile[] = [];
  for (let i = 0; i < words.length; ) {
    const letter = words[i].charAt(0);
    const single = SINGLE_PATH[letter];
    if (single !== undefined && words[i + 1] !== undefined) {
      files.push({ status: single, path: words[i + 1] });
      i += 2;
    } else if (letter === 'R' && words[i + 2] !== undefined) {
      files.push({ status: 'renamed', from: words[i + 1], path: words[i + 2] });
      i += 3;
    } else {
      throw new UnreadableGitOutput(`unexpected \`git diff --name-status -z\` entry '${words.slice(i, i + 3).join(' ')}'`);
    }
  }
  return files;
}

function parseCommit(record: string): Commit {
  const headerEnd = record.indexOf('\0');
  const header = headerEnd === -1 ? record : record.slice(0, headerEnd);
  const subjectAt = header.indexOf(SUBJECT_START);
  if (subjectAt === -1) throw new UnreadableGitOutput(`unexpected \`git log\` record '${header}'`);
  const files = headerEnd === -1 ? '' : record.slice(headerEnd + 1).replace(/^\n/, '');
  return { sha: header.slice(0, subjectAt), subject: header.slice(subjectAt + 1), files: parseFiles(files) };
}

export function parseChanges(output: GitOutput): PullRequestChanges {
  const commits = output.log.split(COMMIT_START).filter((record) => record !== '').map(parseCommit);
  return { title: output.title.trim(), files: parseFiles(output.nameStatus), commits };
}
