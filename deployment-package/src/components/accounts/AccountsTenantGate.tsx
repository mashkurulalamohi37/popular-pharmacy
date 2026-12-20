import { ReactNode } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent } from '@/components/ui/card';
import { useAccountsEnabled } from '@/hooks/useAccountsEnabled';

interface AccountsTenantGateProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
}

/** Blocks accounts UI until the user signed in with a company workspace. */
export function AccountsTenantGate({ title, subtitle, children }: AccountsTenantGateProps) {
  const { authLoading, organizationInToken } = useAccountsEnabled();

  if (!authLoading && !organizationInToken) {
    return (
      <MainLayout title={title} subtitle={subtitle}>
        <Card className="border-amber-300/60 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="pt-6 text-sm">
            Sign in with your <strong>company ID</strong> on the login page so accounts data loads for your
            pharmacy only. Without a workspace in your session, totals cannot be calculated.
          </CardContent>
        </Card>
      </MainLayout>
    );
  }

  return <>{children}</>;
}
