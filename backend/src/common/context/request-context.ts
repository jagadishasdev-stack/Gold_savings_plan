import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestMeta {
  requestId: string;
  ip?: string;
  userAgent?: string;
}

const storage = new AsyncLocalStorage<RequestMeta>();

export const RequestContext = {
  run<T>(meta: RequestMeta, fn: () => T): T {
    return storage.run(meta, fn);
  },
  get(): RequestMeta | undefined {
    return storage.getStore();
  },
};
