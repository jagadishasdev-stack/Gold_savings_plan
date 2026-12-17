import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, buildWorld, login, prisma, World } from './fixtures';
import { PAYMENT_GATEWAY } from '../src/modules/payments/gateways/payment-gateway';
import { SandboxGateway } from '../src/modules/payments/gateways/sandbox.gateway';
import { WebhookService } from '../src/modules/payments/webhook.service';

describe('Online jewellery payments',()=>{
  let app:INestApplication,w:World,customer:string,other:string,admin:string,orderId:string;
  const http=()=>request(app.getHttpServer()); const auth=(token:string)=>({Authorization:`Bearer ${token}`});
  beforeAll(async()=>{app=await createApp();w=await buildWorld();customer=await login(app,'tenant-a',w.customerA.mobile);other=await login(app,'tenant-b',w.customerB.mobile);admin=await login(app,'tenant-a',w.users.adminA.mobile,'STAFF');
    const product=await http().post('/api/admin/products').set(auth(admin)).send({name:'Online ring',sku:'ONLINE-RING',mrp:'5000',status:'ACTIVE',stockQuantity:4}).expect(201);
    await http().post('/api/shop/cart/items').set(auth(customer)).send({productId:product.body.data.id}).expect(200);
    const order=await http().post('/api/shop/checkout').set(auth(customer)).send({fulfilment:'PICKUP'}).expect(201);orderId=order.body.data.id;
  });
  afterAll(async()=>{await app.close();await prisma.$disconnect();});
  it('creates a stable gateway checkout from the server total and blocks other tenants',async()=>{
    await http().post(`/api/shop/orders/${orderId}/pay`).set(auth(other)).expect(404);
    const [a,b]=await Promise.all([http().post(`/api/shop/orders/${orderId}/pay`).set(auth(customer)),http().post(`/api/shop/orders/${orderId}/pay`).set(auth(customer))]);
    expect(a.status).toBe(201);expect(b.status).toBe(201);expect(a.body.data.orderId).toBe(b.body.data.orderId);expect(a.body.data.amountPaise).toBe(500000);
    await http().post(`/api/admin/orders/${orderId}/payment`).set(auth(admin)).send({status:'PAID',method:'CASH'}).expect(409);
  });
  it('rejects forged verification, handles failure, then applies a capture exactly once',async()=>{
    const checkout=await prisma.orderCheckout.findUniqueOrThrow({where:{orderId}});
    await http().post(`/api/shop/orders/${orderId}/payment/verify`).set(auth(customer)).send({providerOrderId:checkout.providerOrderId,providerPaymentId:'forged',signature:'forged'}).expect(403);
    await http().post(`/api/shop/orders/${orderId}/payment/sandbox`).set(auth(customer)).send({outcome:'failure',method:'UPI'}).expect(200);
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).paymentStatus).toBe('PENDING');
    const gateway=app.get<SandboxGateway>(PAYMENT_GATEWAY);const webhook=app.get(WebhookService);
    const event=gateway.simulate({providerOrderId:checkout.providerOrderId,amountPaise:500000,currency:'INR',method:'UPI',outcome:'success'});
    await Promise.all([webhook.handle(event.body,event.headers),webhook.handle(event.body,event.headers)]);
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).paymentStatus).toBe('PAID');
    expect(await prisma.orderCapture.count({where:{checkoutId:checkout.id}})).toBe(1);
  });
  it('flags a duplicate capture and refunds through the gateway without altering the valid payment',async()=>{
    const checkout=await prisma.orderCheckout.findUniqueOrThrow({where:{orderId}});const gateway=app.get<SandboxGateway>(PAYMENT_GATEWAY);
    const event=gateway.simulate({providerOrderId:checkout.providerOrderId,amountPaise:500000,currency:'INR',method:'UPI',outcome:'success'});await app.get(WebhookService).handle(event.body,event.headers);
    const duplicate=await prisma.orderCapture.findFirstOrThrow({where:{checkoutId:checkout.id,requiresAttention:true}});
    await http().post(`/api/admin/orders/${orderId}/online-payments/${duplicate.id}/refund`).set(auth(admin)).send({reason:'Duplicate capture'}).expect(201);
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).paymentStatus).toBe('PAID');
    expect((await prisma.orderCapture.findUniqueOrThrow({where:{id:duplicate.id}})).refundState).toBe('PROCESSED');
    await http().post(`/api/admin/orders/${orderId}/online-payments/${duplicate.id}/refund`).set(auth(admin)).send({reason:'Duplicate capture'}).expect(409);
  });
  it('refunds a cancelled paid order and attributes it to the staff member',async()=>{
    await http().post(`/api/shop/orders/${orderId}/cancel`).set(auth(customer)).send({reason:'Changed my mind'}).expect(200);
    const capture=await prisma.orderCapture.findFirstOrThrow({where:{checkout:{orderId},applied:true}});
    await http().post(`/api/admin/orders/${orderId}/online-payments/${capture.id}/refund`).set(auth(admin)).send({reason:'Customer cancellation'}).expect(201);
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).paymentStatus).toBe('REFUNDED');
    expect(await prisma.auditLog.count({where:{entityId:orderId,action:'ORDER_REFUND_REQUESTED',actorId:w.users.adminA.id}})).toBe(2);
  });
});
