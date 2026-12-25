import { Suspense } from 'react';
import PageClient from './page-client';

export default function Page() {
  return <Suspense fallback={<p>Loading...</p>}><PageClient /></Suspense>;
}
