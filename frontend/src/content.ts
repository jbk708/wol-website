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
