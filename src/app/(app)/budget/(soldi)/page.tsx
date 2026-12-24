import type { Metadata } from "next";
import { CategorySlot } from "@/features/budget/CategorySlot";

export const metadata: Metadata = { title: "Soldi" };

export default function BudgetRoute() {
  return <CategorySlot id={null} />;
}
