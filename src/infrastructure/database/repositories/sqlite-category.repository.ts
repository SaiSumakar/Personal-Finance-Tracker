import { and, asc, eq, isNull, sql } from "drizzle-orm";

import type { Category, CategoryKind } from "@/domain/entities/category";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { CategoryInput } from "@/domain/schemas";

import type { DataSource } from "../data-source";
import { budgets, categories, transactions } from "../schema";

export class SQLiteCategoryRepository implements CategoryRepository {
  private readonly ds: DataSource;
  constructor(ds: DataSource) {
    this.ds = ds;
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

  async getById(id: string): Promise<Category | null> {
    const rows = await this.ds.db.select().from(categories).where(eq(categories.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async create(input: CategoryInput): Promise<Category> {
    const rows = await this.ds.db
      .insert(categories)
      .values({ id: this.ds.newId(), ...input })
      .returning();
    return rows[0];
  }

  async update(id: string, input: CategoryInput): Promise<Category | null> {
    const rows = await this.ds.db
      .update(categories)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(categories.id, id))
      .returning();
    return rows[0] ?? null;
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    await this.ds.db
      .update(categories)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(eq(categories.id, id));
  }

  async delete(id: string): Promise<void> {
    await this.ds.db.delete(categories).where(eq(categories.id, id));
  }

  async hasTransactions(id: string): Promise<boolean> {
    const rows = await this.ds.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.categoryId, id))
      .limit(1);
    return rows.length > 0;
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
      // The merged category's budget goes with it; the target keeps its own. Deleted by hand:
      // exclusive transactions run on a second connection where foreign keys (and cascades) are off.
      await tx.delete(budgets).where(eq(budgets.categoryId, fromId));
      await tx.delete(categories).where(eq(categories.id, fromId));
    });
  }
}
