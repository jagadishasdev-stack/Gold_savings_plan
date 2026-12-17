import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import {
  CategoryDto, CollectionDto, InventoryQueryDto, ProductDto, ProductImagesDto, ProductQueryDto, ProductVariantsDto, StockAdjustmentDto, StockThresholdDto,
  UpdateCategoryDto, UpdateCollectionDto, UpdateProductDto,
} from './catalog.dto';
import { CatalogService } from './catalog.service';
import { InventoryService } from './inventory.service';

@ApiTags('Admin · Ecommerce catalogue')
@ApiBearerAuth()
@Controller('admin')
export class CatalogController {
  constructor(private readonly catalog: CatalogService, private readonly inventory: InventoryService) {}

  // Categories
  @Get('categories')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  categories(@CurrentActor() actor: StaffActor) {
    return this.catalog.categories(actor.tenantId);
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.PRODUCTS_CREATE)
  @ResponseMessage('Category created')
  createCategory(@CurrentActor() actor: StaffActor, @Body() dto: CategoryDto) {
    return this.catalog.createCategory(actor, dto);
  }

  @Patch('categories/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Category updated')
  updateCategory(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto) {
    return this.catalog.updateCategory(actor, id, dto);
  }

  @Delete('categories/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_DELETE)
  @ResponseMessage('Category deleted')
  deleteCategory(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.deleteCategory(actor, id);
  }

  // Collections
  @Get('collections')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  collections(@CurrentActor() actor: StaffActor) {
    return this.catalog.collections(actor.tenantId);
  }

  @Post('collections')
  @RequirePermissions(PERMISSIONS.PRODUCTS_CREATE)
  @ResponseMessage('Collection created')
  createCollection(@CurrentActor() actor: StaffActor, @Body() dto: CollectionDto) {
    return this.catalog.createCollection(actor, dto);
  }

  @Patch('collections/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Collection updated')
  updateCollection(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCollectionDto) {
    return this.catalog.updateCollection(actor, id, dto);
  }

  @Delete('collections/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_DELETE)
  @ResponseMessage('Collection deleted')
  deleteCollection(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.deleteCollection(actor, id);
  }

  // Products
  @Get('products')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  products(@CurrentActor() actor: StaffActor, @Query() q: ProductQueryDto) {
    return this.catalog.listProducts(actor, q);
  }

  @Get('products/by-sku/:sku')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  productBySku(@CurrentActor() actor: StaffActor, @Param('sku') sku: string) {
    return this.catalog.findBySku(actor.tenantId, sku);
  }

  @Get('products/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  product(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.getProduct(actor, id);
  }

  @Post('products')
  @RequirePermissions(PERMISSIONS.PRODUCTS_CREATE)
  @ResponseMessage('Product created')
  @ApiOperation({ summary: 'Create a product. Customers see it once status = ACTIVE and visible = true.' })
  createProduct(@CurrentActor() actor: StaffActor, @Body() dto: ProductDto) {
    return this.catalog.createProduct(actor, dto);
  }

  @Patch('products/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Product updated')
  updateProduct(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto) {
    return this.catalog.updateProduct(actor, id, dto);
  }

  @Delete('products/:id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_DELETE)
  @ResponseMessage('Product deleted')
  deleteProduct(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.archiveProduct(actor, id);
  }

  @Put('products/:id/images')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Images saved')
  @ApiOperation({ summary: 'Replace the ordered image list (upload first via POST /admin/uploads/image). The first isPrimary image is the main image.' })
  images(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProductImagesDto) {
    return this.catalog.setImages(actor, id, dto);
  }

  @Put('products/:id/variants')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Variants saved')
  variants(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProductVariantsDto) {
    return this.catalog.setVariants(actor, id, dto);
  }

  // Inventory
  @Get('inventory')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  inventoryList(@CurrentActor() actor: StaffActor, @Query() q: InventoryQueryDto) {
    return this.inventory.list(actor.tenantId, { ...q, branchId: actor.branchId ?? q.branchId });
  }

  @Get('inventory/movements')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  movements(@CurrentActor() actor: StaffActor, @Query() q: InventoryQueryDto) {
    return this.inventory.movements(actor.tenantId, q);
  }

  @Post('inventory/adjust')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @ResponseMessage('Stock updated')
  adjust(@CurrentActor() actor: StaffActor, @Body() dto: StockAdjustmentDto) {
    return this.catalog.adjustStock(actor, dto);
  }

  @Patch('inventory/:id')
  @RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
  @ResponseMessage('Low-stock alert level saved')
  threshold(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StockThresholdDto) {
    return this.catalog.setThreshold(actor, id, dto.lowStockThreshold);
  }
}
