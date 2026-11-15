import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Identity } from './config.js';

export interface User extends Identity { id: string; createdAt: string; lastSeenAt: string }

let lastWrite: Promise<unknown> = Promise.resolve();

export function upsertUser(root: string, identity: Identity, issuer: string): Promise<User> {
  const task = lastWrite.then(() => writeUser(root, identity, issuer));
  lastWrite = task.catch(() => undefined);
  return task;
}

async function writeUser(root: string, identity: Identity, issuer: string): Promise<User> {
  const directory = path.join(root, 'data');
  const file = path.join(directory, 'auth-users.json');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  let users: User[] = [];
  try { users = JSON.parse(await readFile(file, 'utf8')) as User[]; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const id = `${issuer}|${identity.subject}`;
  const now = new Date().toISOString();
  const previous = users.find((user) => user.id === id);
  const user: User = { ...identity, id, createdAt: previous?.createdAt ?? now, lastSeenAt: now };
  const next = [...users.filter((entry) => entry.id !== id), user];
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(next, null, 2), { mode: 0o600, flag: 'wx' });
  await rename(temporary, file);
  return user;
}
