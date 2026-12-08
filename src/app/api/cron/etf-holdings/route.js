import { NextResponse } from 'next/server';
import { refreshAllCachedEtfHoldings } from '@/lib/etfHoldingsService';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function isAuthorized(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return { ok: false, status: 500, error: 'CRON_SECRET is not configured on the server.' };
  }
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader !== `Bearer ${secret}`) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  return { ok: true };
}

async function handleCron(request) {
  const auth = isAuthorized(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const summary = await refreshAllCachedEtfHoldings();
    return NextResponse.json({
      ok: true,
      executedAt: new Date().toISOString(),
      ...summary
    });
  } catch (err) {
    console.error('[cron/etf-holdings] Error:', err);
    return NextResponse.json(
      { ok: false, error: err.message || 'CRON refresh failed' },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return handleCron(request);
}

export async function POST(request) {
  return handleCron(request);
}
