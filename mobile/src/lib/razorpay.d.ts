declare module 'react-native-razorpay' {
  interface CheckoutOptions {
    key: string;
    order_id: string;
    amount: number;
    currency: string;
    name: string;
    description?: string;
    prefill?: { contact?: string; email?: string; name?: string };
    theme?: { color: string };
  }
  const checkout: {
    open(options: CheckoutOptions): Promise<{
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    }>;
  };
  export default checkout;
}
