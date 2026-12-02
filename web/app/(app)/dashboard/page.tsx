import { feed, REASONS } from "@/lib/feed";
import { Overview } from "./overview";

export const revalidate = 30;
export const metadata = { title: "AlphaProof dashboard" };

export default async function Dashboard() {
  return <Overview feed={await feed()} reasons={REASONS} />;
}
