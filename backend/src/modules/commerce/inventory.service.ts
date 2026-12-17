import { HttpStatus, Injectable } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { PrismaService, Tx } from '../../prisma/prisma.service';

export interface Movement {
  tenantId: string;
  productId: string;
  variantId?: string | null;
  type: InventoryMovementType;
  /** Signed quantity: + adds stock, − removes it */
  quantity: number;
  reason?: string | null;
  orderId?: string | null;
  createdById?: string | null;
}

/**
 * Stock is changed only through `move`, which row-locks the stock record, refuses
 * to go below zero, and writes an append-only inventory movement. It also flips a
 * product between ACTIVE and OUT_OF_STOCK when its last unit sells or is restocked.
 */
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  private async lockRow(tx: Tx, productId: string, variantId: string | null) {
    const rows = variantId
      ? await tx.$queryRaw<{ id: string; quantity: number }[]>`SELECT id, quantity FROM inventory WHERE product_id = ${productId}::uuid AND variant_id = ${variantId}::uuid FOR UPDATE`
      : await tx.$queryRaw<{ id: string; quantity: number }[]>`SELECT id, quantity FROM inventory WHERE product_id = ${productId}::uuid AND variant_id IS NULL FOR UPDATE`;
    return rows[0] ?? null;
  }

  async move(tx: Tx, m: Movement) {
    if (!Number.isInteger(m.quantity) || m.quantity === 0) throw new AppException('INVALID_QUANTITY', 'Quantity must be a non-zero whole number');
    const variantId = m.variantId ?? null;
    let row = await this.lockRow(tx, m.productId, variantId);
    if (!row) {
      await tx.inventory.create({ data: { tenantId: m.tenantId, productId: m.productId, variantId, quantity: 0 } });
      row = await this.lockRow(tx, m.productId, variantId);
    }
    const balance = row!.quantity + m.quantity;
    if (balance < 0) {
      throw new AppException('INSUFFICIENT_STOCK', 'Not enough stock available for this item', HttpStatus.CONFLICT, [], { available: row!.quantity });
    }
    await tx.inventory.update({ where: { id: row!.id }, data: { quantity: balance } });
    await tx.inventoryMovement.create({
      data: { tenantId: m.tenantId, productId: m.productId, variantId, type: m.type, quantity: m.quantity, balanceAfter: balance, reason: m.reason, orderId: m.orderId, createdById: m.createdById },
    });
    await this.syncStatus(tx, m.productId);
    return balance;
  }

  /** Total sellable units of a product (all variants, or the base row). */
  async available(db: Tx | PrismaService, productId: string) {
    const agg = await db.inventory.aggregate({ where: { productId }, _sum: { quantity: true } });
    return agg._sum.quantity ?? 0;
  }

  private async syncStatus(tx: Tx, productId: string) {
    const product = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { status: true } });
    const units = await this.available(tx, productId);
    if (units === 0 && product.status === 'ACTIVE') await tx.product.update({ where: { id: productId }, data: { status: 'OUT_OF_STOCK' } });
    if (units > 0 && product.status === 'OUT_OF_STOCK') await tx.product.update({ where: { id: productId }, data: { status: 'ACTIVE' } });
  }

  async list(tenantId: string, q: { page: number; limit: number; search?: string; stock?: 'LOW' | 'OUT'; branchId?: string }) {
    const where: Prisma.InventoryWhereInput = {
      tenantId,
      product: { deletedAt: null, ...(q.branchId && { OR: [{ branchId: q.branchId }, { branchId: null }] }), ...(q.search && { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { sku: { contains: q.search, mode: 'insensitive' } }] }) },
      ...(q.stock === 'OUT' && { quantity: 0 }),
    };
    // "Low" compares two columns, which Prisma cannot express, so filter those ids in SQL first.
    if (q.stock === 'LOW') {
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`SELECT id FROM inventory WHERE tenant_id = ${tenantId}::uuid AND quantity <= low_stock_threshold`;
      where.id = { in: ids.map((r) => r.id) };
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.inventory.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true, status: true, branch: { select: { name: true } }, images: { where: { isPrimary: true }, take: 1, select: { url: true } } } },
          variant: { select: { id: true, name: true, sku: true } },
        },
        orderBy: [{ quantity: 'asc' }, { updatedAt: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.inventory.count({ where }),
    ]);
    return paginate(items.map((i) => ({ ...i, isLow: i.quantity <= i.lowStockThreshold })), total, q);
  }

  async movements(tenantId: string, q: { page: number; limit: number; productId?: string }) {
    const where: Prisma.InventoryMovementWhereInput = { tenantId, ...(q.productId && { productId: q.productId }) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        include: { product: { select: { name: true, sku: true } }, variant: { select: { name: true } }, order: { select: { id: true, orderNumber: true } } },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    const userIds = [...new Set(items.map((i) => i.createdById).filter((x): x is string => !!x))];
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return paginate(items.map((i) => ({ ...i, createdByName: i.createdById ? users.get(i.createdById) ?? null : null })), total, q);
  }
}
