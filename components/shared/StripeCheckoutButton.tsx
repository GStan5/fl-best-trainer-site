import { useState } from "react";
import type { Stripe } from "@stripe/stripe-js";
import { FaSpinner, FaCreditCard } from "react-icons/fa";

// Stripe.js loads lazily, on the first checkout click only (speed pass
// F1, 2026-12-18): @stripe/stripe-js is dynamically imported inside
// getStripe(), so js.stripe.com is never requested when a page renders —
// only when a buyer actually starts a checkout, and only on surfaces
// that render this button (today: /account). Previously loadStripe()
// ran at module scope, so Stripe.js downloaded the moment the account
// page's bundle loaded, before any checkout intent.
let stripePromise: Promise<Stripe | null> | null = null;

function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    stripePromise = import("@stripe/stripe-js").then(({ loadStripe }) =>
      loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)
    );
  }
  return stripePromise;
}

interface Package {
  id: string;
  name: string;
  description: string;
  price: number;
  sessions?: number; // For PACKAGE_CONFIGS compatibility
  sessions_included?: number; // For database packages
  type?: "weightlifting" | "private" | "combo";
  features?: string[];
}

export const ONLINE_PROCESSING_FEE = 20;

// The 10-class package's intended composition is a $400 package plus
// this $20 fee ($420 online total). The fee activates only when the
// database package price is exactly that $400 base: while the database
// still holds the old all-in $430, no fee is added, so the online total
// stays $430 either way. That keeps this code safe to deploy before the
// admin price change — the change itself becomes the only trigger, with
// no window where buyers pay $400 or $450 by mistake.
export const ONLINE_PACKAGE_BASE_PRICE = 400;

export function getOnlineCheckoutTotal(pkg: Package | null): number | null {
  if (!pkg) {
    return null;
  }

  // Database prices arrive as strings ("400.00" from the numeric column),
  // so coerce before any arithmetic — "400.00" + 20 would concatenate
  // into "400.0020" instead of adding up to 420.
  const price = Number(pkg.price);

  const sessions = pkg.sessions ?? pkg.sessions_included;
  const isTenClassWeightliftingPackage =
    sessions === 10 && pkg.name.toLowerCase().includes("weightlifting");

  return isTenClassWeightliftingPackage && price === ONLINE_PACKAGE_BASE_PRICE
    ? price + ONLINE_PROCESSING_FEE
    : price;
}

// Display a price the way a person expects: whole dollars with no
// decimals ("400"), real cents with two ("40.50"). Never the raw
// database string ("400.00").
export function formatPrice(
  value: number | string | null | undefined
): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return "0";
  }
  return Number.isInteger(amount) ? amount.toString() : amount.toFixed(2);
}

interface StripeCheckoutButtonProps {
  // Payment-safety (2026-10-08): null means the database package has not
  // loaded — the button renders disabled instead of selling anything.
  // The database is the only price source; never pass a hardcoded package.
  package: Package | null;
  className?: string;
  children?: React.ReactNode;
  onSuccess?: () => void;
  onError?: (error: string) => void;
}

export default function StripeCheckoutButton({
  package: pkg,
  className = "",
  children,
  onSuccess,
  onError,
}: StripeCheckoutButtonProps) {
  const [loading, setLoading] = useState(false);

  const handleCheckout = async () => {
    if (!pkg) {
      return;
    }
    if (!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) {
      const error =
        "Stripe is not properly configured. Please contact support.";
      console.error(error);
      onError?.(error);
      return;
    }

    try {
      setLoading(true);

      // Create checkout session
      const response = await fetch("/api/stripe/create-checkout-session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          packageId: pkg.id,
          packageName: pkg.name,
          packageDescription: pkg.description,
          price: pkg.price,
          sessions: pkg.sessions || pkg.sessions_included,
          packageType: pkg.type || "weightlifting",
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to create checkout session");
      }

      const { sessionId } = await response.json();

      // Redirect to Stripe Checkout (first click loads Stripe.js)
      const stripe = await getStripe();
      if (!stripe) {
        throw new Error("Stripe failed to load");
      }

      const { error } = await stripe.redirectToCheckout({
        sessionId,
      });

      if (error) {
        throw new Error(error.message);
      }

      onSuccess?.();
    } catch (error) {
      console.error("Checkout error:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "An error occurred during checkout";
      onError?.(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const defaultClassName = `
    w-full inline-flex items-center justify-center px-6 py-3 
    bg-gradient-to-r from-royal to-royal-light 
    hover:from-royal-light hover:to-royal
    text-white font-medium rounded-lg 
    transition-all duration-300 
    disabled:opacity-50 disabled:cursor-not-allowed
    focus:ring-2 focus:ring-royal/50 focus:outline-none
    ${className}
  `;

  const checkoutTotal = getOnlineCheckoutTotal(pkg);

  return (
    <button
      onClick={handleCheckout}
      disabled={loading || !pkg}
      className={defaultClassName}
      aria-label={
        pkg
          ? `Purchase ${pkg.name} for $${formatPrice(checkoutTotal)}`
          : "Package unavailable"
      }
    >
      {loading ? (
        <>
          <FaSpinner className="animate-spin mr-2" />
          Processing...
        </>
      ) : !pkg ? (
        <>Package unavailable — please refresh</>
      ) : (
        <>
          {children || (
            <>
              <FaCreditCard className="mr-2" />
              Buy for ${formatPrice(checkoutTotal)}
            </>
          )}
        </>
      )}
    </button>
  );
}

// Predefined package configurations.
// NOTE (2026-10-08): the weightlifting package below is NOT a checkout
// fallback — class packages are sold only from the database (the only
// price source). Its price matches the $400 package price (+ $20 online
// processing fee = $420) for display fallbacks only.
export const PACKAGE_CONFIGS: Package[] = [
  {
    id: "weightlifting-10-class",
    name: "10-Class Weightlifting Package",
    description: "Small group training • 5-person max • Expert instruction",
    price: 400,
    sessions: 10,
    type: "weightlifting",
    features: [
      "Small group training (max 4 people)",
      "Expert weightlifting instruction",
      "Progressive strength building",
      "Form correction and safety",
      "Best value for regular training",
    ],
  },
  {
    id: "private-1-session",
    name: "Private Training Session",
    description: "1-on-1 training • Personalized program • Flexible scheduling",
    price: 150,
    sessions: 1,
    type: "private",
    features: [
      "60-minute one-on-one session",
      "Personalized workout program",
      "Flexible scheduling",
      "Full attention and form correction",
    ],
  },
  {
    id: "private-4-sessions",
    name: "4 Private Sessions Package",
    description: "Four 1-on-1 sessions • Save $20 per session",
    price: 520,
    sessions: 4,
    type: "private",
    features: [
      "Four 60-minute sessions",
      "Save $20 per session",
      "Personalized program development",
      "Progress tracking included",
    ],
  },
  {
    id: "starter-package",
    name: "Starter Package (8 Sessions)",
    description:
      "Eight 60-minute sessions • $130/session • Perfect for beginners",
    price: 1040,
    sessions: 8,
    type: "private",
    features: [
      "Eight 60-minute sessions",
      "Comprehensive fitness assessment",
      "Custom workout program",
      "Nutrition recommendations",
      "Form guidance and technique tips",
    ],
  },
  {
    id: "commitment-package",
    name: "Commitment Package (12 Sessions)",
    description: "Twelve sessions • $120/session • Popular choice",
    price: 1440,
    sessions: 12,
    type: "private",
    features: [
      "Twelve 60-minute sessions",
      "Advanced personalized program",
      "Priority scheduling",
      "Comprehensive fitness assessment",
      "Expert form guidance",
    ],
  },
  {
    id: "transform-package",
    name: "Transform Package (24 Sessions)",
    description: "Twenty-four sessions • $100/session • Maximum results",
    price: 2400,
    sessions: 24,
    type: "private",
    features: [
      "Twenty-four 60-minute sessions",
      "Complete body transformation program",
      "Premium scheduling priority",
      "Comprehensive fitness assessments",
      "Customized program adjustments",
    ],
  },
];

// Helper function to get package by ID
export const getPackageById = (id: string): Package | undefined => {
  return PACKAGE_CONFIGS.find((pkg) => pkg.id === id);
};

// Helper function to get packages by type
export const getPackagesByType = (
  type: "weightlifting" | "private" | "combo"
): Package[] => {
  return PACKAGE_CONFIGS.filter((pkg) => pkg.type === type);
};
