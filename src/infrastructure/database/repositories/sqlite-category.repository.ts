import { and, asc, count, eq, isNotNull, isNull, sql } from "drizzle-orm";

import type { Category, CategoryKind } from "@/domain/entities/category";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { CategoryInput } from "@/domain/schemas";

import type { DataSource } from "../data-source";
import { budgets, categories, notDeleted, repeatingPayments, transactions } from "../schema";
import { ArchivableRepository } from "./archivable.repository";

export class SQLiteCategoryRepository extends ArchivableRepository<Category, CategoryInput> implements CategoryRepository {
  constructor(ds: DataSource) {
    super(ds, categories);
  }

  async list(options: { kind?: CategoryKind; includeArchived?: boolean } = {}): Promise<Category[]> {
    return this.ds.db
      .select()
      .from(categories)
      .where(
        and(
          options.kind ? eq(categories.kind, options.kind) : undefined,
          options.includeArchived ? undefined : isNull(categories.archivedAt),
        ),
      )
      .orderBy(asc(categories.sortOrder), sql`lower(${categories.name})`);
  }

  async usage(id: string): Promise<{ transactions: number; repeating: number }> {
    const [[tx], [rep]] = await Promise.all([
      this.ds.db.select({ n: count() }).from(transactions).where(and(eq(transactions.categoryId, id), notDeleted())),
      this.ds.db.select({ n: count() }).from(repeatingPayments).where(eq(repeatingPayments.categoryId, id)),
    ]);
    return { transactions: tx.n, repeating: rep.n };
  }

  /** Only called when nothing live uses it. Deleted transactions that still point at it go first, for good. */
  override async delete(id: string): Promise<void> {
    // Not in an exclusive transaction: that connection has foreign keys (and their cascades) off.
    await this.ds.db.delete(transactions).where(and(eq(transactions.categoryId, id), isNotNull(transactions.deletedAt)));
    await super.delete(id);
  }

  async merge(fromId: string, intoId: string): Promise<void> {
    await this.ds.exclusive(async (tx) => {
      // No foreign-key checks on this connection, so check the target here.
      const target = await tx.select({ id: categories.id }).from(categories).where(eq(categories.id, intoId)).limit(1);
      if (target.length === 0) throw new Error("Merge target category is missing.");
      await tx
        .update(transactions)
        .set({ categoryId: intoId, updatedAt: new Date() })
        .where(eq(transactions.categoryId, fromId));
      await tx
        .update(repeatingPayments)
        .set({ categoryId: intoId, updatedAt: new Date() })
        .where(eq(repeatingPayments.categoryId, fromId));
      // The merged category's budget goes with it; the target keeps its own. Deleted by hand:
      // exclusive transactions run on a second connection where foreign keys (and cascades) are off.
      await tx.delete(budgets).where(eq(budgets.categoryId, fromId));
      await tx.delete(categories).where(eq(categories.id, fromId));
    });
  }
}
