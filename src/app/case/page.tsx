import { Header } from "@/components/shell/header";
import { Workspace } from "@/components/case/workspace";

export const metadata = { title: "Investigation · Kaaran" };

export default function CasePage() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <Workspace />
      </main>
    </>
  );
}
