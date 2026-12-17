-- Order status updates are transactional notifications (always delivered in-app).
ALTER TYPE "NotificationType" ADD VALUE 'ORDER_UPDATE';
