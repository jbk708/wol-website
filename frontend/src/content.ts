export type TocEntry = {
  level: number;
  id: string;
  text: string;
};

export type ContentPage = {
  title: string;
  description: string;
  html: string;
  toc: TocEntry[];
};

export type ContentSummary = {
  path: string;
  title: string;
  description: string;
  order: number;
};

// The backend puts the current content page into index.html (see site_pages.py), so the
// first render shows the same text as the server-rendered HTML instead of a blank page.
const initialPage = readInitialPage();

function readInitialPage(): { path: string; page: ContentPage } | null {
  const text = document.getElementById("initial-page")?.textContent;
  return text ? JSON.parse(text) : null;
}

export function takeInitialPage(path: string): ContentPage | null {
  return initialPage?.path === path ? initialPage.page : null;
}
