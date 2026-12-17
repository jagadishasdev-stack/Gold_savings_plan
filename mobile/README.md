# Gold Savings mobile

Separate React Native screens for Android and iOS, using Expo SDK 55 and Expo Router. This is not a WebView wrapper. The welcome screen offers customer and admin OTP login. Refresh tokens are stored in the device Keychain / Android Keystore-backed SecureStore; access tokens stay in memory.

## Run

1. `npm install`
2. Copy `.env.example` to `.env` and point `EXPO_PUBLIC_API_URL` at your API. Real phones need a reachable LAN address, not localhost. Optionally set `EXPO_PUBLIC_WEB_URL` (the customer web app URL) so shared family invitations include a web link; without it they share a `goldsavings://` deep link and the invitation code.
3. `npx expo start` for development screens. Native Razorpay and push require a development build, not Expo Go.
4. `npx expo run:android` locally, or `npx eas-cli@latest build --profile development --platform android`.
5. `npx eas-cli@latest build --profile development --platform ios` for iOS. An Apple Developer account and registered device/signing are needed for device installation.

Before distribution, set the final bundle identifiers in app.json, configure an Expo project (`eas init`), configure HTTPS API values through EAS environments, and configure push credentials. Never place server secrets in EXPO_PUBLIC variables. Preview Android builds produce APKs; production builds produce store artifacts. No build has been published or submitted automatically.

## Current native workflows

Customer: OTP, registration, dashboard, scheme browsing/enrollment, savings/next installment payment, redemption request, catalogue/variants/wishlist, pickup cart checkout, orders/payment/cancellation, ledger/transactions/rates/offers/notifications, profile/preferences/push opt-in/support/account deletion.

Admin: OTP dashboard, platform store switch, admin creation, paginated/searchable business lists, customer/product/scheme/branch detail edits, order workflow/refunds, payment refunds, support updates, immutable activity details.

Web administration remains available for advanced catalogue/media editing, campaign composition, complex reports, and full app-configuration editing. These workflows are not yet mirrored in the native screens.

## Family Gold (customer)

Customer → Family Gold lists the customer's family groups and any invitations sent to their mobile number (accept or decline in place), and accepts an invitation code. Customers can start a family plan (type → name → plan and showroom → review), contribute with plan-derived quick amounts (Razorpay, or the sandbox in development), see members, recent contributions, milestones and rewards, invite and share, and request or consent to redemption. Admin family management (plans, gifts, rule configuration, fulfilment, reconciliation) remains in the web console.
