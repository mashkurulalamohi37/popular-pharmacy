import { useState, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { resolveAppRoleForUi } from "@/lib/tenant-role-map";
import { isDefaultPlatformOperatorEmail } from "@/lib/platform-operator";
import { storePermissions, clearStoredPermissions } from "@/hooks/usePermissions";

export type AppRole = "admin" | "pharmacist" | "cashier" | "customer" | "platform_admin";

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

export interface LinkedPharmacySummary {
  id: string;
  name: string;
  company_code: string;
}

interface UseAuthReturn {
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
}

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [membershipStatus, setMembershipStatus] = useState<string | null>(null);
  const [customerPortalPending, setCustomerPortalPending] = useState(false);
  const [linkedPharmacy, setLinkedPharmacy] = useState<LinkedPharmacySummary | null>(null);
  const [organizationInToken, setOrganizationInToken] = useState(false);
  const [isPlatformOperator, setIsPlatformOperator] = useState(false);
  const [allowedMenuKeys, setAllowedMenuKeys] = useState<string[] | null>(null);
  const [menuAccessUnrestricted, setMenuAccessUnrestricted] = useState(true);
  const [tenantRoleName, setTenantRoleName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  const applyAuthPayload = useCallback((data: {
    user?: User | null;
    session?: Session | null;
    profile?: Profile | null;
    role?: string | null;
    tenant_role?: string | null;
    legacy_role?: string | null;
    tenant?: { status?: string } | null;
    customer_id?: string | null;
    membership_status?: string | null;
    customer_portal_pending?: boolean;
    linked_pharmacy?: LinkedPharmacySummary | null;
    organization_in_token?: boolean;
    permissions?: string[];
    is_platform_operator?: boolean;
    allowed_menu_keys?: string[] | null;
    menu_access_unrestricted?: boolean;
    tenant_role_name?: string | null;
  } | null) => {
    if (data?.user) {
      setUser(data.user);
      setSession(data.session ?? null);
      setProfile(data.profile ?? null);
      const tenantStatus = data.tenant?.status ?? null;
      const serverRole = String(data.role || "").toLowerCase().trim();
      const validRoles: AppRole[] = [
        "admin",
        "pharmacist",
        "cashier",
        "customer",
        "platform_admin",
      ];
      setRole(
        validRoles.includes(serverRole as AppRole)
          ? (serverRole as AppRole)
          : resolveAppRoleForUi(
              data.legacy_role ?? data.role,
              data.tenant_role,
              tenantStatus
            )
      );
      setCustomerId(data.customer_id ?? null);
      setMembershipStatus(data.membership_status ?? null);
      setCustomerPortalPending(Boolean(data.customer_portal_pending));
      setLinkedPharmacy(data.linked_pharmacy ?? null);
      setOrganizationInToken(
        Boolean(data.organization_in_token) || apiClient.hasOrganizationInToken()
      );
      setIsPlatformOperator(
        Boolean(data.is_platform_operator) ||
          isDefaultPlatformOperatorEmail(data.user.email)
      );
      if (Array.isArray(data.permissions)) {
        storePermissions(data.permissions);
      }
      if (data.menu_access_unrestricted === true) {
        setMenuAccessUnrestricted(true);
        setAllowedMenuKeys(null);
      } else if (Array.isArray(data.allowed_menu_keys)) {
        setMenuAccessUnrestricted(false);
        setAllowedMenuKeys(data.allowed_menu_keys);
      } else if (data.allowed_menu_keys === null) {
        setMenuAccessUnrestricted(false);
        setAllowedMenuKeys(null);
      }
      setTenantRoleName(
        typeof data.tenant_role_name === "string" ? data.tenant_role_name : null
      );
    } else {
      setUser(null);
      setSession(null);
      setProfile(null);
      setRole(null);
      setCustomerId(null);
      setMembershipStatus(null);
      setCustomerPortalPending(false);
      setLinkedPharmacy(null);
      setOrganizationInToken(false);
      setIsPlatformOperator(false);
      setAllowedMenuKeys(null);
      setMenuAccessUnrestricted(true);
      setTenantRoleName(null);
      clearStoredPermissions();
    }
  }, []);

  const fetchUserData = useCallback(async () => {
    try {
      const { data, error } = await apiClient.getCurrentUser();
      
      if (error || !data) {
        console.error("Error fetching user data:", error);
        return;
      }

      if (data.user) {
        applyAuthPayload(data);
      }
    } catch (error) {
      console.error("Error fetching user data:", error);
    }
  }, []);

  useEffect(() => {
    // Check for existing session
    const checkSession = async () => {
      // Set a timeout to ensure loading doesn't hang forever
      const timeoutId = setTimeout(() => {
        console.warn('Session check timeout - assuming no session');
        applyAuthPayload(null);
        setLoading(false);
      }, 5000); // 5 second timeout

      try {
        const { data, error } = await apiClient.getCurrentUser();
        clearTimeout(timeoutId);
        
        // If server is unavailable, don't show error - just treat as no session
        if (error?.message === 'Server unavailable' || error?.message?.includes('Failed to fetch') || error?.message?.includes('Cannot connect to server')) {
          console.warn('Backend server is not available. Please start the server.');
          applyAuthPayload(null);
          setLoading(false);
          return;
        }
        
        if (!error && data?.user) {
          applyAuthPayload(data);
        } else {
          applyAuthPayload(null);
        }
      } catch (error: any) {
        clearTimeout(timeoutId);
        // Handle network errors gracefully
        if (error?.message?.includes('Server unavailable') || error?.message?.includes('Failed to fetch') || error?.message?.includes('Cannot connect to server')) {
          console.warn('Backend server is not available. Please start the server.');
        } else {
          console.error("Session check error:", error);
        }
        applyAuthPayload(null);
      } finally {
        setLoading(false);
      }
    };

    checkSession();
  }, [applyAuthPayload]);

  const signIn = async (
    email: string,
    password: string,
    remember = true,
    companyCode?: string
  ) => {
    try {
      const { data, error } = await apiClient.signIn(email, password, remember, companyCode);
      if (error) {
        return { error: error as Error, tenant: null };
      }

      // Set user data from signin response
      if (data?.user) {
        applyAuthPayload(data);
      }

      const tenant = (data?.tenant ?? null) as {
        status?: string;
        name?: string;
        feature_flags?: Record<string, unknown>;
      } | null;
      return {
        error: null,
        tenant,
        membershipStatus: (data as { membership_status?: string })?.membership_status ?? null,
        customerPortalPending: Boolean(
          (data as { customer_portal_pending?: boolean })?.customer_portal_pending
        ),
      };
    } catch (error) {
      return { error: error as Error, tenant: null };
    }
  };

  const signUp = async (
    email: string,
    password: string,
    displayName: string,
    remember = true,
    persistSession = true
  ) => {
    try {
      const { data, error } = await apiClient.signUp(
        email,
        password,
        displayName,
        remember,
        persistSession
      );
      
      if (error) {
        return { error: error as Error };
      }

      if (data?.user && persistSession) {
        applyAuthPayload(data);
      }

      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signUpCustomer = async (
    email: string,
    password: string,
    displayName: string,
    phone: string,
    remember = true,
    companyCode?: string
  ) => {
    try {
      const { data, error } = await apiClient.signUpCustomer(
        email,
        password,
        displayName,
        phone,
        remember,
        companyCode
      );
      if (error) {
        return { error: error as Error };
      }
      if (data?.user) {
        applyAuthPayload(data);
      }
      return {
        error: null,
        customerPortalPending: Boolean(
          (data as { customer_portal_pending?: boolean })?.customer_portal_pending
        ),
      };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signOut = async () => {
    queryClient.clear();
    await apiClient.signOut();
    applyAuthPayload(null);
  };

  const hasRole = (requiredRole: AppRole | AppRole[]): boolean => {
    if (!role) return false;

    const required = Array.isArray(requiredRole) ? requiredRole : [requiredRole];

    if (required.includes("platform_admin")) {
      return (
        role === "platform_admin" ||
        isPlatformOperator ||
        isDefaultPlatformOperatorEmail(user?.email)
      );
    }

    // Pharmacy admin — all staff routes, never the customer portal
    if (role === "admin") {
      if (required.includes("customer")) return false;
      return true;
    }

    // Approved organization owners promoted to platform_admin — full pharmacy + super-admin menus
    if (role === "platform_admin") {
      if (required.includes("customer")) return false;
      return true;
    }

    // Customers only access customer-scoped routes
    if (role === "customer") {
      if (Array.isArray(requiredRole)) {
        return requiredRole.includes("customer");
      }
      return requiredRole === "customer";
    }
    
    return required.includes(role);
  };

  return {
    user,
    session,
    profile,
    role,
    customerId,
    membershipStatus,
    customerPortalPending,
    linkedPharmacy,
    organizationInToken,
    loading,
    signIn,
    signUp,
    signUpCustomer,
    signOut,
    hasRole,
    isPlatformOperator:
      isPlatformOperator || isDefaultPlatformOperatorEmail(user?.email),
    allowedMenuKeys,
    menuAccessUnrestricted,
    tenantRoleName,
  };
}
