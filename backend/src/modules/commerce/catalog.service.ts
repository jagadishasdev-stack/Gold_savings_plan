import { Injectable } from '@nestjs/common';
import { Prisma, Product } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { removeUpload } from '../../common/utils/uploads';
import { PrismaService, Tx } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import {
  CategoryDto, CollectionDto, ProductDto, ProductImagesDto, ProductQueryDto, ProductVariantsDto, StockAdjustmentDto, UpdateCategoryDto, UpdateCollectionDto, UpdateProductDto,
} from './catalog.dto';
import { InventoryService } from './inventory.service';
import { PricingService } from './pricing.service';

export const slugify = (v: string) =>
  v.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120) || 'item';

const PRODUCT_LIST_INCLUDE = {
  category: { select: { id: true, name: true } },
  collection: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true } },
  inventory: { select: { quantity: true, lowStockThreshold: true, variantId: true } },
} satisfies Prisma.ProductInclude;

/** Admin catalogue: categories, collections, products, images, variants and stock. */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pricing: PricingService,
    private readonly inventory: InventoryService,
  ) {}

  // ─── Categories ──────────────────────────────────────────────────────────

  async categories(tenantId: string) {
    const rows = await this.prisma.productCategory.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null } }, subProducts: { where: { deletedAt: null } } } } },
    });
    return rows.map(({ _count, ...c }) => ({ ...c, productCount: _count.products + _count.subProducts }));
  }

  private async uniqueSlug(db: Tx | PrismaService, model: 'productCategory' | 'productCollection', tenantId: string, name: string, exceptId?: string) {
    const base = slugify(name);
    for (let i = 0; i < 50; i++) {
      const slug = i ? `${base}-${i + 1}` : base;
      const clash = await (db[model] as any).findFirst({ where: { tenantId, slug, ...(exceptId && { id: { not: exceptId } }) }, select: { id: true } });
      if (!clash) return slug;
    }
    throw AppException.conflict('SLUG_TAKEN', 'Choose a different name');
  }

  private async assertParent(tenantId: string, parentId: string | null | undefined, selfId?: string) {
    if (!parentId) return;
    if (parentId === selfId) throw AppException.unprocessable('INVALID_PARENT', 'A category cannot be its own parent');
    const parent = await this.prisma.productCategory.findFirst({ where: { id: parentId, tenantId, deletedAt: null } });
    if (!parent) throw AppException.notFound('Parent category');
    // Keep the tree two levels deep (category → sub-category), which is what the storefront renders.
    if (parent.parentId) throw AppException.unprocessable('INVALID_PARENT', 'Sub-categories cannot have their own sub-categories');
  }

  async createCategory(actor: StaffActor, dto: CategoryDto) {
    await this.assertParent(actor.tenantId, dto.parentId);
    return this.prisma.runInTransaction(async (tx) => {
      const c = await tx.productCategory.create({ data: { ...dto, tenantId: actor.tenantId, slug: await this.uniqueSlug(tx, 'productCategory', actor.tenantId, dto.name) } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'CATEGORY_CREATED', entityType: 'ProductCategory', entityId: c.id, newValue: c });
      return c;
    });
  }

  async updateCategory(actor: StaffActor, id: string, dto: UpdateCategoryDto) {
    await this.assertParent(actor.tenantId, dto.parentId, id);
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.productCategory.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!before) throw AppException.notFound('Category');
      if (dto.parentId && (await tx.productCategory.count({ where: { parentId: id, deletedAt: null } }))) {
        throw AppException.unprocessable('INVALID_PARENT', 'This category has sub-categories, so it cannot become a sub-category');
      }
      const c = await tx.productCategory.update({
        where: { id },
        data: { ...dto, ...(dto.name && dto.name !== before.name && { slug: await this.uniqueSlug(tx, 'productCategory', actor.tenantId, dto.name, id) }) },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'CATEGORY_UPDATED', entityType: 'ProductCategory', entityId: id, oldValue: before, newValue: c });
      return c;
    });
  }

  async deleteCategory(actor: StaffActor, id: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const c = await tx.productCategory.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!c) throw AppException.notFound('Category');
      const [products, children] = await Promise.all([
        tx.product.count({ where: { deletedAt: null, OR: [{ categoryId: id }, { subcategoryId: id }] } }),
        tx.productCategory.count({ where: { parentId: id, deletedAt: null } }),
      ]);
      if (products || children) throw AppException.conflict('CATEGORY_IN_USE', `Move its ${products} product(s) and ${children} sub-categories first`);
      await tx.productCategory.update({ where: { id }, data: { deletedAt: new Date(), status: 'INACTIVE', slug: `${c.slug}--deleted-${Date.now()}` } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'CATEGORY_DELETED', entityType: 'ProductCategory', entityId: id, oldValue: c });
      return null;
    });
  }

  // ─── Collections ─────────────────────────────────────────────────────────

  async collections(tenantId: string) {
    const rows = await this.prisma.productCollection.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
    });
    return rows.map(({ _count, ...c }) => ({ ...c, productCount: _count.products }));
  }

  async createCollection(actor: StaffActor, dto: CollectionDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const c = await tx.productCollection.create({ data: { ...dto, tenantId: actor.tenantId, slug: await this.uniqueSlug(tx, 'productCollection', actor.tenantId, dto.name) } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'COLLECTION_CREATED', entityType: 'ProductCollection', entityId: c.id, newValue: c });
      return c;
    });
  }

  async updateCollection(actor: StaffActor, id: string, dto: UpdateCollectionDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.productCollection.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!before) throw AppException.notFound('Collection');
      const c = await tx.productCollection.update({
        where: { id },
        data: { ...dto, ...(dto.name && dto.name !== before.name && { slug: await this.uniqueSlug(tx, 'productCollection', actor.tenantId, dto.name, id) }) },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'COLLECTION_UPDATED', entityType: 'ProductCollection', entityId: id, oldValue: before, newValue: c });
      return c;
    });
  }

  async deleteCollection(actor: StaffActor, id: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const c = await tx.productCollection.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!c) throw AppException.notFound('Collection');
      // Products simply leave the collection; they are not deleted.
      await tx.product.updateMany({ where: { collectionId: id }, data: { collectionId: null } });
      await tx.productCollection.update({ where: { id }, data: { deletedAt: new Date(), status: 'INACTIVE', slug: `${c.slug}--deleted-${Date.now()}` } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'COLLECTION_DELETED', entityType: 'ProductCollection', entityId: id, oldValue: c });
      return null;
    });
  }

  // ─── Products ────────────────────────────────────────────────────────────

  private productScope(actor: StaffActor): Prisma.ProductWhereInput {
    // Branch staff see their branch's pieces and those available everywhere.
    return { tenantId: actor.tenantId, deletedAt: null, ...(actor.branchId && { OR: [{ branchId: actor.branchId }, { branchId: null }] }) };
  }

  async listProducts(actor: StaffActor, q: ProductQueryDto) {
    const where: Prisma.ProductWhereInput = {
      AND: [
        this.productScope(actor),
        {
          ...(q.status && { status: q.status }),
          ...(q.categoryId && { OR: [{ categoryId: q.categoryId }, { subcategoryId: q.categoryId }] }),
          ...(q.collectionId && { collectionId: q.collectionId }),
          ...(q.branchId && { branchId: q.branchId }),
          ...(q.featured === 'true' && { isFeatured: true }),
          ...(q.stock === 'OUT' && { status: 'OUT_OF_STOCK' as const }),
        },
        ...(q.search ? [{ OR: [{ name: { contains: q.search, mode: 'insensitive' as const } }, { sku: { contains: q.search, mode: 'insensitive' as const } }, { tags: { has: q.search.toLowerCase() } }] }] : []),
      ],
    };
    if (q.stock === 'LOW') {
      const ids = await this.prisma.$queryRaw<{ productId: string }[]>`SELECT DISTINCT product_id AS "productId" FROM inventory WHERE tenant_id = ${actor.tenantId}::uuid AND quantity <= low_stock_threshold`;
      (where.AND as Prisma.ProductWhereInput[]).push({ id: { in: ids.map((r) => r.productId) } });
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({ where, include: PRODUCT_LIST_INCLUDE, orderBy: [{ updatedAt: q.order }], ...skipTake(q) }),
      this.prisma.product.count({ where }),
    ]);
    return paginate(
      items.map(({ inventory, images, ...p }) => ({
        ...p,
        imageUrl: images[0]?.url ?? null,
        stock: inventory.reduce((n, i) => n + i.quantity, 0),
        lowStock: inventory.some((i) => i.quantity <= i.lowStockThreshold),
      })),
      total,
      q,
    );
  }

  async getProduct(actor: StaffActor, id: string) {
    const p = await this.prisma.product.findFirst({
      where: { ...this.productScope(actor), id },
      include: {
        category: { select: { id: true, name: true } },
        subcategory: { select: { id: true, name: true } },
        collection: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { orderBy: { sortOrder: 'asc' } },
        inventory: true,
        _count: { select: { orderItems: true, wishlisted: true } },
      },
    });
    if (!p) throw AppException.notFound('Product');
    const [rates, offers] = await Promise.all([this.pricing.currentRates(actor.tenantId), this.pricing.liveOffers(actor.tenantId)]);
    return { ...p, pricing: this.pricing.quote(p, rates, offers), stock: p.inventory.reduce((n, i) => n + i.quantity, 0) };
  }

  private async assertRefs(tenantId: string, dto: Partial<ProductDto>) {
    const checks: Promise<void>[] = [];
    const exists = async (count: Promise<number>, entity: string) => {
      if (!(await count)) throw AppException.notFound(entity);
    };
    if (dto.categoryId) checks.push(exists(this.prisma.productCategory.count({ where: { id: dto.categoryId, tenantId, deletedAt: null } }), 'Category'));
    if (dto.subcategoryId) {
      checks.push(
        this.prisma.productCategory.findFirst({ where: { id: dto.subcategoryId, tenantId, deletedAt: null } }).then((s) => {
          if (!s) throw AppException.notFound('Sub-category');
          if (dto.categoryId && s.parentId !== dto.categoryId) throw AppException.unprocessable('INVALID_SUBCATEGORY', 'The sub-category does not belong to the chosen category');
        }),
      );
    }
    if (dto.collectionId) checks.push(exists(this.prisma.productCollection.count({ where: { id: dto.collectionId, tenantId, deletedAt: null } }), 'Collection'));
    if (dto.branchId) checks.push(exists(this.prisma.branch.count({ where: { id: dto.branchId, tenantId, deletedAt: null } }), 'Branch'));
    await Promise.all(checks);
  }

  private validatePricing(p: Pick<Product, 'pricingMode' | 'metal' | 'purity' | 'netWeight' | 'mrp' | 'offerPrice'>) {
    if (p.pricingMode === 'RATE_LINKED') {
      if (p.metal !== 'GOLD') throw AppException.unprocessable('INVALID_PRICING', 'Rate-linked pricing is available for gold products only');
      if (!p.netWeight || new Prisma.Decimal(p.netWeight).lte(0)) throw AppException.unprocessable('INVALID_PRICING', 'Net weight is required for rate-linked pricing');
      const purity = (p.purity ?? '').toUpperCase();
      if (!['18K', '22K', '24K', 'K18', 'K22', 'K24', '750', '916', '999', '995'].includes(purity)) {
        throw AppException.unprocessable('INVALID_PRICING', 'Rate-linked pricing needs an 18K, 22K or 24K purity');
      }
    } else if (!p.mrp && !p.offerPrice) {
      throw AppException.unprocessable('INVALID_PRICING', 'Enter an MRP or offer price, or switch to rate-linked pricing');
    }
    if (p.mrp && p.offerPrice && new Prisma.Decimal(p.offerPrice).gt(p.mrp)) throw AppException.unprocessable('INVALID_PRICING', 'Offer price cannot be above the MRP');
  }

  private dec(v: string | null | undefined) {
    return v === undefined ? undefined : v === null ? null : new Prisma.Decimal(v);
  }

  /**
   * Jewellery ERP integration (Phase 3 of
   * /Users/a1989/.claude/plans/velvet-painting-kernighan.md — live stock
   * mirror): the ERP's Article_Number is already unique per tenant, same as
   * `sku` here, so it's the join key — no extra field/migration needed.
   * Used by the bridge to decide create-vs-update before mirroring an item.
   */
  async findBySku(tenantId: string, sku: string) {
    const p = await this.prisma.product.findFirst({ where: { tenantId, sku: sku.toUpperCase() }, include: { inventory: true } });
    if (!p) return null;
    return { id: p.id, stock: p.inventory.reduce((n, i) => n + i.quantity, 0) };
  }

  async createProduct(actor: StaffActor, dto: ProductDto) {
    const branchId = actor.branchId ?? dto.branchId ?? null;
    await this.assertRefs(actor.tenantId, { ...dto, branchId });
    if (await this.prisma.product.count({ where: { tenantId: actor.tenantId, sku: dto.sku } })) throw AppException.conflict('SKU_TAKEN', `SKU ${dto.sku} is already used`);
    const { stockQuantity, lowStockThreshold, ...fields } = dto;
    const data = {
      ...fields,
      branchId,
      tenantId: actor.tenantId,
      purity: dto.purity?.toUpperCase() ?? null,
      grossWeight: this.dec(dto.grossWeight), netWeight: this.dec(dto.netWeight), stoneWeight: this.dec(dto.stoneWeight),
      wastagePercent: this.dec(dto.wastagePercent) ?? 0, makingCharges: this.dec(dto.makingCharges) ?? 0, stoneCharges: this.dec(dto.stoneCharges) ?? 0,
      otherCharges: this.dec(dto.otherCharges) ?? 0, taxPercent: this.dec(dto.taxPercent) ?? 3, mrp: this.dec(dto.mrp), offerPrice: this.dec(dto.offerPrice),
      tags: (dto.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
      pricingMode: dto.pricingMode ?? 'FIXED',
      metal: dto.metal ?? 'GOLD',
    };
    this.validatePricing(data as any);
    const priced = await this.pricing.storedPrice(actor.tenantId, data as any);
    return this.prisma.runInTransaction(async (tx) => {
      // A product with no stock cannot be ACTIVE; it starts as OUT_OF_STOCK instead.
      const status = data.status === 'ACTIVE' && !stockQuantity ? 'OUT_OF_STOCK' : data.status ?? 'DRAFT';
      const p = await tx.product.create({ data: { ...data, ...priced, status } as Prisma.ProductUncheckedCreateInput });
      await tx.inventory.create({ data: { tenantId: actor.tenantId, productId: p.id, quantity: 0, lowStockThreshold: lowStockThreshold ?? 2 } });
      if (stockQuantity) await this.inventory.move(tx, { tenantId: actor.tenantId, productId: p.id, type: 'OPENING', quantity: stockQuantity, reason: 'Opening stock', createdById: actor.id });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'PRODUCT_CREATED', entityType: 'Product', entityId: p.id, newValue: { ...p, stockQuantity } });
      return tx.product.findUniqueOrThrow({ where: { id: p.id } });
    });
  }

  async updateProduct(actor: StaffActor, id: string, dto: UpdateProductDto) {
    const before = await this.prisma.product.findFirst({ where: { ...this.productScope(actor), id } });
    if (!before) throw AppException.notFound('Product');
    if (dto.status === 'ARCHIVED' && !actor.permissions.includes('products.delete')) throw AppException.forbidden('Archiving a product needs the products.delete permission');
    await this.assertRefs(actor.tenantId, { categoryId: dto.categoryId ?? before.categoryId, subcategoryId: dto.subcategoryId === undefined ? before.subcategoryId : dto.subcategoryId, collectionId: dto.collectionId, branchId: dto.branchId });
    if (dto.sku && dto.sku !== before.sku && (await this.prisma.product.count({ where: { tenantId: actor.tenantId, sku: dto.sku } }))) {
      throw AppException.conflict('SKU_TAKEN', `SKU ${dto.sku} is already used`);
    }
    const patch = {
      ...dto,
      ...(dto.purity !== undefined && { purity: dto.purity?.toUpperCase() ?? null }),
      ...(actor.branchId && { branchId: undefined }),
      grossWeight: this.dec(dto.grossWeight), netWeight: this.dec(dto.netWeight), stoneWeight: this.dec(dto.stoneWeight),
      wastagePercent: this.dec(dto.wastagePercent) ?? undefined, makingCharges: this.dec(dto.makingCharges) ?? undefined, stoneCharges: this.dec(dto.stoneCharges) ?? undefined,
      otherCharges: this.dec(dto.otherCharges) ?? undefined, taxPercent: this.dec(dto.taxPercent) ?? undefined, mrp: this.dec(dto.mrp), offerPrice: this.dec(dto.offerPrice),
      ...(dto.tags && { tags: dto.tags.map((t) => t.trim().toLowerCase()).filter(Boolean) }),
    };
    const merged = { ...before, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as Product;
    this.validatePricing(merged);
    const priced = await this.pricing.storedPrice(actor.tenantId, merged);
    return this.prisma.runInTransaction(async (tx) => {
      let status = patch.status;
      if (status === 'ACTIVE' && (await this.inventory.available(tx, id)) === 0) status = 'OUT_OF_STOCK';
      const p = await tx.product.update({ where: { id }, data: { ...patch, status, ...priced } as Prisma.ProductUncheckedUpdateInput });
      const action = dto.status && dto.status !== before.status ? `PRODUCT_${dto.status === 'ARCHIVED' ? 'ARCHIVED' : 'STATUS_CHANGED'}` : 'PRODUCT_UPDATED';
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action, entityType: 'Product', entityId: id, oldValue: before, newValue: p });
      return p;
    });
  }

  async archiveProduct(actor: StaffActor, id: string) {
    const before = await this.prisma.product.findFirst({ where: { ...this.productScope(actor), id } });
    if (!before) throw AppException.notFound('Product');
    return this.prisma.runInTransaction(async (tx) => {
      // Soft delete: order history keeps pointing at the product.
      await tx.product.update({ where: { id }, data: { status: 'ARCHIVED', visible: false, deletedAt: new Date(), sku: `${before.sku}~${Date.now().toString(36)}`.slice(0, 60) } });
      await tx.cartItem.deleteMany({ where: { productId: id } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'PRODUCT_DELETED', entityType: 'Product', entityId: id, oldValue: before });
      return null;
    });
  }

  async setImages(actor: StaffActor, id: string, dto: ProductImagesDto) {
    const product = await this.prisma.product.findFirst({ where: { ...this.productScope(actor), id }, include: { images: true } });
    if (!product) throw AppException.notFound('Product');
    const keepIds = new Set(dto.images.map((i) => i.id).filter(Boolean));
    const unknown = dto.images.filter((i) => i.id && !product.images.some((x) => x.id === i.id));
    if (unknown.length) throw AppException.notFound('Product image');
    const primaryIndex = Math.max(0, dto.images.findIndex((i) => i.isPrimary));
    const removed = product.images.filter((i) => !keepIds.has(i.id));
    const images = await this.prisma.runInTransaction(async (tx) => {
      await tx.productImage.deleteMany({ where: { productId: id, id: { notIn: [...keepIds] as string[] } } });
      for (const [i, img] of dto.images.entries()) {
        const data = { url: img.url, alt: img.alt ?? product.name, sortOrder: i, isPrimary: i === primaryIndex };
        if (img.id) await tx.productImage.update({ where: { id: img.id }, data });
        else await tx.productImage.create({ data: { ...data, productId: id } });
      }
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'PRODUCT_IMAGES_UPDATED', entityType: 'Product', entityId: id,
        oldValue: product.images.map((i) => i.url), newValue: dto.images.map((i) => i.url),
      });
      return tx.productImage.findMany({ where: { productId: id }, orderBy: { sortOrder: 'asc' } });
    });
    // Files are removed only after the transaction commits, and only if nothing else references them.
    for (const img of removed) {
      if (!(await this.prisma.productImage.count({ where: { url: img.url } }))) await removeUpload(img.url);
    }
    return images;
  }

  async setVariants(actor: StaffActor, id: string, dto: ProductVariantsDto) {
    const product = await this.prisma.product.findFirst({ where: { ...this.productScope(actor), id }, include: { variants: true } });
    if (!product) throw AppException.notFound('Product');
    const skus = dto.variants.map((v) => v.sku);
    if (new Set(skus).size !== skus.length) throw AppException.unprocessable('DUPLICATE_SKU', 'Each variant needs its own SKU');
    return this.prisma.runInTransaction(async (tx) => {
      const keep = new Set<string>();
      for (const [i, v] of dto.variants.entries()) {
        const data = { sku: v.sku, name: v.name, netWeight: this.dec(v.netWeight), priceAdjustment: this.dec(v.priceAdjustment) ?? 0, status: v.status ?? 'ACTIVE', sortOrder: i };
        if (v.id) {
          if (!product.variants.some((x) => x.id === v.id)) throw AppException.notFound('Variant');
          await tx.productVariant.update({ where: { id: v.id }, data });
          keep.add(v.id);
        } else {
          const created = await tx.productVariant.create({ data: { ...data, productId: id } });
          await tx.inventory.create({ data: { tenantId: actor.tenantId, productId: id, variantId: created.id, quantity: 0 } });
          keep.add(created.id);
        }
      }
      // Once a product has sizes, stock is held per variant; drop the empty product-level row so it
      // is not reported as "out of stock". (A row that still holds units is kept until it is moved.)
      if (keep.size) await tx.inventory.deleteMany({ where: { productId: id, variantId: null, quantity: 0 } });
      // Variants are never hard-deleted (orders may reference them); removed ones are deactivated.
      await tx.productVariant.updateMany({ where: { productId: id, id: { notIn: [...keep] } }, data: { status: 'INACTIVE' } });
      await tx.cartItem.deleteMany({ where: { productId: id, variantId: { notIn: [...keep] }, NOT: { variantId: null } } });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'PRODUCT_VARIANTS_UPDATED', entityType: 'Product', entityId: id,
        oldValue: product.variants.map((v) => ({ sku: v.sku, name: v.name, priceAdjustment: v.priceAdjustment, status: v.status })), newValue: dto.variants,
      });
      return tx.productVariant.findMany({ where: { productId: id }, orderBy: { sortOrder: 'asc' }, include: { inventory: true } });
    });
  }

  // ─── Stock ───────────────────────────────────────────────────────────────

  async adjustStock(actor: StaffActor, dto: StockAdjustmentDto) {
    const product = await this.prisma.product.findFirst({ where: { ...this.productScope(actor), id: dto.productId }, include: { variants: { select: { id: true } } } });
    if (!product) throw AppException.notFound('Product');
    if (dto.variantId && !product.variants.some((v) => v.id === dto.variantId)) throw AppException.notFound('Variant');
    if (dto.type === 'RESTOCK' && dto.quantity < 0) throw AppException.unprocessable('INVALID_QUANTITY', 'Use an adjustment to reduce stock');
    return this.prisma.runInTransaction(async (tx) => {
      const balance = await this.inventory.move(tx, { tenantId: actor.tenantId, productId: dto.productId, variantId: dto.variantId, type: dto.type, quantity: dto.quantity, reason: dto.reason, createdById: actor.id });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'STOCK_ADJUSTED', entityType: 'Product', entityId: dto.productId, newValue: { ...dto, balanceAfter: balance } });
      return { productId: dto.productId, variantId: dto.variantId ?? null, quantity: balance };
    });
  }

  async setThreshold(actor: StaffActor, inventoryId: string, lowStockThreshold: number) {
    const row = await this.prisma.inventory.findFirst({ where: { id: inventoryId, tenantId: actor.tenantId } });
    if (!row) throw AppException.notFound('Stock record');
    const updated = await this.prisma.inventory.update({ where: { id: inventoryId }, data: { lowStockThreshold } });
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'STOCK_THRESHOLD_UPDATED', entityType: 'Inventory', entityId: inventoryId, oldValue: { lowStockThreshold: row.lowStockThreshold }, newValue: { lowStockThreshold } });
    return updated;
  }
}
