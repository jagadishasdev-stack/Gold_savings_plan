import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentActor, CustomerOnly, Public, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, CustomerActor, isCustomer, StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { RequireFeature } from '../app-config/feature.decorator';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { OrdersService } from './orders.service';
import { CancelOrderDto, CartItemDto, CartQuantityDto, CheckoutDto, CouponCheckDto, CouponDto, OrderPaymentDto, OrderQueryDto, OrderStatusDto, ShopProductQueryDto } from './shop.dto';
import { ShopService } from './shop.service';
import { CouponsService } from './coupons.service';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Customer storefront. Every route requires the SHOP feature (order history
 * requires ORDERS); when the admin disables it the API answers FEATURE_DISABLED,
 * so hiding the menu is never the only protection.
 */
@ApiTags('Shop (customer)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Store-Id', required: false })
@Controller('shop')
export class ShopController {
  constructor(private readonly shop: ShopService, private readonly orders: OrdersService, private readonly tenants: TenantResolver, private readonly coupons: CouponsService, private readonly prisma: PrismaService) {}

  private customer(actor: Actor | undefined) {
    return actor && isCustomer(actor) ? actor : undefined;
  }

  @Get('categories')
  @Public()
  @RequireFeature('SHOP')
  async categories(@Req() req: Request) {
    return this.shop.categories((await this.tenants.fromRequest(req)).id);
  }

  @Get('products')
  @Public()
  @RequireFeature('SHOP')
  @ApiOperation({ summary: 'Browse ACTIVE + visible products: search, filter, sort' })
  async products(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Query() q: ShopProductQueryDto) {
    return this.shop.products((await this.tenants.fromRequest(req)).id, this.customer(actor), q);
  }

  @Get('products/:id')
  @Public()
  @RequireFeature('SHOP')
  async product(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Param('id', ParseUUIDPipe) id: string) {
    return this.shop.product((await this.tenants.fromRequest(req)).id, this.customer(actor), id);
  }

  // Wishlist
  @Get('wishlist')
  @CustomerOnly()
  @RequireFeature('SHOP')
  wishlist(@CurrentActor() actor: CustomerActor) {
    return this.shop.wishlist(actor);
  }

  @Post('wishlist/:productId')
  @HttpCode(200)
  @CustomerOnly()
  @RequireFeature('SHOP')
  @ResponseMessage('Added to wishlist')
  wish(@CurrentActor() actor: CustomerActor, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.shop.addToWishlist(actor, productId);
  }

  @Delete('wishlist/:productId')
  @CustomerOnly()
  @RequireFeature('SHOP')
  @ResponseMessage('Removed from wishlist')
  unwish(@CurrentActor() actor: CustomerActor, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.shop.removeFromWishlist(actor, productId);
  }

  // Cart
  @Get('cart')
  @CustomerOnly()
  @RequireFeature('SHOP')
  cart(@CurrentActor() actor: CustomerActor) {
    return this.shop.cart(actor);
  }

  @Post('cart/items')
  @HttpCode(200)
  @CustomerOnly()
  @RequireFeature('SHOP')
  @ResponseMessage('Added to cart')
  add(@CurrentActor() actor: CustomerActor, @Body() dto: CartItemDto) {
    return this.shop.addToCart(actor, dto);
  }

  @Patch('cart/items/:id')
  @CustomerOnly()
  @RequireFeature('SHOP')
  setQuantity(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CartQuantityDto) {
    return this.shop.updateCartItem(actor, id, dto.quantity);
  }

  @Delete('cart/items/:id')
  @CustomerOnly()
  @RequireFeature('SHOP')
  remove(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.shop.removeCartItem(actor, id);
  }

  @Post('coupons/check')
  @HttpCode(200)
  @CustomerOnly()
  @RequireFeature('SHOP')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Preview a coupon against the current cart; checkout re-validates it' })
  async checkCoupon(@CurrentActor() actor: CustomerActor, @Body() dto: CouponCheckDto) {
    const cart = await this.shop.cart(actor);
    const value = new Prisma.Decimal(cart.total);
    const { coupon, discount } = await this.coupons.evaluate(this.prisma, actor, dto.code, value);
    return { code: coupon.code, description: coupon.description, discount: discount.toFixed(2), total: value.minus(discount).toFixed(2) };
  }

  @Post('checkout')
  @HttpCode(201)
  @CustomerOnly()
  @RequireFeature('SHOP')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ResponseMessage('Order placed')
  @ApiOperation({ summary: 'Place an order from the cart (pay at the showroom). Prices and stock are verified server-side.' })
  checkout(@CurrentActor() actor: CustomerActor, @Body() dto: CheckoutDto) {
    return this.orders.checkout(actor, dto);
  }

  // Orders
  @Get('orders')
  @CustomerOnly()
  @RequireFeature('ORDERS')
  myOrders(@CurrentActor() actor: CustomerActor, @Query() q: OrderQueryDto) {
    return this.orders.customerOrders(actor, q);
  }

  @Get('orders/:id')
  @CustomerOnly()
  @RequireFeature('ORDERS')
  myOrder(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.customerOrder(actor, id);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @CustomerOnly()
  @RequireFeature('ORDERS')
  @ResponseMessage('Order cancelled')
  cancel(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelOrderDto) {
    return this.orders.customerCancel(actor, id, dto.reason);
  }
}

@ApiTags('Admin · Orders')
@ApiBearerAuth()
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  list(@CurrentActor() actor: StaffActor, @Query() q: OrderQueryDto) {
    return this.orders.list(actor, q);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  get(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(actor, id);
  }

  @Patch(':id/status')
  @RequirePermissions(PERMISSIONS.ORDERS_UPDATE)
  @ResponseMessage('Order status updated')
  status(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OrderStatusDto) {
    return this.orders.updateStatus(actor, id, dto.status, dto.note);
  }

  @Post(':id/payment')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.ORDERS_UPDATE, PERMISSIONS.PAYMENTS_RECORD)
  @ResponseMessage('Payment updated')
  payment(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OrderPaymentDto) {
    return this.orders.recordPayment(actor, id, dto);
  }
}

@ApiTags('Coupons (admin)')
@ApiBearerAuth()
@Controller('admin/coupons')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.OFFERS_READ)
  list(@CurrentActor() actor: StaffActor) {
    return this.coupons.list(actor);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.OFFERS_MANAGE)
  @ResponseMessage('Coupon created')
  create(@CurrentActor() actor: StaffActor, @Body() dto: CouponDto) {
    return this.coupons.save(actor, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.OFFERS_MANAGE)
  @ResponseMessage('Coupon saved')
  update(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CouponDto) {
    return this.coupons.save(actor, dto, id);
  }
}
