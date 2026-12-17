import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';
import { RequireFeature } from '@/features/app-config/feature-gate';
import { AuthLayout } from '@/layouts/auth-layout';
import { CustomerLayout } from '@/layouts/customer-layout';
import type { FeatureKey } from '@/types/api';
import { GuestOnly, RequireCustomer } from './guards';

// Route-level code splitting: each screen is its own chunk.
const FamilyPage = lazy(() => import('@/features/family/family-pages'));
const FamilyDetail = lazy(() => import('@/features/family/family-detail'));
const FamilyRewards = lazy(() => import('@/features/family/family-pages').then(m => ({ default: m.FamilyRewardsPage })));
const FamilyCreate = lazy(() => import('@/features/family/family-pages').then(m => ({ default: m.CreateFamilyPage })));
const FamilyInvitation = lazy(() => import('@/features/family/family-pages').then(m => ({ default: m.FamilyInvitationPage })));
const LoginPage = lazy(() => import('@/features/auth/login-page'));
const RegisterPage = lazy(() => import('@/features/auth/register-page'));
const HomePage = lazy(() => import('@/features/dashboard/home-page'));
const SchemesPage = lazy(() => import('@/features/schemes/schemes-page'));
const SchemeDetailPage = lazy(() => import('@/features/schemes/scheme-detail-page'));
const JoinSchemePage = lazy(() => import('@/features/schemes/join-scheme-page'));
const MySavingsPage = lazy(() => import('@/features/savings/my-savings-page'));
const EnrollmentDetailPage = lazy(() => import('@/features/savings/enrollment-detail-page'));
const RedeemPage = lazy(() => import('@/features/redemption/redeem-page'));
const CheckoutPage = lazy(() => import('@/features/payments/checkout-page'));
const SandboxCheckoutPage = lazy(() => import('@/features/payments/sandbox-checkout-page'));
const PaymentStatusPage = lazy(() => import('@/features/payments/payment-status-page'));
const TransactionsPage = lazy(() => import('@/features/transactions/transactions-page'));
const ReceiptPage = lazy(() => import('@/features/transactions/receipt-page'));
const LedgerPage = lazy(() => import('@/features/ledger/ledger-page'));
const GoldRatesPage = lazy(() => import('@/features/gold-rates/gold-rates-page'));
const NotificationsPage = lazy(() => import('@/features/notifications/notifications-page'));
const OffersPage = lazy(() => import('@/features/offers/offers-page'));
const OfferPage = lazy(() => import('@/features/offers/offer-page'));
const ShopPage = lazy(() => import('@/features/shop/shop-page'));
const ProductPage = lazy(() => import('@/features/shop/product-page'));
const CartPage = lazy(() => import('@/features/shop/cart-page'));
const ShopCheckoutPage = lazy(() => import('@/features/shop/checkout-page'));
const WishlistPage = lazy(() => import('@/features/shop/wishlist-page'));
const OrdersPage = lazy(() => import('@/features/shop/orders-page'));
const OrderPage = lazy(() => import('@/features/shop/order-page'));
const ProfilePage = lazy(() => import('@/features/profile/profile-page'));
const EditProfilePage = lazy(() => import('@/features/profile/edit-profile-page'));
const NotificationPreferencesPage = lazy(() => import('@/features/profile/notification-preferences-page'));
const PolicyPage = lazy(() => import('@/features/profile/policy-page'));
const ContactPage = lazy(() => import('@/features/profile/contact-page'));
const DeleteAccountPage = lazy(() => import('@/features/profile/delete-account-page'));

/** Routes that belong to an admin-controlled feature: disabled → "not available", even when typed in the address bar. */
const gated = (feature: FeatureKey | FeatureKey[], children: RouteObject[]): RouteObject => ({ element: <RequireFeature feature={feature} />, children });

export const customerRoutes: RouteObject[] = [
  {
    element: <GuestOnly realm="customer" to="/" />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
        ],
      },
    ],
  },
  {
    element: <RequireCustomer />,
    children: [
      {
        element: <CustomerLayout />,
        children: [
          { path: '/', element: <HomePage /> },
          gated('familySavings', [
            { path: '/family', element: <FamilyPage /> },
            { path: '/family/new', element: <FamilyCreate /> },
            { path: '/family/invitation', element: <FamilyInvitation /> },
            { path: '/family/:id', element: <FamilyDetail /> },
          ]),
          gated(['familySavings', 'rewards'], [{ path: '/family/rewards', element: <FamilyRewards /> }]),
          gated('schemes', [
            { path: '/schemes', element: <SchemesPage /> },
            { path: '/schemes/:id', element: <SchemeDetailPage /> },
            { path: '/schemes/:id/join', element: <JoinSchemePage /> },
          ]),
          gated('savings', [
            { path: '/savings', element: <MySavingsPage /> },
            { path: '/savings/:id', element: <EnrollmentDetailPage /> },
            { path: '/ledger', element: <LedgerPage /> },
          ]),
          gated(['savings', 'redemption'], [{ path: '/savings/:id/redeem', element: <RedeemPage /> }]),
          // Paying installments always works, whatever the menu configuration.
          { path: '/checkout/:installmentId', element: <CheckoutPage /> },
          { path: '/pay/:paymentId', element: <SandboxCheckoutPage /> },
          { path: '/payments/:paymentId', element: <PaymentStatusPage /> },
          { path: '/receipts/:paymentId', element: <ReceiptPage /> },
          gated('transactions', [{ path: '/transactions', element: <TransactionsPage /> }]),
          gated('goldRates', [{ path: '/gold-rates', element: <GoldRatesPage /> }]),
          gated('notifications', [{ path: '/notifications', element: <NotificationsPage /> }]),
          gated('offers', [
            { path: '/offers', element: <OffersPage /> },
            { path: '/offers/:id', element: <OfferPage /> },
          ]),
          gated('shop', [
            { path: '/shop', element: <ShopPage /> },
            { path: '/shop/products/:id', element: <ProductPage /> },
            { path: '/cart', element: <CartPage /> },
            { path: '/checkout', element: <ShopCheckoutPage /> },
            { path: '/wishlist', element: <WishlistPage /> },
          ]),
          gated('orders', [
            { path: '/orders', element: <OrdersPage /> },
            { path: '/orders/:id', element: <OrderPage /> },
          ]),
          { path: '/profile', element: <ProfilePage /> },
          { path: '/profile/edit', element: <EditProfilePage /> },
          { path: '/profile/notifications', element: <NotificationPreferencesPage /> },
          { path: '/profile/policies/:slug', element: <PolicyPage /> },
          gated('contactUs', [{ path: '/profile/contact', element: <ContactPage /> }]),
          { path: '/profile/delete', element: <DeleteAccountPage /> },
        ],
      },
    ],
  },
];
