import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

function parseServerSuperAdminEmails(): string[] {
  const raw = process.env.SUPER_ADMIN_EMAILS || '';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function verifySuperAdminToken(bearerToken?: string | null): Promise<{
  authenticated: boolean;
  isSuperAdmin: boolean;
  userId: string | null;
}> {
  const token = (bearerToken || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { authenticated: false, isSuperAdmin: false, userId: null };
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    const user = data?.user;
    if (error || !user) {
      return { authenticated: false, isSuperAdmin: false, userId: null };
    }

    const email = (user.email || '').trim().toLowerCase();
    const allowlist = parseServerSuperAdminEmails();
    if (email && allowlist.includes(email)) {
      return { authenticated: true, isSuperAdmin: true, userId: user.id };
    }

    if (user.app_metadata?.is_super_admin === true || user.app_metadata?.role === 'superadmin') {
      return { authenticated: true, isSuperAdmin: true, userId: user.id };
    }

    // Read the profile with the caller's own JWT so RLS applies (own row only)
    const userScoped = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      { global: { headers: { Authorization: `Bearer ${token}` } } }
    );
    const { data: profile } = await userScoped
      .from('profiles')
      .select('is_super_admin, role')
      .eq('id', user.id)
      .maybeSingle();

    const isProfileAdmin =
      profile?.is_super_admin === true || profile?.role === 'superadmin';

    return {
      authenticated: true,
      isSuperAdmin: Boolean(isProfileAdmin),
      userId: user.id,
    };
  } catch {
    return { authenticated: false, isSuperAdmin: false, userId: null };
  }
}
