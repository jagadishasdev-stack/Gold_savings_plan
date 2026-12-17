import { lazy } from 'react';
import { Navigate, type RouteObject } from 'react-router-dom';
import { AdminLayout } from '@/layouts/admin-layout';
import { AuthLayout } from '@/layouts/auth-layout';
import { useCan } from './guards';
import { GuestOnly, RequireStaff } from './guards';

const P = (f: () => Promise<{ default: React.ComponentType }>) => lazy(f);
const FamilyAdmin = P(() => import('@/features/admin/family/family-admin'));
const FamilyDetail = lazy(() => import('@/features/family/family-detail'));
const AdminLoginPage = P(() => import('@/features/admin/pages/admin-login-page'));
const ForgotPasswordPage = P(() => import('@/features/admin/pages/password-reset-pages').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = P(() => import('@/features/admin/pages/password-reset-pages'));
const DashboardPage = P(() => import('@/features/admin/pages/dashboard-page'));
const CustomersPage = P(() => import('@/features/admin/pages/customers-page'));
const CustomerDetailPage = P(() => import('@/features/admin/pages/customer-detail-page'));
const CustomerActivityPage = P(() => import('@/features/admin/pages/customer-activity-page'));
const EnrollmentsPage = P(() => import('@/features/admin/pages/enrollments-page'));
const EnrollmentDetailPage = P(() => import('@/features/admin/pages/enrollment-detail-page'));
const InstallmentsPage = P(() => import('@/features/admin/pages/installments-page'));
const PaymentsPage = P(() => import('@/features/admin/pages/payments-page'));
const TransactionsPage = P(() => import('@/features/admin/pages/transactions-page'));
const AdjustmentsPage = P(() => import('@/features/admin/pages/adjustments-page'));
const ReconciliationPage = P(() => import('@/features/admin/pages/reconciliation-page'));
const CouponsPage = P(() => import('@/features/admin/pages/coupons-page'));
const RedemptionsPage = P(() => import('@/features/admin/pages/redemptions-page'));
const SchemesPage = P(() => import('@/features/admin/pages/schemes-page'));
const SchemeFormPage = P(() => import('@/features/admin/pages/scheme-form-page'));
const GoldRatesPage = P(() => import('@/features/admin/pages/gold-rates-page'));
const GoldRateHistoryPage = P(() => import('@/features/admin/pages/gold-rate-history-page'));
const ProductsPage = P(() => import('@/features/admin/pages/products-page'));
const ProductFormPage = P(() => import('@/features/admin/pages/product-form-page'));
const CategoriesPage = P(() => import('@/features/admin/pages/categories-page'));
const InventoryPage = P(() => import('@/features/admin/pages/inventory-page'));
const OrdersPage = P(() => import('@/features/admin/pages/orders-page'));
const OrderDetailPage = P(() => import('@/features/admin/pages/order-detail-page'));
const OffersPage = P(() => import('@/features/admin/pages/offers-page'));
const BannersPage = P(() => import('@/features/admin/pages/banners-page'));
const NotificationsPage = P(() => import('@/features/admin/pages/notifications-page'));
const AppFeaturesPage = P(() => import('@/features/admin/pages/app-features-page'));
const AppNavigationPage = P(() => import('@/features/admin/pages/app-navigation-page'));
const AppHomepagePage = P(() => import('@/features/admin/pages/app-homepage-page'));
const AdminSidebarPage = P(() => import('@/features/admin/pages/admin-sidebar-page'));
const AppConfigurationPage = P(() => import('@/features/admin/pages/app-configuration-page'));
const ContentPage = P(() => import('@/features/admin/pages/content-page'));
const BranchesPage = P(() => import('@/features/admin/pages/branches-page'));
const UsersPage = P(() => import('@/features/admin/pages/users-page'));
const RolesPage = P(() => import('@/features/admin/pages/roles-page'));
const ReportsPage = P(() => import('@/features/admin/pages/reports-page'));
const DailyReportPage = P(() => import('@/features/admin/pages/daily-report-page'));
const PeriodReportPage = P(() => import('@/features/admin/pages/period-report-page'));
const ExportsPage = P(() => import('@/features/admin/pages/exports-page'));
const SettingsPage = P(() => import('@/features/admin/pages/settings-page'));
const AuditLogsPage = P(() => import('@/features/admin/pages/audit-logs-page'));
const SupportPage = P(() => import('@/features/admin/pages/support-page'));
const AdminReceiptPage = P(() => import('@/features/admin/pages/admin-receipt-page'));

/** Staff without dashboard access land on the first page they can use. */
function AdminHome() {
  const can = useCan();
  if (can('dashboard.view')) return <DashboardPage />;
  if (can('customers.read')) return <Navigate to="/admin/customers" replace />;
  if (can('orders.read')) return <Navigate to="/admin/orders" replace />;
  return <Navigate to="/admin/gold-rates" replace />;
}

export const adminRoutes: RouteObject[] = [
  {
    element: <GuestOnly realm="staff" to="/admin" />,
    children: [
      {
        element: <AuthLayout variant="admin" image="/images/showroom-display.webp" />,
        children: [
          { path: '/admin/login', element: <AdminLoginPage /> },
          { path: '/admin/forgot-password', element: <ForgotPasswordPage /> },
          { path: '/admin/reset-password', element: <ResetPasswordPage /> },
        ],
      },
    ],
  },
  {
    element: <RequireStaff />,
    children: [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <AdminHome /> },
          { path: 'dashboard', element: <Navigate to="/admin" replace /> },
          // Customers
          { path: 'customers', element: <CustomersPage /> },
          { path: 'customers/:id', element: <CustomerDetailPage /> },
          { path: 'customer-activity', element: <CustomerActivityPage /> },
          { path: 'support', element: <SupportPage /> },
          { path: 'family', element: <FamilyAdmin /> },
          ...['plans', 'gifts', 'rules', 'reports', 'reconciliation', 'rewards', 'redemptions', 'contributions'].map(path => ({ path: `family/${path}`, element: <FamilyAdmin /> })),
          { path: 'family/:id', element: <FamilyDetail admin /> },
          // Savings
          { path: 'schemes', element: <SchemesPage /> },
          { path: 'schemes/new', element: <SchemeFormPage /> },
          { path: 'schemes/:id', element: <SchemeFormPage /> },
          { path: 'enrollments', element: <EnrollmentsPage /> },
          { path: 'enrollments/:id', element: <EnrollmentDetailPage /> },
          { path: 'installments', element: <InstallmentsPage /> },
          { path: 'redemptions', element: <RedemptionsPage /> },
          // Finance
          { path: 'payments', element: <PaymentsPage /> },
          { path: 'transactions', element: <TransactionsPage /> },
          { path: 'adjustments', element: <AdjustmentsPage /> },
          { path: 'reconciliation', element: <ReconciliationPage /> },
          { path: 'coupons', element: <CouponsPage /> },
          { path: 'receipts/:paymentId', element: <AdminReceiptPage /> },
          // Ecommerce
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/new', element: <ProductFormPage /> },
          { path: 'products/:id', element: <ProductFormPage /> },
          { path: 'categories', element: <CategoriesPage /> },
          { path: 'inventory', element: <InventoryPage /> },
          { path: 'orders', element: <OrdersPage /> },
          { path: 'orders/:id', element: <OrderDetailPage /> },
          { path: 'offers', element: <OffersPage /> },
          // Marketing
          { path: 'banners', element: <BannersPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          // Reports
          { path: 'reports', element: <ReportsPage /> },
          { path: 'reports/daily', element: <DailyReportPage /> },
          { path: 'reports/periodic', element: <PeriodReportPage /> },
          { path: 'reports/exports', element: <ExportsPage /> },
          // App control
          { path: 'app-control/features', element: <AppFeaturesPage /> },
          { path: 'app-control/navigation', element: <AppNavigationPage /> },
          { path: 'app-control/homepage', element: <AppHomepagePage /> },
          { path: 'app-control/sidebar', element: <AdminSidebarPage /> },
          { path: 'app-control/configuration', element: <AppConfigurationPage /> },
          { path: 'app-control/content', element: <ContentPage /> },
          // Gold
          { path: 'gold-rates', element: <GoldRatesPage /> },
          { path: 'gold-rates/history', element: <GoldRateHistoryPage /> },
          // System
          { path: 'branches', element: <BranchesPage /> },
          { path: 'users', element: <UsersPage /> },
          { path: 'roles', element: <RolesPage /> },
          { path: 'audit-logs', element: <AuditLogsPage /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },
    ],
  },
];
