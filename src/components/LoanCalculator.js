"use client";

import { useState } from "react";
import Link from "next/link";

const CURRENCIES = { USD: "$", GBP: "£", CAD: "C$", AUD: "A$" };

function getMonthlyPayment(principal, rate, years) {
  const r = rate / 100 / 12;
  const n = years * 12;
  if (r === 0) return principal / n;
  const growth = Math.pow(1 + r, n);
  return (principal * r * growth) / (growth - 1);
}

export default function LoanCalculator({ showComparison = false }) {
  const [currency, setCurrency] = useState("USD");
  const [principal, setPrincipal] = useState(350000);
  const [rate, setRate] = useState(6.25);
  const [years, setYears] = useState(30);

  const monthlyPayment = getMonthlyPayment(principal, rate, years);
  const totalInterest = monthlyPayment * years * 12 - principal;
  const money = (amount, digits = 0) =>
    CURRENCIES[currency] +
    (Number.isFinite(amount) ? amount : 0).toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  const comparisonRates = [-1, -0.5, 0, 0.5, 1]
    .map((change) => Math.round((rate + change) * 100) / 100)
    .filter((r) => r > 0);

  return (
    <div className="bg-white border border-gray-200 rounded-sm p-5">
      <h3 className="font-serif text-lg font-bold text-gray-900">
        Mortgage &amp; Loan Impact Estimator
      </h3>
      <p className="text-xs text-gray-500 mt-1 mb-4">
        Estimate monthly principal and interest when benchmark rates shift.
      </p>

      <div className="space-y-3 text-sm">
        <div>
          <label
            htmlFor="loan-principal"
            className="block text-xs font-medium text-gray-700 mb-1"
          >
            Loan Amount
          </label>
          <div className="flex gap-2">
          <select
            aria-label="Currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="border border-gray-300 rounded-sm px-2 py-1.5 text-sm font-mono bg-white focus:outline-none focus:border-slate-900"
          >
            {Object.keys(CURRENCIES).map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
          <input
            id="loan-principal"
            type="number"
            min="10000"
            step="5000"
            value={principal}
            onChange={(e) => setPrincipal(Number(e.target.value) || 0)}
            className="w-full min-w-0 border border-gray-300 rounded-sm px-3 py-1.5 text-sm font-mono focus:outline-none focus:border-slate-900"
          />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="loan-rate"
              className="block text-xs font-medium text-gray-700 mb-1"
            >
              Interest Rate (%)
            </label>
            <input
              id="loan-rate"
              type="number"
              min="0.1"
              max="25"
              step="0.05"
              value={rate}
              onChange={(e) => setRate(Number(e.target.value) || 0)}
              className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-sm font-mono focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label
              htmlFor="loan-years"
              className="block text-xs font-medium text-gray-700 mb-1"
            >
              Term (Years)
            </label>
            <select
              id="loan-years"
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-sm font-mono bg-white focus:outline-none focus:border-slate-900"
            >
              <option value={15}>15 yrs</option>
              <option value={20}>20 yrs</option>
              <option value={25}>25 yrs</option>
              <option value={30}>30 yrs</option>
            </select>
          </div>
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-gray-200 space-y-1.5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-gray-600">Est. Monthly Payment</span>
          <span className="font-mono text-lg font-bold text-slate-950">
            {money(monthlyPayment, 2)}
          </span>
        </div>
        <div className="flex items-baseline justify-between text-xs text-gray-500">
          <span>Total Interest Over Term</span>
          <span className="font-mono">
            {money(totalInterest)}
          </span>
        </div>
      </div>

      {showComparison ? (
        <table className="w-full mt-5 text-sm text-left">
          <caption className="text-left text-xs font-medium text-gray-700 mb-2">
            The same loan at other rates
          </caption>
          <thead>
            <tr className="border-b border-gray-200 text-xs text-gray-600">
              <th className="py-2 font-medium">Rate</th>
              <th className="py-2 font-medium text-right">Monthly</th>
              <th className="py-2 font-medium text-right">Total interest</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 font-mono">
            {comparisonRates.map((r) => {
              const payment = getMonthlyPayment(principal, r, years);
              return (
                <tr key={r} className={r === rate ? "bg-[#f7f6f2] font-bold" : ""}>
                  <td className="py-2">{r}%</td>
                  <td className="py-2 text-right">{money(payment, 2)}</td>
                  <td className="py-2 text-right">
                    {money(payment * years * 12 - principal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <Link
          href="/mortgage-calculator"
          className="inline-block mt-4 text-xs font-semibold text-slate-900 hover:underline"
        >
          Compare rates in the full calculator &rarr;
        </Link>
      )}
    </div>
  );
}
