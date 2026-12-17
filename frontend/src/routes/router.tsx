import { Suspense } from 'react';
import { createBrowserRouter, isRouteErrorResponse, Link, Outlet, useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { adminRoutes } from './admin-routes';
import { customerRoutes } from './customer-routes';
import { FullPageLoader } from './guards';

function RootBoundary() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return <Fallback title={notFound ? 'Page not found' : 'Something went wrong'} body={notFound ? 'The page you are looking for does not exist.' : 'Something went wrong. Please try again.'} />;
}

function Fallback({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="eyebrow text-brand-ink">{title === 'Page not found' ? '404' : 'Error'}</p>
      <h1 className="mt-3 font-display text-[40px] font-semibold text-ink">{title}</h1>
      <p className="mt-2 max-w-sm text-muted">{body}</p>
      <Button asChild className="mt-8">
        <Link to="/">Go home</Link>
      </Button>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    element: (
      <Suspense fallback={<FullPageLoader />}>
        <Outlet />
      </Suspense>
    ),
    errorElement: <RootBoundary />,
    children: [...customerRoutes, ...adminRoutes, { path: '*', element: <Fallback title="Page not found" body="The page you are looking for does not exist." /> }],
  },
]);
