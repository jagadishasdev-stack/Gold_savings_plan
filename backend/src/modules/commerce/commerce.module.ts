import { Global, Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { CouponsService } from './coupons.service';
import { InventoryService } from './inventory.service';
import { OrdersService } from './orders.service';
import { PricingService } from './pricing.service';
import { AdminCouponsController, AdminOrdersController, ShopController } from './shop.controller';
import { ShopService } from './shop.service';

/** Jewellery ecommerce: catalogue, pricing, stock, cart, checkout and orders. Global so gold-rate changes can reprice products. */
@Global()
@Module({
  controllers: [CatalogController, ShopController, AdminOrdersController, AdminCouponsController],
  providers: [PricingService, InventoryService, CatalogService, ShopService, OrdersService, CouponsService],
  exports: [PricingService, InventoryService, OrdersService],
})
export class CommerceModule {}
