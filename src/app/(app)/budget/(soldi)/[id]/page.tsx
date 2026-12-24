import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CategorySlot } from "@/features/budget/CategorySlot";
import { categoryExists } from "@/features/budget/data";
import { pageContext } from "@/features/budget/server";

export const metadata: Metadata = { title: "Categoria del budget" };

export default async function BudgetCategoryRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // A malformed id is just "not found": it never reaches the database.
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { db } = await pageContext();
  if (!(await categoryExists(db, id))) notFound();
  return <CategorySlot id={id} />;
}
