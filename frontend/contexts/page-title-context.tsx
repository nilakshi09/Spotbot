"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

// Lets a page set the dashboard header title, for routes whose URL ends in an ID
const PageTitleContext = createContext<{ title: string | null; setTitle: (title: string | null) => void }>({
  title: null,
  setTitle: () => {},
});

export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<string | null>(null);
  return <PageTitleContext.Provider value={{ title, setTitle }}>{children}</PageTitleContext.Provider>;
}

export function usePageTitle(title: string | null) {
  const { setTitle } = useContext(PageTitleContext);
  useEffect(() => {
    setTitle(title);
    return () => setTitle(null);
  }, [title, setTitle]);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function PageTitle({ pathname }: { pathname: string }) {
  const { title } = useContext(PageTitleContext);
  const lastSegment = pathname.split('/').pop() || 'Dashboard';
  return (
    <h2 className={`text-sm font-medium text-muted ${title ? '' : 'capitalize'}`}>
      {title ?? (UUID.test(lastSegment) ? 'Report' : lastSegment)}
    </h2>
  );
}
