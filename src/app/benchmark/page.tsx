import { Header } from "@/components/shell/header";
import { Bench } from "@/components/benchmark/bench";

export const metadata = { title: "Benchmark · Kaaran" };

export default function BenchmarkPage() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <Bench />
      </main>
    </>
  );
}
