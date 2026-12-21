// The provider's cancel landing (config checkout_paths.cancel_path).
// Nothing was charged and nothing was added — the buyer can return to
// the same door at the same price. Preview only.
import Head from "next/head";

export default function CheckoutCancelled() {
  return (
    <div style={{ fontFamily: "system-ui, sans-serif", maxWidth: 680, margin: "0 auto", padding: "32px 16px" }}>
      <Head><title>Checkout cancelled — FL Best Trainer</title><meta name="robots" content="noindex" /></Head>
      <h1>No charge, nothing added</h1>
      <p>You left the payment page before paying, so nothing was charged and nothing was added to your account. Your price is unchanged — you can pick it up again whenever you are ready.</p>
      <p><a href="/checkout-live">Back to checkout (preview)</a></p>
    </div>
  );
}
