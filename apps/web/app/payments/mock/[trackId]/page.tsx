'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

type PaymentResult = {
  paymentId?: string;
  status?: string;
  alreadyCompleted?: boolean;
  message?: string;
};

export default function MockPaymentPage() {
  const params = useParams<{ trackId: string }>();

  const trackId = params.trackId;

  const [loading, setLoading] = useState(false);
  const [result, setResult] =
    useState<PaymentResult | null>(null);
  const [error, setError] = useState('');

  async function completePayment(
    outcome: 'SUCCESS' | 'FAILED',
  ) {
    if (loading || result) {
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch(
        `/api/payments/mock/${encodeURIComponent(trackId)}/complete`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ outcome }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof data.message === 'string'
            ? data.message
            : 'Payment could not be completed.',
        );
      }

      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Payment server is unavailable.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-10">
      <section className="w-full rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="mb-2 text-2xl font-bold">
          پرداخت آزمایشی IOTNEXTSTORE
        </h1>

        <p className="mb-6 text-sm text-gray-500">
          این صفحه فقط برای شبیه‌سازی پرداخت در محیط توسعه است.
        </p>

        <div className="mb-6 rounded-xl bg-gray-50 p-4">
          <div className="mb-2 text-sm text-gray-500">
            شناسه تراکنش
          </div>

          <div className="break-all font-mono text-sm">
            {trackId}
          </div>
        </div>

        {!result ? (
          <>
            <p className="mb-4 text-sm">
              نتیجه پرداخت آزمایشی را انتخاب کن:
            </p>

            <div className="grid gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  completePayment('SUCCESS')
                }
                className="rounded-xl bg-green-600 px-4 py-3 font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading
                  ? 'در حال بررسی...'
                  : 'پرداخت موفق'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  completePayment('FAILED')
                }
                className="rounded-xl border border-red-300 px-4 py-3 font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                پرداخت ناموفق
              </button>
            </div>
          </>
        ) : (
          <div className="rounded-xl bg-gray-50 p-4">
            <h2 className="mb-2 text-lg font-bold">
              {result.status === 'PAID'
                ? 'پرداخت با موفقیت ثبت شد'
                : 'پرداخت ناموفق بود'}
            </h2>

            <p className="text-sm text-gray-600">
              وضعیت پرداخت: {result.status}
            </p>

            {result.alreadyCompleted && (
              <p className="mt-2 text-sm text-gray-500">
                این پرداخت قبلاً ثبت شده بود.
              </p>
            )}
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <Link
          href="/account/orders"
          className="mt-6 block text-center text-sm font-medium text-blue-600 hover:underline"
        >
          بازگشت به سفارش‌ها
        </Link>
      </section>
    </main>
  );
}