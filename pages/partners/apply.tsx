import Head from "next/head";
import { useState } from "react";
import Layout from "../../components/Layout";

// Partner application form — FRONT-END ONLY preview. Submitting does
// not send anything anywhere; it shows a clearly-marked preview state.
// {/* TODO(owed): wire real submission (Stan backend) */}

interface FormValues {
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  businessType: string;
  location: string;
  sizeCapacity: string;
  hopingFor: string;
  anythingElse: string;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

const emptyValues: FormValues = {
  businessName: "",
  contactName: "",
  email: "",
  phone: "",
  businessType: "",
  location: "",
  sizeCapacity: "",
  hopingFor: "",
  anythingElse: "",
};

const businessTypes = [
  "Resort / Hotel",
  "Condo community / HOA",
  "Vacation rentals",
  "Apartment community",
  "Other",
];

function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  if (!values.businessName.trim()) {
    errors.businessName = "Please enter your business name.";
  }
  if (!values.contactName.trim()) {
    errors.contactName = "Please enter a contact name.";
  }
  if (!values.email.trim()) {
    errors.email = "Please enter an email address.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = "Please enter an email address in the format you@example.com.";
  }
  if (!values.businessType) {
    errors.businessType = "Please choose the type of business.";
  }
  if (!values.location.trim()) {
    errors.location = "Please enter where the property is located.";
  }
  return errors;
}

const inputClass =
  "w-full rounded-xl bg-white border border-navy-200 px-4 py-3.5 text-lg text-gray-darkest placeholder-gray focus:outline-none focus:border-royal min-h-[56px]";
const inputErrorClass =
  "w-full rounded-xl bg-white border border-accent-error px-4 py-3.5 text-lg text-gray-darkest placeholder-gray focus:outline-none focus:border-accent-error min-h-[56px]";
const labelClass = "block text-gray-darkest text-base font-medium mb-2";

export default function PartnerApply() {
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitted, setSubmitted] = useState(false);

  function update(field: keyof FormValues, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setSubmitted(false);
      return;
    }
    // Front-end only: nothing is sent. Show the preview submitted state.
    setSubmitted(true);
  }

  const summaryRows: { label: string; value: string }[] = [
    { label: "Business name", value: values.businessName },
    { label: "Contact name", value: values.contactName },
    { label: "Email", value: values.email },
    { label: "Phone", value: values.phone },
    { label: "Type of business", value: values.businessType },
    { label: "Location", value: values.location },
    { label: "Size / capacity", value: values.sizeCapacity },
    {
      label: "What are you hoping this does for your business?",
      value: values.hopingFor,
    },
    { label: "Anything else we should know?", value: values.anythingElse },
  ];

  return (
    <Layout>
      <Head>
        <title>Apply to Become a Partner | FL Best Trainer</title>
        <meta
          name="description"
          content="Apply to become an FL Best Trainer partner. Applying is the first step, we review every application personally, and there is no cost to apply."
        />
      </Head>

      {/* TODO(owed): wire real submission (Stan backend) */}

      {/* Intro */}
      <section className="pt-28 pb-12 md:pt-36 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-navy-dark via-navy to-navy-light z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-5 leading-tight">
              Apply to Become a <span className="text-royal-light">Partner</span>
            </h1>
            <p className="text-white/80 text-lg md:text-xl leading-relaxed">
              Applying is the first step. We review every application
              personally, and there is no cost to apply.
            </p>
          </div>
        </div>
      </section>

      <section className="py-12 md:py-16 bg-gray-lightest">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto">
            {submitted ? (
              <div className="bg-white border border-navy-100 rounded-2xl p-6 sm:p-8 shadow-sm">
                <div className="bg-accent-warning/20 border border-accent-warning rounded-xl px-5 py-4 mb-6">
                  <h2 className="font-heading text-2xl font-bold text-navy mb-2">
                    Preview only — applications aren&apos;t being received yet
                  </h2>
                  <p className="text-gray-darkest leading-relaxed">
                    This page is a preview. Your application was{" "}
                    <strong>not sent</strong> — partner applications open with
                    the program launch. The details you entered are shown
                    below, only on this screen, so you can see how the form
                    works.
                  </p>
                </div>

                <h3 className="font-heading text-xl font-bold text-navy mb-4">
                  What you entered
                </h3>
                <dl className="divide-y divide-navy-100">
                  {summaryRows.map((row) => (
                    <div key={row.label} className="py-3">
                      <dt className="text-gray-dark text-sm font-medium">
                        {row.label}
                      </dt>
                      <dd className="text-gray-darkest text-base mt-1 whitespace-pre-wrap">
                        {row.value.trim() ? row.value : "—"}
                      </dd>
                    </div>
                  ))}
                </dl>

                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="mt-8 inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
                >
                  Back to the form
                </button>
              </div>
            ) : (
              <div className="bg-white border border-navy-100 rounded-2xl p-6 sm:p-8 shadow-sm">
                <form onSubmit={handleSubmit} noValidate>
                  <div className="mb-6">
                    <label htmlFor="businessName" className={labelClass}>
                      Business name <span className="text-accent-error">*</span>
                    </label>
                    <input
                      id="businessName"
                      name="businessName"
                      type="text"
                      autoComplete="organization"
                      required
                      value={values.businessName}
                      onChange={(e) => update("businessName", e.target.value)}
                      className={errors.businessName ? inputErrorClass : inputClass}
                      placeholder="Your business or property name"
                    />
                    {errors.businessName && (
                      <p className="text-accent-error text-base mt-2" role="alert">
                        {errors.businessName}
                      </p>
                    )}
                  </div>

                  <div className="mb-6">
                    <label htmlFor="contactName" className={labelClass}>
                      Contact name <span className="text-accent-error">*</span>
                    </label>
                    <input
                      id="contactName"
                      name="contactName"
                      type="text"
                      autoComplete="name"
                      required
                      value={values.contactName}
                      onChange={(e) => update("contactName", e.target.value)}
                      className={errors.contactName ? inputErrorClass : inputClass}
                      placeholder="Your name"
                    />
                    {errors.contactName && (
                      <p className="text-accent-error text-base mt-2" role="alert">
                        {errors.contactName}
                      </p>
                    )}
                  </div>

                  <div className="mb-6">
                    <label htmlFor="email" className={labelClass}>
                      Email <span className="text-accent-error">*</span>
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={values.email}
                      onChange={(e) => update("email", e.target.value)}
                      className={errors.email ? inputErrorClass : inputClass}
                      placeholder="you@example.com"
                    />
                    {errors.email && (
                      <p className="text-accent-error text-base mt-2" role="alert">
                        {errors.email}
                      </p>
                    )}
                  </div>

                  <div className="mb-6">
                    <label htmlFor="phone" className={labelClass}>
                      Phone <span className="text-gray-dark">(optional)</span>
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={values.phone}
                      onChange={(e) => update("phone", e.target.value)}
                      className={inputClass}
                      placeholder="Phone number"
                    />
                  </div>

                  <div className="mb-6">
                    <label htmlFor="businessType" className={labelClass}>
                      Type of business{" "}
                      <span className="text-accent-error">*</span>
                    </label>
                    <select
                      id="businessType"
                      name="businessType"
                      required
                      value={values.businessType}
                      onChange={(e) => update("businessType", e.target.value)}
                      className={errors.businessType ? inputErrorClass : inputClass}
                    >
                      <option value="">Choose one…</option>
                      {businessTypes.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                    {errors.businessType && (
                      <p className="text-accent-error text-base mt-2" role="alert">
                        {errors.businessType}
                      </p>
                    )}
                  </div>

                  <div className="mb-6">
                    <label htmlFor="location" className={labelClass}>
                      Location <span className="text-accent-error">*</span>
                    </label>
                    <input
                      id="location"
                      name="location"
                      type="text"
                      autoComplete="street-address"
                      required
                      value={values.location}
                      onChange={(e) => update("location", e.target.value)}
                      className={errors.location ? inputErrorClass : inputClass}
                      placeholder="City, area, or address"
                    />
                    {errors.location && (
                      <p className="text-accent-error text-base mt-2" role="alert">
                        {errors.location}
                      </p>
                    )}
                  </div>

                  <div className="mb-6">
                    <label htmlFor="sizeCapacity" className={labelClass}>
                      Size / capacity{" "}
                      <span className="text-gray-dark">(optional)</span>
                    </label>
                    <input
                      id="sizeCapacity"
                      name="sizeCapacity"
                      type="text"
                      value={values.sizeCapacity}
                      onChange={(e) => update("sizeCapacity", e.target.value)}
                      className={inputClass}
                      placeholder="e.g. units, rooms, gym sq ft"
                    />
                  </div>

                  <div className="mb-6">
                    <label htmlFor="hopingFor" className={labelClass}>
                      What are you hoping this does for your business?{" "}
                      <span className="text-gray-dark">(optional)</span>
                    </label>
                    <textarea
                      id="hopingFor"
                      name="hopingFor"
                      rows={4}
                      value={values.hopingFor}
                      onChange={(e) => update("hopingFor", e.target.value)}
                      className={inputClass}
                      placeholder="Tell us in your own words"
                    />
                  </div>

                  <div className="mb-8">
                    <label htmlFor="anythingElse" className={labelClass}>
                      Anything else we should know?{" "}
                      <span className="text-gray-dark">(optional)</span>
                    </label>
                    <textarea
                      id="anythingElse"
                      name="anythingElse"
                      rows={4}
                      value={values.anythingElse}
                      onChange={(e) => update("anythingElse", e.target.value)}
                      className={inputClass}
                      placeholder="Anything that would help us understand your property"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
                  >
                    Apply to become a partner
                  </button>
                  <p className="text-gray-dark text-sm text-center mt-4">
                    No cost to apply. Fields marked * are required.
                  </p>
                </form>
              </div>
            )}
          </div>
        </div>
      </section>
    </Layout>
  );
}
