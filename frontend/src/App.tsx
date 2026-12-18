import { Route, Routes } from "react-router";
import Layout from "./Layout.tsx";
import Home from "./pages/Home.tsx";
import Genomes from "./pages/Genomes.tsx";
import GenomeDetail from "./pages/GenomeDetail.tsx";
import Taxonomy from "./pages/Taxonomy.tsx";
import Downloads from "./pages/Downloads.tsx";
import Manuals from "./pages/Manuals.tsx";
import Manual from "./pages/Manual.tsx";
import ContentPage from "./pages/ContentPage.tsx";
import Admin from "./pages/Admin.tsx";
import NotFound from "./pages/NotFound.tsx";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="genomes" element={<Genomes />} />
        <Route path="genomes/:id" element={<GenomeDetail />} />
        <Route path="taxonomy" element={<Taxonomy />} />
        <Route path="taxonomy/:rank/:name" element={<Taxonomy />} />
        <Route path="downloads" element={<Downloads />} />
        <Route path="manuals" element={<Manuals />} />
        <Route path="manuals/:slug" element={<Manual />} />
        <Route path="about" element={<ContentPage path="about" />} />
        <Route path="admin" element={<Admin />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
