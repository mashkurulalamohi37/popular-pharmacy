import { createContext, useContext, ReactNode } from "react";
import { useAuth, AppRole, type LinkedPharmacySummary } from "@/hooks/useAuth";

interface User {
  id: string;
  email: string;
}

interface Session {
  access_token: string;
  user: User;
}

interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  phone: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: AppRole | null;
  customerId: string | null;
  membershipStatus: string | null;
  customerPortalPending: boolean;
  linkedPharmacy: LinkedPharmacySummary | null;
  organizationInToken: boolean;
  loading: boolean;
  signIn: (
    email: string,
    password: string,
    remember?: boolean,
    companyCode?: string
  ) => Promise<{
    error: Error | null;
    tenant?: { status?: string; name?: string; feature_flags?: Record<string, unknown> } | null;
    membershipStatus?: string | null;
    customerPortalPending?: boolean;
  }>;
  signUp: (
    email: string,
    password: string,
    displayName: string,
    remember?: boolean,
    persistSession?: boolean
  ) => Promise<{ error: Error | null }>;
  signUpCustomer: (
    email: string,
    password: string,
    displayName: string,
    phone: string,
    remember?: boolean,
    companyCode?: string
  ) => Promise<{ error: Error | null; customerPortalPending?: boolean }>;
  signOut: () => Promise<void>;
  hasRole: (requiredRole: AppRole | AppRole[]) => boolean;
  isPlatformOperator: boolean;
  allowedMenuKeys: string[] | null;
  menuAccessUnrestricted: boolean;
  tenantRoleName: string | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();

  // Ensure we always provide a value, even during initialization
  const contextValue: AuthContextType = {
    user: auth.user,
    session: auth.session,
    profile: auth.profile,
    role: auth.role,
    customerId: auth.customerId,
    membershipStatus: auth.membershipStatus,
    customerPortalPending: auth.customerPortalPending,
    linkedPharmacy: auth.linkedPharmacy,
    organizationInToken: auth.organizationInToken,
    loading: auth.loading,
    signIn: auth.signIn,
    signUp: auth.signUp,
    signUpCustomer: auth.signUpCustomer,
    signOut: auth.signOut,
    hasRole: auth.hasRole,
    isPlatformOperator: auth.isPlatformOperator,
    allowedMenuKeys: auth.allowedMenuKeys,
    menuAccessUnrestricted: auth.menuAccessUnrestricted,
    tenantRoleName: auth.tenantRoleName,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    // In development, provide a helpful error message
    if (import.meta.env.DEV) {
      console.error("useAuthContext must be used within an AuthProvider. Make sure AuthProvider wraps your component tree.");
    }
    throw new Error("useAuthContext must be used within an AuthProvider");
  }
  return context;
}
