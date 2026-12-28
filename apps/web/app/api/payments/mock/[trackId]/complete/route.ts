import { NextRequest, NextResponse } from 'next/server';

import {
  API_BASE,
  WEB_ORIGIN,
} from '@/lib/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: Promise<{
    trackId: string;
  }>;
};

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  const origin = request.headers.get('origin');

  if (origin !== WEB_ORIGIN) {
    return NextResponse.json(
      { message: 'Invalid request origin.' },
      { status: 403 },
    );
  }

  try {
    const { trackId } = await context.params;

    if (!/^MOCK-[0-9a-f-]{36}$/i.test(trackId)) {
      return NextResponse.json(
        { message: 'Invalid track ID.' },
        { status: 400 },
      );
    }

    const body = await request.json();

    if (
      body?.outcome !== 'SUCCESS' &&
      body?.outcome !== 'FAILED'
    ) {
      return NextResponse.json(
        { message: 'Invalid payment outcome.' },
        { status: 400 },
      );
    }

    const baseUrl = API_BASE.replace(/\/+$/, '');

    const upstream = await fetch(
      `${baseUrl}/api/payments/mock/${encodeURIComponent(trackId)}/complete`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Origin: WEB_ORIGIN,
        },
        body: JSON.stringify({
          outcome: body.outcome,
        }),
        cache: 'no-store',
      },
    );

    const responseBody = await upstream.text();

    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: {
        'Content-Type':
          upstream.headers.get('content-type') ??
          'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json(
      { message: 'Payment server is unavailable.' },
      { status: 502 },
    );
  }
}