import { NextRequest, NextResponse } from 'next/server';
import { verifySuperAdminToken } from '@/lib/serverAdmin';

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  const result = await verifySuperAdminToken(authHeader);

  return NextResponse.json(
    {
      authenticated: result.authenticated,
      isSuperAdmin: result.isSuperAdmin,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, private',
      },
    }
  );
}
