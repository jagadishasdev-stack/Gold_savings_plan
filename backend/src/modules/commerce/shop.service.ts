import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CustomerActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { money, ZERO } from '../../common/utils/money';
import { PrismaService } from '../../prisma/prisma.service';
import { CartItemDto, ShopProductQueryDto } from './shop.dto';
import { PricingService } from './pricing.service';

const MAX_CART_LINES = 30;

/** What a customer may see: ACTIVE + visible, not deleted. */
export const sellable = (tenantId: string): Prisma.ProductWhereInput => ({ tenantId, deletedAt: null, status: 'ACTIVE', visible: true });

const CARD_INCLUDE = {
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 2, select: { url: true, alt: true } },
  category: { select: { id: true, name: true, slug: true } },
  inventory: { select: { quantity: true } },
} satisfies Prisma.ProductInclude;

type CardProduct = Prisma.ProductGetPayload<{ include: typeof CARD_INCLUDE }>;

/** Customer storefront: catalogue browsing, wishlist and cart. Checkout lives in OrdersService. */
@Injectable()
export class ShopService {
  constructor(private readonly prisma: PrismaService, private readonly pricing: PricingService) {}

  private async priceContext(tenantId: string) {
    const [rates, offers] = await Promise.all([this.pricing.currentRates(tenantId), this.pricing.liveOffers(tenantId)]);
    return { rates, offers };
  }

  private card(p: CardProduct, ctx: Awaited<ReturnType<ShopService['priceContext']>>, wished: Set<string>) {
    const stock = p.inventory.reduce((n, i) => n + i.quantity, 0);
    return {
      id: p.id, name: p.name, sku: p.sku, shortDescription: p.shortDescription, metal: p.metal, purity: p.purity, netWeight: p.netWeight, grossWeight: p.grossWeight,
      category: p.category, images: p.images, isFeatured: p.isFeatured, isNewArrival: p.isNewArrival, isBestSeller: p.isBestSeller,
      pricing: this.pricing.quote(p, ctx.rates, ctx.offers),
      inStock: p.status === 'ACTIVE' && stock > 0,
      lowStock: stock > 0 && stock <= 2,
      wishlisted: wished.has(p.id),
    };
  }

  private async wishedIds(actor: CustomerActor | undefined, productIds: string[]) {
    if (!actor || !productIds.length) return new Set<string>();
    const rows = await this.prisma.wishlistItem.findMany({ where: { customerId: actor.id, productId: { in: productIds } }, select: { productId: true } });
    return new Set(rows.map((r) => r.productId));
  }

  async categories(tenantId: string) {
    const [categories, collections] = await Promise.all([
      this.prisma.productCategory.findMany({
        where: { tenantId, deletedAt: null, status: 'ACTIVE' },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, slug: true, imageUrl: true, parentId: true, description: true },
      }),
      this.prisma.productCollection.findMany({
        where: { tenantId, deletedAt: null, status: 'ACTIVE' },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, slug: true, imageUrl: true, description: true },
      }),
    ]);
    const counts = await this.prisma.product.groupBy({ by: ['categoryId'], where: sellable(tenantId), _count: { _all: true } });
    const subCounts = await this.prisma.product.groupBy({ by: ['subcategoryId'], where: sellable(tenantId), _count: { _all: true } });
    const count = (id: string) => (counts.find((c) => c.categoryId === id)?._count._all ?? 0) + (subCounts.find((c) => c.subcategoryId === id)?._count._all ?? 0);
    const roots = categories.filter((c) => !c.parentId);
    return {
      categories: roots.map((c) => ({ ...c, productCount: count(c.id), children: categories.filter((s) => s.parentId === c.id).map((s) => ({ ...s, productCount: count(s.id) })) })),
      collections,
    };
  }

  async products(tenantId: string, actor: CustomerActor | undefined, q: ShopProductQueryDto) {
    const and: Prisma.ProductWhereInput[] = [sellable(tenantId)];
    if (q.categoryId) and.push({ OR: [{ categoryId: q.categoryId }, { subcategoryId: q.categoryId }] });
    if (q.collectionId) and.push({ collectionId: q.collectionId });
    if (q.metal) and.push({ metal: q.metal });
    if (q.purity) and.push({ purity: q.purity.toUpperCase() });
    if (q.branchId) and.push({ OR: [{ branchId: q.branchId }, { branchId: null }] });
    if (q.featured === 'true') and.push({ isFeatured: true });
    if (q.newArrival === 'true') and.push({ isNewArrival: true });
    if (q.bestSeller === 'true') and.push({ isBestSeller: true });
    if (q.minPrice || q.maxPrice) and.push({ finalPrice: { ...(q.minPrice && { gte: new Prisma.Decimal(q.minPrice) }), ...(q.maxPrice && { lte: new Prisma.Decimal(q.maxPrice) }) } });
    if (q.search) {
      const s = q.search;
      and.push({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { sku: { equals: s.toUpperCase() } }, { tags: { has: s.toLowerCase() } }, { category: { name: { contains: s, mode: 'insensitive' } } }] });
    }
    const orderBy: Prisma.ProductOrderByWithRelationInput[] = {
      newest: [{ createdAt: 'desc' as const }],
      price_asc: [{ finalPrice: 'asc' as const }],
      price_desc: [{ finalPrice: 'desc' as const }],
      featured: [{ isFeatured: 'desc' as const }, { sortOrder: 'asc' as const }, { createdAt: 'desc' as const }],
      popular: [{ orderItems: { _count: 'desc' as const } }, { createdAt: 'desc' as const }],
    }[q.sort ?? 'featured'];
    const where = { AND: and };
    const [items, total, ctx] = await Promise.all([
      this.prisma.product.findMany({ where, include: CARD_INCLUDE, orderBy, ...skipTake(q) }),
      this.prisma.product.count({ where }),
      this.priceContext(tenantId),
    ]);
    const wished = await this.wishedIds(actor, items.map((p) => p.id));
    return paginate(items.map((p) => this.card(p, ctx, wished)), total, q);
  }

  async product(tenantId: string, actor: CustomerActor | undefined, id: string) {
    const p = await this.prisma.product.findFirst({
      // Sold-out pieces stay reachable by link (shown as unavailable); drafts and hidden products do not.
      where: { id, tenantId, deletedAt: null, visible: true, status: { in: ['ACTIVE', 'OUT_OF_STOCK'] } },
      include: {
        images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], select: { id: true, url: true, alt: true } },
        category: { select: { id: true, name: true, slug: true } },
        subcategory: { select: { id: true, name: true, slug: true } },
        collection: { select: { id: true, name: true, slug: true } },
        branch: { select: { id: true, name: true, city: true, phone: true, address: true } },
        variants: { where: { status: 'ACTIVE' }, orderBy: { sortOrder: 'asc' }, include: { inventory: { select: { quantity: true } } } },
        inventory: { where: { variantId: null }, select: { quantity: true } },
      },
    });
    if (!p) throw AppException.notFound('Product');
    const ctx = await this.priceContext(tenantId);
    const sameFamily: Prisma.ProductWhereInput[] = [
      ...(p.categoryId ? [{ categoryId: p.categoryId }] : []),
      ...(p.collectionId ? [{ collectionId: p.collectionId }] : []),
    ];
    const related = await this.prisma.product.findMany({
      where: { AND: [sellable(tenantId), { id: { not: p.id } }, ...(sameFamily.length ? [{ OR: sameFamily }] : [])] },
      include: CARD_INCLUDE,
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      take: 8,
    });
    const wished = await this.wishedIds(actor, [p.id, ...related.map((r) => r.id)]);
    const baseStock = p.inventory.reduce((n, i) => n + i.quantity, 0);
    const variants = p.variants.map((v) => ({
      id: v.id, name: v.name, sku: v.sku, netWeight: v.netWeight,
      pricing: this.pricing.quote(p, ctx.rates, ctx.offers, v),
      inStock: p.status === 'ACTIVE' && v.inventory.reduce((n, i) => n + i.quantity, 0) > 0,
    }));
    const { inventory, variants: _v, goldRate, makingCharges, stoneCharges, otherCharges, wastagePercent, taxPercent, mrp, offerPrice, finalPrice, visible, sortOrder, deletedAt, ...rest } = p;
    return {
      ...rest,
      pricing: this.pricing.quote(p, ctx.rates, ctx.offers),
      variants,
      inStock: p.status === 'ACTIVE' && (variants.length ? variants.some((v) => v.inStock) : baseStock > 0),
      wishlisted: wished.has(p.id),
      related: related.map((r) => this.card(r, ctx, wished)),
    };
  }

  // ─── Wishlist ────────────────────────────────────────────────────────────

  async wishlist(actor: CustomerActor) {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { customerId: actor.id, product: { tenantId: actor.tenantId, deletedAt: null, visible: true } },
      include: { product: { include: CARD_INCLUDE } },
      orderBy: { createdAt: 'desc' },
    });
    const ctx = await this.priceContext(actor.tenantId);
    const all = new Set(rows.map((r) => r.productId));
    return rows.map((r) => ({ id: r.id, addedAt: r.createdAt, product: this.card(r.product, ctx, all) }));
  }

  async addToWishlist(actor: CustomerActor, productId: string) {
    const exists = await this.prisma.product.count({ where: { id: productId, tenantId: actor.tenantId, deletedAt: null, visible: true } });
    if (!exists) throw AppException.notFound('Product');
    await this.prisma.wishlistItem.upsert({ where: { customerId_productId: { customerId: actor.id, productId } }, create: { customerId: actor.id, productId }, update: {} });
    return { productId, wishlisted: true };
  }

  async removeFromWishlist(actor: CustomerActor, productId: string) {
    await this.prisma.wishlistItem.deleteMany({ where: { customerId: actor.id, productId } });
    return { productId, wishlisted: false };
  }

  // ─── Cart ────────────────────────────────────────────────────────────────

  private async cartId(actor: CustomerActor) {
    const cart = await this.prisma.cart.upsert({ where: { customerId: actor.id }, create: { tenantId: actor.tenantId, customerId: actor.id }, update: {} });
    return cart.id;
  }

  /** Priced cart. Lines that can no longer be bought are returned with `available: false` and excluded from the total. */
  async cart(actor: CustomerActor) {
    const cartId = await this.cartId(actor);
    const lines = await this.prisma.cartItem.findMany({
      where: { cartId },
      include: {
        product: { include: { images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true } }, inventory: true } },
        variant: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    const ctx = await this.priceContext(actor.tenantId);
    let subtotal = ZERO;
    let discount = ZERO;
    let count = 0;
    const items = lines.map((l) => {
      const p = l.product;
      const stockRow = p.inventory.find((i) => i.variantId === (l.variantId ?? null));
      const stock = stockRow?.quantity ?? 0;
      const sellableNow = !p.deletedAt && p.visible && p.status === 'ACTIVE' && p.tenantId === actor.tenantId && (!l.variant || l.variant.status === 'ACTIVE');
      const price = this.pricing.quote(p, ctx.rates, ctx.offers, l.variant);
      const available = sellableNow && stock >= l.quantity;
      const lineTotal = money(new Prisma.Decimal(price.finalPrice).mul(l.quantity));
      if (available) {
        subtotal = subtotal.plus(new Prisma.Decimal(price.price).mul(l.quantity));
        discount = discount.plus(new Prisma.Decimal(price.discount).mul(l.quantity));
        count += l.quantity;
      }
      return {
        id: l.id, quantity: l.quantity,
        product: { id: p.id, name: p.name, sku: p.sku, purity: p.purity, netWeight: l.variant?.netWeight ?? p.netWeight, imageUrl: p.images[0]?.url ?? null },
        variant: l.variant ? { id: l.variant.id, name: l.variant.name } : null,
        pricing: price,
        lineTotal: lineTotal.toFixed(2),
        available,
        stock: sellableNow ? stock : 0,
        message: !sellableNow ? 'No longer available' : stock < l.quantity ? (stock ? `Only ${stock} left` : 'Out of stock') : null,
      };
    });
    return { items, itemCount: count, subtotal: money(subtotal).toFixed(2), discount: money(discount).toFixed(2), total: money(subtotal.minus(discount)).toFixed(2) };
  }

  private async assertBuyable(actor: CustomerActor, productId: string, variantId: string | undefined | null, quantity: number) {
    const p = await this.prisma.product.findFirst({ where: { ...sellable(actor.tenantId), id: productId }, include: { variants: { where: { status: 'ACTIVE' }, select: { id: true } } } });
    if (!p) throw AppException.unprocessable('PRODUCT_UNAVAILABLE', 'This product is not available right now');
    if (p.variants.length && !variantId) throw AppException.unprocessable('VARIANT_REQUIRED', 'Choose a size or option first');
    if (variantId && !p.variants.some((v) => v.id === variantId)) throw AppException.notFound('Variant');
    const stock = await this.prisma.inventory.findFirst({ where: { productId, variantId: variantId ?? null } });
    if ((stock?.quantity ?? 0) < quantity) {
      throw new AppException('INSUFFICIENT_STOCK', stock?.quantity ? `Only ${stock.quantity} available` : 'This item is out of stock', HttpStatus.CONFLICT, [], { available: stock?.quantity ?? 0 });
    }
  }

  async addToCart(actor: CustomerActor, dto: CartItemDto) {
    const cartId = await this.cartId(actor);
    const existing = await this.prisma.cartItem.findFirst({ where: { cartId, productId: dto.productId, variantId: dto.variantId ?? null } });
    const quantity = Math.min((existing?.quantity ?? 0) + dto.quantity, 20);
    await this.assertBuyable(actor, dto.productId, dto.variantId, quantity);
    if (existing) {
      await this.prisma.cartItem.update({ where: { id: existing.id }, data: { quantity } });
    } else {
      if ((await this.prisma.cartItem.count({ where: { cartId } })) >= MAX_CART_LINES) throw AppException.unprocessable('CART_FULL', `Your cart can hold up to ${MAX_CART_LINES} different items`);
      await this.prisma.cartItem.create({ data: { cartId, productId: dto.productId, variantId: dto.variantId ?? null, quantity } });
    }
    return this.cart(actor);
  }

  async updateCartItem(actor: CustomerActor, itemId: string, quantity: number) {
    const cartId = await this.cartId(actor);
    const line = await this.prisma.cartItem.findFirst({ where: { id: itemId, cartId } });
    if (!line) throw AppException.notFound('Cart item');
    if (quantity > line.quantity) await this.assertBuyable(actor, line.productId, line.variantId, quantity);
    await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity } });
    return this.cart(actor);
  }

  async removeCartItem(actor: CustomerActor, itemId: string) {
    const cartId = await this.cartId(actor);
    await this.prisma.cartItem.deleteMany({ where: { id: itemId, cartId } });
    return this.cart(actor);
  }
}
