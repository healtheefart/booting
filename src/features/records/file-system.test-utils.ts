// 테스트용 expo-file-system 대용품(메모리). `jest.mock('expo-file-system', () => require('./file-system.test-utils').fakeModule)`로 쓴다.
// 앱 코드는 이 파일을 import하지 않는다.

const join = (parts: unknown[]): string => {
  const raw = parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri));
  return raw.reduce((acc, p, i) => (i === 0 ? p : `${acc.replace(/\/$/, '')}/${p.replace(/^\//, '')}`), '');
};

export const files = new Map<string, string>();
export const dirs = new Set<string>();
export const failures = { write: false, move: false, delete: false, list: false };

export function resetFakeFs(): void {
  files.clear();
  dirs.clear();
  failures.write = false;
  failures.move = false;
  failures.delete = false;
  failures.list = false;
  dirs.add('file:///docs');
}

class FakeFile {
  uri: string;
  constructor(...parts: unknown[]) {
    this.uri = join(parts);
  }
  get exists(): boolean {
    return files.has(this.uri);
  }
  get name(): string {
    return this.uri.slice(this.uri.lastIndexOf('/') + 1);
  }
  async text(): Promise<string> {
    const v = files.get(this.uri);
    if (v === undefined) throw new Error(`no such file: ${this.uri}`);
    return v;
  }
  async arrayBuffer(): Promise<ArrayBuffer> {
    const v = files.get(this.uri);
    if (v === undefined) throw new Error(`no such file: ${this.uri}`);
    return new TextEncoder().encode(v).buffer as ArrayBuffer;
  }
  async write(content: string): Promise<void> {
    if (failures.write) throw new Error('disk full');
    files.set(this.uri, content);
  }
  async move(dest: FakeFile, options?: { overwrite?: boolean }): Promise<void> {
    if (failures.move) throw new Error('move failed');
    const v = files.get(this.uri);
    if (v === undefined) throw new Error(`no such file: ${this.uri}`);
    if (files.has(dest.uri) && !options?.overwrite) throw new Error('dest exists');
    files.delete(this.uri);
    files.set(dest.uri, v);
    this.uri = dest.uri;
  }
  delete(): void {
    if (failures.delete) throw new Error('delete failed');
    if (!files.delete(this.uri)) throw new Error(`no such file: ${this.uri}`);
  }
}

class FakeDirectory {
  uri: string;
  constructor(...parts: unknown[]) {
    this.uri = join(parts);
  }
  get exists(): boolean {
    return dirs.has(this.uri);
  }
  create(): void {
    dirs.add(this.uri);
  }
  list(): FakeFile[] {
    if (failures.list) throw new Error('list failed');
    return [...files.keys()]
      .filter((k) => k.startsWith(`${this.uri}/`) && !k.slice(this.uri.length + 1).includes('/'))
      .map((k) => new FakeFile(k));
  }
}

export const fakeModule = {
  File: FakeFile,
  Directory: FakeDirectory,
  Paths: { document: new FakeDirectory('file:///docs') },
};
