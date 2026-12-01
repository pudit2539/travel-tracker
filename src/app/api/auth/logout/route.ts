import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Clear-Site-Data': '"cache", "storage"',
        'Cache-Control': 'no-store, private',
      },
    }
  );
}
