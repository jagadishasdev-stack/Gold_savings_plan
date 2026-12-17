import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, login, prisma, World } from './fixtures';

describe('Ecommerce: catalogue, cart, checkout, orders & stock (integration)', () => {
  let app: INestApplication;
  let w: World;
  const http = () => request(app.getHttpServer());
  let adminA: string;
  let staffA1: string;
  let customerA: string;
  let customerA2: string;
  let customerB: string;
  let necklaceId: string;
  let ringId: string;
  let ringSize12: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    app = await createApp();
    w = await buildWorld();
    adminA = await login(app, 'tenant-a', w.users.adminA.mobile, 'STAFF');
    staffA1 = await login(app, 'tenant-a', w.users.staffA1.mobile, 'STAFF');
    customerA = await login(app, 'tenant-a', w.customerA.mobile);
    customerA2 = await login(app, 'tenant-a', w.customerA2.mobile);
    customerB = await login(app, 'tenant-b', w.customerB.mobile);
    await prisma.goldRate.create({ data: { tenantId: w.tenantA.id, purity: 'K22', ratePerGram: 10000, effectiveFrom: new Date(Date.now() - 60_000), source: 'test' } });
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('admin creates categories and a rate-linked product priced on the server', async () => {
    const cat = await http().post('/api/admin/categories').set(auth(adminA)).send({ name: 'Necklaces' }).expect(201);
    const res = await http()
      .post('/api/admin/products')
      .set(auth(adminA))
      .send({
        name: 'Temple Necklace', sku: 'nk-1', categoryId: cat.body.data.id, purity: '22K', netWeight: '10', pricingMode: 'RATE_LINKED',
        wastagePercent: '10', makingCharges: '1000', taxPercent: '3', status: 'ACTIVE', stockQuantity: 2,
        // A client-supplied price is never trusted
        finalPrice: '1',
      })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');

    const created = await http()
      .post('/api/admin/products')
      .set(auth(adminA))
      .send({ name: 'Temple Necklace', sku: 'nk-1', categoryId: cat.body.data.id, purity: '22K', netWeight: '10', pricingMode: 'RATE_LINKED', wastagePercent: '10', makingCharges: '1000', taxPercent: '3', status: 'ACTIVE', stockQuantity: 2 })
      .expect(201);
    necklaceId = created.body.data.id;
    // 10 g × 10,000 = 1,00,000 + 10% wastage + 1,000 making = 1,11,000 + 3% tax = 1,14,330
    expect(created.body.data.finalPrice).toBe('114330');
    expect(created.body.data.sku).toBe('NK-1');
  });

  it('a product with no stock cannot go live, and drafts are invisible to customers', async () => {
    const draft = await http().post('/api/admin/products').set(auth(adminA)).send({ name: 'Draft ring', sku: 'RG-1', mrp: '5000', status: 'ACTIVE' }).expect(201);
    expect(draft.body.data.status).toBe('OUT_OF_STOCK');
    ringId = draft.body.data.id;
    const variants = await http().put(`/api/admin/products/${ringId}/variants`).set(auth(adminA)).send({ variants: [{ sku: 'RG-1-12', name: 'Size 12' }, { sku: 'RG-1-14', name: 'Size 14', priceAdjustment: '250' }] }).expect(200);
    ringSize12 = variants.body.data[0].id;
    const list = await http().get('/api/shop/products').set(auth(customerA)).expect(200);
    expect(list.body.data.items.map((p: { id: string }) => p.id)).toEqual([necklaceId]);
  });

  it('restocking a variant brings the product back to ACTIVE and writes a movement', async () => {
    await http().post('/api/admin/inventory/adjust').set(auth(adminA)).send({ productId: ringId, variantId: ringSize12, type: 'RESTOCK', quantity: 1, reason: 'Received from workshop' }).expect(201);
    const p = await prisma.product.findUniqueOrThrow({ where: { id: ringId } });
    expect(p.status).toBe('ACTIVE');
    const mv = await prisma.inventoryMovement.findMany({ where: { productId: ringId } });
    expect(mv).toHaveLength(1);
    expect(mv[0].balanceAfter).toBe(1);
  });

  it('staff without inventory.manage cannot adjust stock', async () => {
    await http().post('/api/admin/inventory/adjust').set(auth(staffA1)).send({ productId: necklaceId, type: 'ADJUSTMENT', quantity: -1, reason: 'test' }).expect(403);
  });

  it('checkout recomputes prices, decrements stock and empties the cart', async () => {
    await http().post('/api/shop/cart/items').set(auth(customerA)).send({ productId: ringId }).expect(422);
    await http().post('/api/shop/cart/items').set(auth(customerA)).send({ productId: necklaceId, quantity: 3 }).expect(409);
    await http().post('/api/shop/cart/items').set(auth(customerA)).send({ productId: necklaceId, quantity: 1 }).expect(200);
    await http().post('/api/shop/cart/items').set(auth(customerA)).send({ productId: ringId, variantId: ringSize12 }).expect(200);
    const order = await http().post('/api/shop/checkout').set(auth(customerA)).send({ fulfilment: 'PICKUP' }).expect(201);
    expect(order.body.data.total).toBe('119330');
    expect(order.body.data.items).toHaveLength(2);
    const inv = await prisma.inventory.findMany({ where: { productId: { in: [necklaceId, ringId] } } });
    expect(inv.find((i) => i.productId === necklaceId && !i.variantId)?.quantity).toBe(1);
    expect(inv.find((i) => i.variantId === ringSize12)?.quantity).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: ringId } })).status).toBe('OUT_OF_STOCK');
    const cart = await http().get('/api/shop/cart').set(auth(customerA)).expect(200);
    expect(cart.body.data.items).toHaveLength(0);
  });

  it('two customers racing for the last piece: only one order succeeds', async () => {
    await http().post('/api/shop/cart/items').set(auth(customerA)).send({ productId: necklaceId }).expect(200);
    await http().post('/api/shop/cart/items').set(auth(customerA2)).send({ productId: necklaceId }).expect(200);
    const results = await Promise.all([
      http().post('/api/shop/checkout').set(auth(customerA)).send({ fulfilment: 'PICKUP' }),
      http().post('/api/shop/checkout').set(auth(customerA2)).send({ fulfilment: 'PICKUP' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await prisma.inventory.findFirstOrThrow({ where: { productId: necklaceId, variantId: null } })).quantity).toBe(0);
    // The loser keeps the item in their cart; clear both so later tests do not depend on who won.
    await prisma.cartItem.deleteMany({ where: { cart: { customerId: { in: [w.customerA.id, w.customerA2.id] } } } });
  });

  it('order status follows the workflow, requires payment before delivery and is fully logged', async () => {
    const order = await prisma.order.findFirstOrThrow({ where: { customerId: w.customerA.id }, orderBy: { createdAt: 'asc' } });
    await http().patch(`/api/admin/orders/${order.id}/status`).set(auth(adminA)).send({ status: 'SHIPPED' }).expect(422);
    await http().patch(`/api/admin/orders/${order.id}/status`).set(auth(adminA)).send({ status: 'CONFIRMED' }).expect(200);
    await http().patch(`/api/admin/orders/${order.id}/status`).set(auth(adminA)).send({ status: 'READY_FOR_PICKUP' }).expect(200);
    const blocked = await http().patch(`/api/admin/orders/${order.id}/status`).set(auth(adminA)).send({ status: 'DELIVERED' }).expect(422);
    expect(blocked.body.code).toBe('PAYMENT_PENDING');
    await http().post(`/api/admin/orders/${order.id}/payment`).set(auth(adminA)).send({ status: 'PAID', method: 'CASH', reference: 'BILL-1' }).expect(200);
    await http().patch(`/api/admin/orders/${order.id}/status`).set(auth(adminA)).send({ status: 'DELIVERED' }).expect(200);
    const history = await prisma.orderStatusHistory.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } });
    expect(history.map((h) => h.toStatus)).toEqual(['PLACED', 'CONFIRMED', 'READY_FOR_PICKUP', 'DELIVERED']);
    await expect(prisma.orderStatusHistory.update({ where: { id: history[0].id }, data: { note: 'rewrite' } })).rejects.toThrow();
    const audit = await prisma.auditLog.findMany({ where: { entityType: 'Order', entityId: order.id } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['ORDER_PLACED', 'ORDER_STATUS_CHANGED', 'ORDER_PAYMENT_RECORDED']));
  });

  it('cancelling returns the stock', async () => {
    await http().post('/api/admin/inventory/adjust').set(auth(adminA)).send({ productId: necklaceId, type: 'RESTOCK', quantity: 1, reason: 'restock' }).expect(201);
    await http().post('/api/shop/cart/items').set(auth(customerA2)).send({ productId: necklaceId }).expect(200);
    const order = await http().post('/api/shop/checkout').set(auth(customerA2)).send({ fulfilment: 'PICKUP' }).expect(201);
    expect((await prisma.inventory.findFirstOrThrow({ where: { productId: necklaceId, variantId: null } })).quantity).toBe(0);
    await http().post(`/api/shop/orders/${order.body.data.id}/cancel`).set(auth(customerA2)).send({ reason: 'Ordered by mistake' }).expect(200);
    expect((await prisma.inventory.findFirstOrThrow({ where: { productId: necklaceId, variantId: null } })).quantity).toBe(1);
    // A customer can never see or cancel someone else's order
    await http().get(`/api/shop/orders/${order.body.data.id}`).set(auth(customerA)).expect(404);
  });

  it('keeps catalogues separate between tenants', async () => {
    await http().get(`/api/shop/products/${necklaceId}`).set(auth(customerB)).expect(404);
    await http().post('/api/shop/cart/items').set(auth(customerB)).send({ productId: necklaceId }).expect(422);
  });
});
