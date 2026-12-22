import { eq } from "drizzle-orm";

import type { DataSource } from "../data-source";
import type { accounts, categories } from "../schema";

type ArchivableTable = typeof accounts | typeof categories;

/**
 * What the account and category repositories share: the same id, archive and timestamp columns,
 * so the same reads and writes. Each subclass adds its own list and in-use checks.
 */
export class ArchivableRepository<Row, Input extends object> {
  protected readonly ds: DataSource;
  private readonly table: ArchivableTable;
  constructor(ds: DataSource, table: ArchivableTable) {
    this.ds = ds;
    this.table = table;
  }

  async getById(id: string): Promise<Row | null> {
    const rows = await this.ds.db.select().from(this.table).where(eq(this.table.id, id)).limit(1);
    return (rows[0] as Row | undefined) ?? null;
  }

  async create(input: Input, id?: string): Promise<Row> {
    // shortcut: the union of the two tables can't type the values; Input is checked by the subclass's interface.
    const rows = await this.ds.db.insert(this.table).values({ id: id ?? this.ds.newId(), ...input } as never).returning();
    return rows[0] as Row;
  }

  async update(id: string, input: Input): Promise<Row | null> {
    const rows = await this.ds.db
      .update(this.table)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(this.table.id, id))
      .returning();
    return (rows[0] as Row | undefined) ?? null;
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    await this.ds.db
      .update(this.table)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(eq(this.table.id, id));
  }

  async delete(id: string): Promise<void> {
    await this.ds.db.delete(this.table).where(eq(this.table.id, id));
  }
}
