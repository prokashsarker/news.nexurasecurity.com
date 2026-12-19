import { buildMetadata } from "@/lib/seo";
import Link from "next/link";
import LoanCalculator from "@/components/LoanCalculator";
import AdSlot from "@/components/AdSlot";

export const metadata = buildMetadata({
  title: "Mortgage Calculator: Monthly Payment & Total Interest",
  description:
    "Work out the monthly payment and total interest on a mortgage or loan in USD, GBP, CAD or AUD, and see how a rate change affects the cost.",
  path: "/mortgage-calculator",
  cover: { slug: "mortgage-calculator", bank_or_entity: "Mortgage Calculator" },
});

const FAQS = [
  {
    q: "What does the calculator include?",
    a: "Principal and interest on a fixed-rate repayment loan. It does not include property tax, home insurance, mortgage insurance, lender fees or account charges, so the amount you actually pay each month will usually be higher.",
  },
  {
    q: "Why does a shorter term cost less overall?",
    a: "You repay the balance faster, so interest is charged on a smaller amount for fewer months. The monthly payment is higher, but the total interest is lower.",
  },
  {
    q: "Why might a Canadian lender quote a slightly different payment?",
    a: "Fixed-rate mortgages in Canada are generally compounded twice a year, not monthly. This calculator compounds monthly, so it gives a slightly higher figure than a Canadian lender would for the same quoted rate.",
  },
  {
    q: "Does this work for interest-only or variable-rate loans?",
    a: "No. It assumes the rate stays the same and that every payment covers both interest and principal. For a variable rate, enter a few different rates to see the range.",
  },
];

export default function MortgageCalculatorPage() {
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <div className="border-b border-gray-300 pb-5 mb-6">
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-gray-950">
          Mortgage Calculator
        </h1>
        <p className="text-gray-600 text-sm sm:text-base mt-2 max-w-2xl">
          Estimate the monthly payment on a fixed-rate mortgage or loan, and see
          what a higher or lower rate would do to it.
        </p>
      </div>

      <LoanCalculator showComparison />

      <AdSlot className="my-8" />

      <article className="mt-8 bg-white border border-gray-200 rounded-sm p-6 sm:p-10 editorial-prose">
        <h2 className="!mt-0">How the payment is worked out</h2>
        <p>
          The calculator uses the standard repayment formula: payment = P × r ×
          (1 + r)<sup>n</sup> ÷ ((1 + r)<sup>n</sup> − 1). P is the amount
          borrowed, r is the yearly rate divided by 12, and n is the number of
          monthly payments.
        </p>
        <p>
          Early payments are mostly interest, because interest is charged on the
          balance you still owe. As the balance falls, more of each payment goes
          towards the loan itself.
        </p>
        <h2>Before you compare lenders</h2>
        <ul>
          <li>
            Compare the APR (or APRC in the UK) as well as the headline rate. It
            includes most lender fees.
          </li>
          <li>
            Check what happens when a fixed period ends, and whether there is a
            charge for repaying early.
          </li>
          <li>
            Leave room in your budget for tax, insurance and maintenance, which
            are not part of the figure above.
          </li>
        </ul>
        <h2>Common questions</h2>
        {FAQS.map(({ q, a }) => (
          <div key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
        <p className="text-sm text-gray-600">
          Results are estimates, not a loan offer or financial advice. See our{" "}
          <Link href="/category/bank_alert" className="underline">
            banking and rates coverage
          </Link>{" "}
          for recent changes.
        </p>
      </article>
    </main>
  );
}
