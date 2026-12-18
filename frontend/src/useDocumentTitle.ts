import { useEffect } from "react";

const SITE_NAME = "Web of Life 3";

export default function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (title === undefined) return;
    document.title =
      title && title !== SITE_NAME ? `${title} - ${SITE_NAME}` : SITE_NAME;
  }, [title]);
}
