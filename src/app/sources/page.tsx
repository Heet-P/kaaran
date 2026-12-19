import { Header } from "@/components/shell/header";
import { Sources } from "@/components/sources/sources";

export const metadata = { title: "Data sources · Kaaran" };

export default function SourcesPage() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <Sources />
      </main>
    </>
  );
}
