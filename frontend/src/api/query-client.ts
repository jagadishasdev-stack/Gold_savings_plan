import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from './errors';

/** The store switched a feature off while the app was open: reload the app config so menus and routes update. */
function onFeatureDisabled(error: unknown) {
  if (error instanceof ApiError && error.code === 'FEATURE_DISABLED') void queryClient.invalidateQueries({ queryKey: ['app-config'] });
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onFeatureDisabled }),
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      onFeatureDisabled(error);
      // Mutations can opt out when they render the error inline.
      if (mutation.meta?.silent) return;
      toast.error(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.');
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => {
        if (error instanceof ApiError && (error.status >= 400 && error.status < 500)) return false;
        return count < 2;
      },
    },
  },
});

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { silent?: boolean };
  }
}
