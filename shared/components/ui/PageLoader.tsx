import { PageBody } from '@/components/tinex/page-header';
import { ScreenSkeleton } from '@/components/tinex/states';

interface PageLoaderProps {
  /** Read by screen readers; the skeleton itself has no text. */
  message?: string;
}

/**
 * Loading state of the not-yet-ported pages: the v2 skeleton instead of a spinner, so no page
 * flashes «No Accounts» or 0,00 while data loads (G1, TNX-32). Removed in TNX-101.
 */
export default function PageLoader({ message = 'Loading...' }: PageLoaderProps) {
  return (
    <PageBody>
      <span className="sr-only">{message}</span>
      <ScreenSkeleton />
    </PageBody>
  );
}
