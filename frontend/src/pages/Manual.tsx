import { useParams } from "react-router";
import ContentPage from "./ContentPage.tsx";

export default function Manual() {
  const { slug } = useParams();
  return <ContentPage key={slug} path={`manuals/${slug}`} showToc />;
}
