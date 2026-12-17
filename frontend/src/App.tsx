import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { queryClient } from '@/api/query-client';
import { applyTheme } from '@/config/theme';
import { APP_CONFIG } from '@/config/app.config';
import { useBranding } from '@/hooks/use-branding';
import { router } from '@/routes/router';

/** Applies the tenant's theme and brand colour once branding loads. */
function ThemeSync() {
  const { themeId, primaryColor, storeName, loaded } = useBranding();
  useEffect(() => {
    applyTheme(themeId, primaryColor);
    document.title = `${storeName} · Gold Savings`;
  }, [themeId, primaryColor, storeName, loaded]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeSync />
      <RouterProvider router={router} />
      <Toaster
        position="top-center"
        toastOptions={{
          classNames: {
            toast: '!rounded-lg !border !border-line !bg-surface !text-ink !shadow-lift !font-sans',
            description: '!text-muted',
          },
        }}
      />
    </QueryClientProvider>
  );
}

applyTheme(APP_CONFIG.THEME_ID, APP_CONFIG.PRIMARY_COLOR);
