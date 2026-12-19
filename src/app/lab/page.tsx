import { Header } from "@/components/shell/header";
import { Lab } from "@/components/lab/lab";

export const metadata = { title: "Wafer lab · Kaaran" };

export default function LabPage() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <Lab />
      </main>
    </>
  );
}
