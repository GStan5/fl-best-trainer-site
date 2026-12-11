import React from "react";
import { IN_HOME_CANCELLATION_POLICY } from "../../config/cancellation";

// Canonical entity identifiers (Discoverability Phase 1a): every schema
// block on the site references the SAME Person and the SAME business via
// these @ids, so search engines resolve one author and one business
// across Article, About, Blog, Service, and LocalBusiness markup.
export const SITE_URL = "https://www.flbesttrainer.com";
export const PERSON_ID = `${SITE_URL}/#person`;
export const BUSINESS_ID = `${SITE_URL}/#business`;

interface LocalBusinessSchemaProps {
  name?: string;
  description?: string;
  image?: string;
  telephone?: string;
  areaServed?: string[];
  priceRange?: string;
}

export function LocalBusinessSchema({
  name = "FL Best Trainer",
  description = "Premium in-home personal training in Bradenton, Sarasota, Anna Maria Island, & Longboat Key",
  image = "https://www.flbesttrainer.com/images/og-image.jpg",
  telephone = "+19285871309",
  areaServed = ["Bradenton", "Anna Maria Island", "Longboat Key", "Sarasota"],
  priceRange = "$$$",
}: LocalBusinessSchemaProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": BUSINESS_ID,
    name: name,
    description: description,
    image: image,
    telephone: telephone,
    address: {
      "@type": "PostalAddress",
      addressRegion: "FL",
      addressCountry: "US",
    },
    priceRange: priceRange,
    areaServed: areaServed.map((area) => ({
      "@type": "City",
      name: area,
    })),
    sameAs: [
      "https://instagram.com/flbesttrainer",
      "https://facebook.com/flbesttrainer",
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

interface ServiceSchemaProps {
  serviceName: string;
  description: string;
  provider?: string;
  area?: string;
  price?: string;
}

export function ServiceSchema({
  serviceName,
  description,
  provider = "FL Best Trainer",
  area = "Southwest Florida",
  price,
}: ServiceSchemaProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: serviceName,
    description: description,
    provider: {
      "@type": "LocalBusiness",
      "@id": BUSINESS_ID,
      name: provider,
    },
    areaServed: area,
    offers: price
      ? {
          "@type": "Offer",
          price: price.replace(/[^0-9.]/g, ""),
          priceCurrency: "USD",
        }
      : undefined,
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

export interface FAQItem {
  question: string;
  answer: string;
}

export function buildFAQPageSchema(faqs: FAQItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function FAQPageSchema({ faqs }: { faqs: FAQItem[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(buildFAQPageSchema(faqs)),
      }}
    />
  );
}

// The FAQ block rendered by components/training/TrainingPricing.tsx
// (its "Frequently Asked Questions" section), which appears on the home
// page and on /training — the only pages where this FAQPage schema is
// emitted. Questions and answers mirror that visible section exactly;
// the cancellation answer is the same policy helper the section renders,
// so the two cannot drift. Keep both in sync when either changes.
export const TRAINING_PRICING_FAQS: FAQItem[] = [
  {
    question: "How does semi-private training work?",
    answer:
      "Semi-private is two people training together in your home during the same 60-minute session. It is sold as a 5-session pack only at $110 per person, per session. There is no single-session option.",
  },
  {
    question: "How long are the training sessions?",
    answer:
      "All sessions are 60 minutes in duration, including setup and breakdown time. This ensures you get a full, effective workout while respecting your schedule.",
  },
  {
    question: "Do I need equipment for my home workouts?",
    answer:
      "I can create an effective workout with minimal equipment. I bring essential items to each session, and will adapt to whatever you have available. For long-term clients, I'll provide personalized recommendations for equipment that would enhance your specific fitness journey.",
  },
  {
    question: "How do I schedule my sessions?",
    answer:
      "After purchasing a package, I'll contact you to set up a schedule that works best for you. The Transform package includes scheduling priority to ensure you get your preferred time slots.",
  },
  {
    question: "What is your cancellation policy?",
    answer: IN_HOME_CANCELLATION_POLICY.getPolicyText(),
  },
];
