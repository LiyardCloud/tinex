'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ConsentScreen } from '@/modules/connect';

/** /connect?request=… — the OAuth consent screen (TNX-115), without the app chrome, like sign-in. */
export default function ConnectPage() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-4">
      <Suspense fallback={null}>
        <ConnectFromUrl />
      </Suspense>
    </div>
  );
}

function ConnectFromUrl() {
  return <ConsentScreen requestId={useSearchParams().get('request')} />;
}
