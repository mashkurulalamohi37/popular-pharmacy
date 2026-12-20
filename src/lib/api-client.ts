const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export interface SubscriptionPlanRow {
  code: string;
  name: string;
  max_users: number;
  max_locations: number;
  price_monthly: number;
  features?: Record<string, unknown>;
  is_active?: boolean;
}

export interface SaasAdminUserRow {
  user_id: string;
  email: string;
  display_name: string | null;
  phone: string | null;
  memberships: Array<{
    tenant_id: string;
    tenant_name: string;
    company_code: string;
    member_role: string;
    status: string;
  }>;
}

export interface PlatformNotificationRow {
  id: string;
  tenant_id: string;
  tenant_name?: string;
  company_code?: string;
  title: string;
  message: string;
  severity: string;
  is_read: boolean;
  created_at: string;
}

export interface TenantBillingSubscriptionResponse {
  tenant: Record<string, unknown>;
  plan: SubscriptionPlanRow | null;
  subscription_summary: {
    plan_code: string;
    days_remaining: number | null;
    valid_until: string | null;
    is_trial: boolean;
    status: string;
  };
  subscription_invoices?: Array<{
    id: string;
    invoice_number: string;
    amount: number;
    currency: string;
    status: string;
    due_date?: string;
    issued_at: string;
    paid_at?: string;
    notes?: string;
  }>;
  pending_payments?: Array<{
    id: string;
    plan_code: string;
    plan_name?: string;
    amount: number;
    currency: string;
    invoice_number?: string;
    created_at: string;
  }>;
  pending_payments_total?: number;
  subscription_orders: Array<{
    id: string;
    plan_code: string;
    plan_name?: string;
    amount: number;
    currency: string;
    period_months: number;
    valid_from: string;
    valid_until: string;
    payment_method?: string;
    reference_no?: string;
    notes?: string;
    created_at: string;
  }>;
  usage: { users: number; locations: number };
}

export interface TenantNotificationsResponse {
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    severity: string;
    is_read: boolean;
    created_at: string;
  }>;
  unread_count: number;
}

class ApiError extends Error {
  constructor(public message: string, public status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

const ACTIVE_TENANT_KEY = 'active_tenant_id';

class ApiClient {
  private baseUrl: string;
  private token: string | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
    // Prefer a remembered session, fall back to the current tab session
    this.token = localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token');
  }

  setActiveTenantId(tenantId: string | null) {
    if (tenantId) {
      localStorage.setItem(ACTIVE_TENANT_KEY, tenantId);
    } else {
      localStorage.removeItem(ACTIVE_TENANT_KEY);
    }
  }

  getActiveTenantId(): string | null {
    return localStorage.getItem(ACTIVE_TENANT_KEY);
  }

  /** Decode JWT payload (no verification — client hint only). */
  parseJwtPayload(): { tenantId?: string; membershipId?: string } | null {
    const raw = this.token;
    if (!raw) return null;
    try {
      const parts = raw.split(".");
      if (parts.length < 2) return null;
      const json = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
      const payload = JSON.parse(json) as {
        tenantId?: string;
        membershipId?: string;
      };
      return payload;
    } catch {
      return null;
    }
  }

  /** True when the session includes organization context required for pharmacy APIs. */
  hasOrganizationInToken(): boolean {
    const payload = this.parseJwtPayload();
    return Boolean(payload?.tenantId && payload?.membershipId);
  }

  setToken(token: string | null, remember = true) {
    this.token = token;
    if (token) {
      if (remember) {
        localStorage.setItem('auth_token', token);
        sessionStorage.removeItem('auth_token');
      } else {
        sessionStorage.setItem('auth_token', token);
        localStorage.removeItem('auth_token');
      }
    } else {
      localStorage.removeItem('auth_token');
      sessionStorage.removeItem('auth_token');
    }
  }

  /** User-facing hint when fetch fails (wrong VITE_API_URL, API down, or preview without proxy). */
  private connectionHelpMessage(): string {
    const base = this.baseUrl || '/api';
    if (base === '/api' || base.endsWith('/api')) {
      return (
        'Cannot reach the API. Start the Express backend (cd server && npm run dev, default port 13002). ' +
        'Stop Docker mediflow-backend if port 13001/13002 is in use. With Vite dev, keep VITE_API_URL=/api ' +
        'and set VITE_API_PROXY_TARGET=http://127.0.0.1:13002 in .env.local.'
      );
    }
    return `Cannot reach the API at ${base}. Check that the server is running and CORS allows this origin.`;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    // Prefer latest token from storage so GET /sales works after login / refresh (singleton client)
    const bearer =
      localStorage.getItem('auth_token') ||
      sessionStorage.getItem('auth_token') ||
      this.token;
    if (bearer) {
      this.token = bearer;
      headers['Authorization'] = `Bearer ${bearer}`;
    }

    try {
      // Only log API requests in development, and not for auth/me to reduce spam
      if (import.meta.env.DEV && !url.includes('/auth/me')) {
        console.log('API Request:', url, options.method || 'GET');
      }
      
      // Create an AbortController for timeout
      const controller = new AbortController();
      const method = (options.method || 'GET').toUpperCase();
      const isStockWrite =
        endpoint.includes('/stock/') &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
      const timeoutMs =
        isStockWrite
          ? 120000
          : endpoint.includes('/sales') && !endpoint.includes('/sales/lookup')
            ? 30000
            : endpoint.includes('/stock/')
              ? 30000
              : endpoint.includes('/auth/')
                ? 15000
                : 5000;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      
      let response: Response;
      try {
        response = await fetch(url, {
          ...options,
          headers,
          credentials: 'include', // Include credentials for CORS
          mode: 'cors', // Explicitly set CORS mode
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
      } catch (fetchError) {
        clearTimeout(timeoutId);
        throw fetchError;
      }

      if (!response.ok) {
        const bodyText = await response.text();
        let parsed: { error?: string; message?: string } = {};
        if (bodyText) {
          try {
            parsed = JSON.parse(bodyText) as { error?: string; message?: string };
          } catch {
            /* non-JSON body (proxy/HTML/plain text) — see message below */
          }
        }
        const fallback =
          (bodyText && bodyText.trim().slice(0, 800)) || response.statusText || 'Request failed';
        const message =
          (typeof parsed.error === 'string' && parsed.error) ||
          (typeof parsed.message === 'string' && parsed.message) ||
          fallback;

        // Don't log 401/403 errors for /auth/me as they're expected when token is expired/invalid
        if ((response.status === 401 || response.status === 403) && url.includes('/auth/me')) {
          // Silent handling - token expired/invalid, will be cleared
        } else {
          console.error('API Error:', response.status, message, url);
        }

        // Handle rate limiting (429) with a clearer message
        if (response.status === 429) {
          throw new ApiError('Too many login attempts. Please wait a few minutes and try again.', response.status);
        }

        throw new ApiError(message, response.status);
      }

      return await response.json();
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      
      // Handle AbortError (timeout)
      if (error instanceof Error && error.name === 'AbortError') {
        const stockTimeout =
          endpoint.includes('/stock/') &&
          ['POST', 'PUT', 'PATCH', 'DELETE'].includes(
            (options.method || 'GET').toUpperCase()
          );
        if (stockTimeout) {
          throw new ApiError(
            'Stock operation timed out. Refresh the list — if the document is still pending, check the server console and try again.',
            0
          );
        }
        if (!(window as any).__serverDownLogged) {
          console.warn('⚠️ Request timeout - Backend server may not be running.');
          console.warn('📋 To start the server, run:');
          console.warn('   cd server');
          console.warn('   npm run dev');
          (window as any).__serverDownLogged = true;
        }
        throw new ApiError(this.connectionHelpMessage(), 0);
      }
      
      // Handle network errors (server down, CORS, etc.)
      const errorMessage = error instanceof Error ? error.message : 'Network error';
      
      // Check if it's a network/fetch error - don't spam console for server being down
      const isNetworkError = errorMessage.includes('Failed to fetch') || 
                            errorMessage.includes('NetworkError') || 
                            errorMessage.includes('Network request failed') || 
                            errorMessage.includes('ERR_CONNECTION_REFUSED') || 
                            errorMessage.includes('ERR_INTERNET_DISCONNECTED') ||
                            errorMessage.includes('AbortError');
      
      if (isNetworkError) {
        // Only log once, not for every request
        if (!(window as any).__serverDownLogged) {
          console.warn('⚠️ Backend server is not running.');
          console.warn('📋 To start the server, run:');
          console.warn('   cd server');
          console.warn('   npm run dev');
          (window as any).__serverDownLogged = true;
        }
        throw new ApiError(this.connectionHelpMessage(), 0);
      }
      
      console.error('API Network Error:', errorMessage, url);
      throw new ApiError(errorMessage);
    }
  }

  // Auth methods
  async resolveTenantBranding(companyCode: string) {
    return this.request<{
      tenant_id: string;
      name: string;
      company_code: string;
      logo_url: string | null;
      theme_primary: string;
    }>(`/public/tenant-branding?code=${encodeURIComponent(companyCode)}`);
  }

  async signIn(
    email: string,
    password: string,
    remember = true,
    companyCode?: string
  ) {
    try {
      const data = await this.request<{
        user: { id: string; email: string };
        profile: any;
        role: string;
        token: string;
        session: { access_token: string; user: any };
      }>('/auth/signin', {
        method: 'POST',
        body: JSON.stringify({ email, password, companyCode }),
      });
      
      this.setToken(data.token, remember);
      const tenant = (data as { tenant?: { id: string } }).tenant;
      if (tenant?.id) this.setActiveTenantId(tenant.id);
      return {
        data: {
          user: data.user,
          session: data.session,
          profile: data.profile,
          role: data.role,
          legacy_role: (data as { legacy_role?: string }).legacy_role ?? data.role,
          tenant_role: (data as { tenant_role?: string | null }).tenant_role ?? null,
          customer_id: (data as { customer_id?: string }).customer_id ?? null,
          tenant: (data as { tenant?: unknown }).tenant ?? null,
          tenants: (data as { tenants?: unknown[] }).tenants ?? [],
          membership_status: (data as { membership_status?: string }).membership_status ?? null,
          customer_portal_pending: Boolean(
            (data as { customer_portal_pending?: boolean }).customer_portal_pending
          ),
          linked_pharmacy: (data as { linked_pharmacy?: unknown }).linked_pharmacy ?? null,
          permissions: (data as { permissions?: string[] }).permissions ?? [],
        },
        error: null,
      };
    } catch (error: any) {
      // Return error in expected format
      return {
        data: { user: null, session: null, profile: null, role: null, customer_id: null, tenant: null, tenants: [] },
        error: error instanceof Error ? error : new Error(error?.message || 'Sign in failed')
      };
    }
  }

  async signUp(
    email: string,
    password: string,
    displayName: string,
    remember = true,
    persistSession = true
  ) {
    try {
      const data = await this.request<{
        user: { id: string; email: string };
        profile: any;
        role: string;
        token: string;
        session: { access_token: string; user: any };
      }>('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, displayName }),
      });

      if (persistSession) {
        this.setToken(data.token, remember);
      }
      return {
        data: {
          user: data.user,
          session: data.session,
          profile: data.profile,
          role: data.role,
          customer_id: (data as { customer_id?: string }).customer_id ?? null,
        },
        error: null,
      };
    } catch (error: any) {
      // Return error in expected format
      return { 
        data: { user: null, session: null, profile: null, role: null, customer_id: null }, 
        error: error instanceof Error ? error : new Error(error?.message || 'Sign up failed')
      };
    }
  }

  async signUpCustomer(
    email: string,
    password: string,
    displayName: string,
    phone: string,
    remember = true,
    companyCode?: string
  ) {
    try {
      const data = await this.request<{
        user: { id: string; email: string };
        profile: unknown;
        role: string;
        customer_id: string;
        customer_portal_pending?: boolean;
        token: string;
        session: { access_token: string; user: unknown };
      }>('/auth/customer/signup', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          displayName,
          phone,
          companyCode: companyCode?.trim() || undefined,
        }),
      });
      this.setToken(data.token, remember);
      return {
        data: {
          user: data.user,
          session: data.session,
          profile: data.profile,
          role: data.role,
          customer_id: data.customer_id,
          customer_portal_pending: data.customer_portal_pending,
        },
        error: null,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Customer sign up failed';
      return {
        data: { user: null, session: null, profile: null, role: null, customer_id: null },
        error: new Error(message),
      };
    }
  }

  async signOut() {
    this.setToken(null);
    this.setActiveTenantId(null);
    return Promise.resolve();
  }

  /** Link signed-in account to a pharmacy (owner approval required). */
  async joinWorkspace(companyCode: string, accountType: "staff" | "customer") {
    return this.request<{
      success: boolean;
      pending_owner_approval: boolean;
      already_pending?: boolean;
    }>("/auth/join-workspace", {
      method: "POST",
      body: JSON.stringify({ companyCode: companyCode.trim(), accountType }),
    });
  }

  async getPendingAccessApprovals() {
    return this.get<{
      staff: Array<Record<string, unknown>>;
      customers: Array<Record<string, unknown>>;
    }>("/users/pending-approvals");
  }

  async approveStaffAccess(
    membershipId: string,
    role: string,
    tenantRoleId?: string | null
  ) {
    return this.post<{ success: boolean }>(
      `/users/pending-approvals/staff/${membershipId}/approve`,
      { role, tenant_role_id: tenantRoleId ?? undefined }
    );
  }

  async getTenantRoles() {
    return this.get<
      Array<{
        id: string;
        name: string;
        slug: string;
        description: string | null;
        is_system: boolean;
        is_full_access: boolean;
        legacy_app_role: string | null;
        menu_keys?: string[];
        member_count?: number;
      }>
    >("/tenant-roles");
  }

  async createTenantRole(payload: {
    name: string;
    description?: string;
    menu_keys?: string[];
  }) {
    return this.post<Record<string, unknown>>("/tenant-roles", payload);
  }

  async updateTenantRole(
    roleId: string,
    payload: { name?: string; description?: string }
  ) {
    return this.patch<Record<string, unknown>>(`/tenant-roles/${roleId}`, payload);
  }

  async deleteTenantRole(roleId: string) {
    return this.delete<{ success: boolean }>(`/tenant-roles/${roleId}`);
  }

  async setTenantRoleMenus(roleId: string, menuKeys: string[]) {
    return this.put<Record<string, unknown>>(`/tenant-roles/${roleId}/menus`, {
      menu_keys: menuKeys,
    });
  }

  async assignUserTenantRole(userId: string, tenantRoleId: string | null) {
    return this.patch<{ success: boolean }>(
      `/tenant-roles/users/${userId}/assign`,
      { tenant_role_id: tenantRoleId }
    );
  }

  async rejectStaffAccess(membershipId: string) {
    return this.post<{ success: boolean }>(
      `/users/pending-approvals/staff/${membershipId}/reject`,
      {}
    );
  }

  async approveCustomerPortalAccess(customerId: string) {
    return this.post<{ success: boolean }>(
      `/users/pending-approvals/customers/${customerId}/approve`,
      {}
    );
  }

  async rejectCustomerPortalAccess(customerId: string) {
    return this.post<{ success: boolean }>(
      `/users/pending-approvals/customers/${customerId}/reject`,
      {}
    );
  }

  async getSubscriptionPlans() {
    return this.request<Array<{
      code: string;
      name: string;
      max_users: number;
      max_locations: number;
      price_monthly: number;
    }>>('/tenants/plans');
  }

  async registerOrganization(
    payload: {
      organizationName: string;
      slug?: string;
      email: string;
      password: string;
      displayName?: string;
      logo_url?: string | null;
      phone?: string;
      address?: string;
    },
    options?: { persistSession?: boolean }
  ) {
    const data = await this.request<{
      user: { id: string; email: string };
      profile: unknown;
      role: string;
      tenant: { id: string; company_code?: string; name?: string };
      token: string;
      session: { access_token: string; user: unknown };
    }>('/tenants/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (options?.persistSession !== false) {
      this.setToken(data.token, true);
      if (data.tenant?.id) this.setActiveTenantId(data.tenant.id);
    }
    return data;
  }

  async getMyTenants() {
    return this.request<Array<{
      id: string;
      name: string;
      slug: string;
      plan_code: string;
      member_role: string;
      is_default: boolean;
    }>>('/tenants/mine');
  }

  async getCurrentTenant() {
    return this.request<{
      tenant: { id: string; name: string; slug: string; plan_code: string; status: string };
      plan: { code: string; name: string; max_users: number; max_locations: number } | null;
      usage: { users: number; locations: number };
      member_role: string;
    }>('/tenants/current');
  }

  async switchTenant(tenantId: string) {
    const data = await this.request<{
      tenant: { id: string; name: string };
      token: string;
      tenants: unknown[];
    }>('/tenants/switch', {
      method: 'POST',
      body: JSON.stringify({ tenantId }),
    });
    this.setToken(data.token, true);
    if (data.tenant?.id) this.setActiveTenantId(data.tenant.id);
    return data;
  }

  async requestTenantPlan(planCode: string) {
    return this.request<{ tenant: unknown; message: string }>('/tenants/current/request-plan', {
      method: 'POST',
      body: JSON.stringify({ plan_code: planCode }),
    });
  }

  async updateCurrentTenant(body: {
    name?: string;
    billing_email?: string;
    logo_url?: string | null;
    contact_person?: string;
    phone?: string;
    email?: string;
    address?: string;
    pharmacy?: Record<string, unknown>;
    notifications?: Record<string, unknown>;
    security?: Record<string, unknown>;
    hospital?: Record<string, unknown>;
    receipt?: Record<string, unknown>;
  }) {
    return this.request<{ tenant: unknown }>('/tenants/current', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async getPlatformTenants() {
    return this.request<unknown[]>('/tenants/platform/all');
  }

  async getSaasAdminDashboard() {
    return this.request<{
      active_tenants: number;
      suspended_tenants: number;
      active_employees: number;
      trial_tenants: number;
      pending_approval_tenants?: number;
    }>('/saas-admin/dashboard');
  }

  async seedDefaultUoms() {
    return this.post<{
      success: boolean;
      message: string;
      inserted: number;
      skipped: number;
      total: number;
    }>("/inventory/uom/seed-defaults", {});
  }

  async getMiscCategories() {
    return this.get<Array<{ id: string; name: string }>>("/inventory/misc-categories");
  }

  async getPharmacyDashboard(params?: { period?: string; startDate?: string; endDate?: string; branch?: string; outletId?: string }) {
    const q = new URLSearchParams();
    if (params?.period) q.set("period", params.period);
    if (params?.startDate) q.set("startDate", params.startDate);
    if (params?.endDate) q.set("endDate", params.endDate);
    if (params?.branch) q.set("branch", params.branch);
    if (params?.outletId) q.set("outletId", params.outletId);
    const queryString = q.toString() ? `?${q.toString()}` : "";

    return this.get<{
      today_sales_total: number;
      today_sales_count: number;
      yesterday_sales_total: number;
      sales_change_percent: number | null;
      total_medicines: number;
      medicines_added_this_week: number;
      expiring_soon_count: number;
      expiring_critical_count: number;
      active_patients: number;
      patients_added_this_month: number;
      pending_prescriptions: number;
      low_stock_count: number;
      expiry_buckets: Array<{ name: string; value: number }>;
      recent_sales: Array<{
        id: string;
        invoice_number: string;
        customer_name: string | null;
        item_count: number;
        grand_total: number;
        payment_method: string;
        created_at: string;
      }>;
      alert_summary: Array<{
        id: string;
        type: "expiry" | "lowStock" | "pending";
        title: string;
        description: string;
        urgency: "critical" | "warning" | "info";
        time: string;
      }>;
      period?: string;
      startDate?: string;
      endDate?: string;
      eghealth_kpis?: {
        invoice_count: number;
        invoice_change_pct: number | null;
        gross_sales: number;
        gross_sales_change_pct: number | null;
        discount_amount: number;
        discount_change_pct: number | null;
        net_sales: number;
        net_sales_change_pct: number | null;
        profit_amount: number;
        profit_change_pct: number | null;
        stock_item_qty: number;
        stock_item_count: number;
        slow_item_count: number;
        non_moving_item_count: number;
      };
      daily_sales_trend?: Array<{
        date: string;
        gross_sales: number;
        net_sales: number;
        invoices: number;
      }>;
      top_medicines?: Array<{
        name: string;
        generic: string;
        quantity: number;
        sales: number;
      }>;
      purchase_statement_supplier?: Array<{
        supplier: string;
        amount: number;
        badge?: string;
        status?: 'up' | 'down' | 'new' | 'dropped';
      }>;
      supplier_wise_sales_top10?: Array<{
        supplier: string;
        spend: number;
        color: string;
        percentage?: number;
      }>;
      sales_by_month?: Array<{
        month: string;
        sales: number;
        target?: number;
      }>;
      sales_by_store?: Array<{
        store: string;
        percentage: number;
        amount: number;
      }>;
    }>(`/dashboard${queryString}`);
  }

  async approveSaasTenant(tenantId: string) {
    return this.request<{ tenant: unknown }>(`/saas-admin/tenants/${tenantId}/approve`, {
      method: 'POST',
    });
  }

  async getPublicSubscriptionPlans() {
    return this.request<SubscriptionPlanRow[]>('/tenants/plans');
  }

  async transferOrganizationOwner(userId: string) {
    return this.request('/tenants/current/transfer-owner', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  }

  async getSaasAdminTenants() {
    return this.request<unknown[]>('/saas-admin/tenants');
  }

  async createSaasTenant(body: Record<string, unknown>) {
    return this.request<{ tenant: unknown; company_code: string }>('/saas-admin/tenants', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async updateSaasTenant(tenantId: string, body: Record<string, unknown>) {
    return this.request(`/saas-admin/tenants/${tenantId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async getSaasTenantEmployees(tenantId: string) {
    return this.request<unknown[]>(`/saas-admin/tenants/${tenantId}/employees`);
  }

  async getSaasAdminPlans() {
    return this.request<SubscriptionPlanRow[]>('/saas-admin/plans');
  }

  async createSaasPlan(body: Record<string, unknown>) {
    return this.request<SubscriptionPlanRow>('/saas-admin/plans', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async updateSaasPlan(code: string, body: Record<string, unknown>) {
    return this.request<SubscriptionPlanRow>(`/saas-admin/plans/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async deleteSaasPlan(code: string) {
    return this.request<{ deleted?: boolean; deactivated?: boolean }>(
      `/saas-admin/plans/${encodeURIComponent(code)}`,
      { method: 'DELETE' }
    );
  }

  async setSaasUserMembershipStatus(
    userId: string,
    body: { status: 'active' | 'suspended'; tenant_id?: string }
  ) {
    return this.request(`/saas-admin/users/${userId}/membership-status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async getSaasAdminUsers(params?: { search?: string; limit?: number }) {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.limit) q.set('limit', String(params.limit));
    const suffix = q.toString() ? `?${q}` : '';
    return this.request<SaasAdminUserRow[]>(`/saas-admin/users${suffix}`);
  }

  async allocateSaasTenantPlan(
    tenantId: string,
    body: {
      plan_code: string;
      period_months?: number;
      amount?: number;
      currency?: string;
      payment_method?: string;
      reference_no?: string;
      notes?: string;
      valid_until?: string;
    }
  ) {
    return this.request<{ tenant: unknown; order: unknown }>(
      `/saas-admin/tenants/${tenantId}/allocate-plan`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  }

  async getSaasAdminNotifications(params?: { tenant_id?: string; limit?: number }) {
    const q = new URLSearchParams();
    if (params?.tenant_id) q.set('tenant_id', params.tenant_id);
    if (params?.limit) q.set('limit', String(params.limit));
    const suffix = q.toString() ? `?${q}` : '';
    return this.request<PlatformNotificationRow[]>(`/saas-admin/notifications${suffix}`);
  }

  async sendSaasAdminNotification(body: {
    title: string;
    message: string;
    severity?: string;
    tenant_id?: string;
    tenant_ids?: string[];
    broadcast_all?: boolean;
  }) {
    return this.request<{ count: number }>('/saas-admin/notifications', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async getTenantBillingSubscription() {
    return this.request<TenantBillingSubscriptionResponse>('/billing/subscription');
  }

  async getTenantPlatformNotifications(params?: { unread?: boolean }) {
    const q = new URLSearchParams();
    if (params?.unread) q.set('unread', 'true');
    const suffix = q.toString() ? `?${q}` : '';
    return this.request<TenantNotificationsResponse>(`/tenant-notifications${suffix}`);
  }

  async markTenantNotificationRead(id: string) {
    return this.request(`/tenant-notifications/${id}/read`, { method: 'PATCH' });
  }

  async markAllTenantNotificationsRead() {
    return this.request('/tenant-notifications/read-all', { method: 'POST' });
  }

  async updatePlatformTenantStatus(tenantId: string, status: string) {
    return this.request(`/tenants/platform/${tenantId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async updatePlatformTenantPlan(tenantId: string, plan_code: string) {
    return this.request(`/tenants/platform/${tenantId}/plan`, {
      method: 'PATCH',
      body: JSON.stringify({ plan_code }),
    });
  }

  async checkTenantSlugAvailable(slug: string) {
    return this.request<{ slug: string; available: boolean }>(
      `/tenants/slug-available/${encodeURIComponent(slug)}`
    );
  }

  /** Keep in-memory token aligned with storage (e.g. after refresh or remember-me session). */
  private refreshTokenFromStorage() {
    this.token = localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token');
  }

  async getCurrentUser() {
    try {
      this.refreshTokenFromStorage();
      if (!this.token) {
        return { data: { user: null, session: null, profile: null, role: null, customer_id: null }, error: null };
      }

      const data = await this.request<{
        user: { id: string; email: string };
        profile: unknown;
        role: string;
        legacy_role?: string | null;
        tenant_role?: string | null;
        customer_id?: string | null;
        tenant?: { id: string; status?: string } | null;
        tenants?: { id: string }[];
        is_platform_operator?: boolean;
        membership_status?: string | null;
        customer_portal_pending?: boolean;
        linked_pharmacy?: { id: string; name: string; company_code: string } | null;
        permissions?: string[];
      }>('/auth/me');
      if (data.tenant?.id) {
        this.setActiveTenantId(data.tenant.id);
      }
      return { 
        data: { 
          user: data.user, 
          session: { 
            access_token: this.token || '', 
            user: data.user 
          },
          profile: data.profile || null,
          role: data.role || null,
          legacy_role: data.legacy_role ?? data.role ?? null,
          tenant_role: data.tenant_role ?? null,
          customer_id: data.customer_id ?? null,
          tenant: data.tenant ?? null,
          tenants: data.tenants ?? [],
          membership_status: data.membership_status ?? null,
          customer_portal_pending: data.customer_portal_pending ?? false,
          linked_pharmacy: data.linked_pharmacy ?? null,
          organization_in_token:
            data.organization_in_token ?? this.hasOrganizationInToken(),
          permissions: data.permissions ?? [],
        }, 
        error: null 
      };
    } catch (error: any) {
      // Handle network errors gracefully (server not running, CORS, etc.)
      if (error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
        console.warn('Server appears to be unavailable:', error.message);
        return { data: { user: null, session: null, profile: null, role: null }, error: { message: 'Server unavailable' } };
      }
      // Handle auth errors (401, 403) - user not authenticated or token expired
      if (error.status === 401 || error.status === 403) {
        // Clear invalid/expired token silently
        this.setToken(null);
        // Return no error - just treat as no session
        return { data: { user: null, session: null, profile: null, role: null }, error: null };
      }
      return { data: { user: null, session: null, profile: null, role: null }, error };
    }
  }

  // Database query methods (Supabase-like interface)
  from(table: string) {
    return {
      select: (columns = '*') => ({
        eq: (column: string, value: any) => ({
          single: async () => {
            // For single item queries, we'll need specific endpoints
            // This is a simplified version
            const data = await this.request<any[]>(`/${table}?${column}=${value}`);
            return { data: data[0] || null, error: null };
          },
          then: async (callback: (result: any) => any) => {
            const params = new URLSearchParams({ [column]: value });
            const data = await this.request<any[]>(`/${table}?${params}`);
            return callback({ data, error: null });
          }
        }),
        then: async (callback: (result: any) => any) => {
          const data = await this.request<any[]>(`/${table}`);
          return callback({ data, error: null });
        }
      }),
      insert: (values: any) => ({
        select: (columns = '*') => ({
          single: async () => {
            const data = await this.request<any>(`/${table}`, {
              method: 'POST',
              body: JSON.stringify(Array.isArray(values) ? values[0] : values),
            });
            return { data, error: null };
          }
        })
      }),
      update: (values: any) => ({
        eq: (column: string, value: any) => ({
          then: async (callback: (result: any) => any) => {
            const data = await this.request<any>(`/${table}?${column}=${value}`, {
              method: 'PATCH',
              body: JSON.stringify(values),
            });
            return callback({ data, error: null });
          }
        })
      }),
      delete: () => ({
        eq: (column: string, value: any) => ({
          then: async (callback: (result: any) => any) => {
            await this.request(`/${table}?${column}=${value}`, {
              method: 'DELETE',
            });
            return callback({ data: null, error: null });
          }
        })
      })
    };
  }

  // Direct API methods
  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint);
  }

  async post<T>(endpoint: string, body: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async patch<T>(endpoint: string, body: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async put<T>(endpoint: string, body: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  async delete<T>(endpoint: string): Promise<T> {
    console.log('🔴 ApiClient.delete called with endpoint:', endpoint);
    try {
      const result = await this.request<T>(endpoint, {
        method: 'DELETE',
      });
      console.log('🔴 ApiClient.delete success:', result);
      return result;
    } catch (error) {
      console.error('🔴 ApiClient.delete error:', error);
      throw error;
    }
  }

  // Accounts methods
  async getCustomerAccounts() {
    return this.get<any[]>('/accounts/customers');
  }

  async getCustomerLedger(customerId: string) {
    return this.get<any>(`/accounts/customers/${customerId}/ledger`);
  }

  async getCustomerAdvanceSummary() {
    return this.get<
      Array<{
        customer_id: string;
        customer_name: string;
        customer_phone?: string;
        customer_email?: string;
        advance_balance: number;
        receivable_due?: number;
      }>
    >('/accounts/customer-advance-summary');
  }

  async getCustomerAdvanceHistory(customerId: string) {
    return this.get<{
      deposits: Array<{
        id: string;
        date?: string;
        created_at: string;
        amount: number;
        description?: string;
      }>;
      applications: Array<{
        id: string;
        sale_id: string;
        invoice_number?: string;
        created_at: string;
        amount: number;
        description?: string;
      }>;
    }>(`/accounts/customers/${encodeURIComponent(customerId)}/advance-history`);
  }

  async getCustomerAdvanceBalance(customerId: string) {
    return this.get<{ advance_balance: number }>(
      `/accounts/customers/${encodeURIComponent(customerId)}/advance-balance`
    );
  }

  async postCustomerAdvanceDeposit(data: { customer_id: string; amount: number; notes?: string }) {
    return this.post<{
      ok: boolean;
      customer_id: string;
      amount: number;
      advance_applied_to_sales?: number;
    }>('/accounts/customer-advance', data);
  }

  async postSupplierOpeningDue(data: { supplier_id: string; amount: number; notes?: string }) {
    return this.post<{ ok: boolean }>('/accounts/supplier-opening-due', data);
  }

  async recordCustomerPayment(data: {
    customer_id: string;
    amount: number;
    reference_id?: string;
    notes?: string;
    sale_id?: string;
  }) {
    return this.post<any>('/accounts/customer-payments', data);
  }

  async getSupplierAccounts() {
    return this.get<any[]>('/accounts/suppliers');
  }

  async getSupplierOutstandingDue(supplierId: string) {
    return this.get<{ total_due: number }>(`/accounts/suppliers/${supplierId}/outstanding-due`);
  }

  async getSupplierLedger(supplierId: string) {
    return this.get<any[]>(`/accounts/suppliers/${supplierId}/ledger`);
  }

  async recordSupplierPayment(data: {
    supplier_id: string;
    amount: number;
    reference_id?: string;
    notes?: string;
    purchase_order_id?: string;
  }) {
    return this.post<any>('/accounts/supplier-payments', data);
  }

  async getAccountsSummary(fromDate?: string, toDate?: string) {
    const params = new URLSearchParams();
    if (fromDate) params.append('from_date', fromDate);
    if (toDate) params.append('to_date', toDate);
    return this.get<any>(`/accounts/summary?${params.toString()}`);
  }

  async getAccountTransactions(filters?: {
    from_date?: string;
    to_date?: string;
    transaction_type?: string;
    limit?: number;
    offset?: number;
  }) {
    const params = new URLSearchParams();
    if (filters?.from_date) params.append('from_date', filters.from_date);
    if (filters?.to_date) params.append('to_date', filters.to_date);
    if (filters?.transaction_type) params.append('transaction_type', filters.transaction_type);
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get<any[]>(`/accounts/transactions?${params.toString()}`);
  }

  async recordPayment(data: {
    customer_id: string;
    amount: number;
    payment_method?: string;
    payment_date?: string;
    description?: string;
    reference_number?: string;
    invoice_ids?: string[];
  }) {
    return this.post<any>('/accounts/customer-payments', data);
  }

  async recordExpense(data: {
    amount: number;
    category: string;
    description?: string;
    payment_method?: string;
    date?: string;
  }) {
    return this.post<any>('/accounts/expenses', data);
  }

  async recordCashAdjustment(data: {
    adjustment_type: 'deposit' | 'withdrawal';
    amount: number;
    description?: string;
    date?: string;
  }) {
    return this.post<any>('/accounts/cash-adjustments', data);
  }

  async getProfitLoss(fromDate: string, toDate: string) {
    return this.get<any>(`/accounts/profit-loss?from_date=${fromDate}&to_date=${toDate}`);
  }

  async getCustomerDues() {
    return this.get<any[]>('/accounts/customer-dues');
  }

  async getCustomerOutstandingSalesDue(customerId: string) {
    return this.get<{ total_due: number }>(
      `/accounts/customers/${encodeURIComponent(customerId)}/outstanding-sales-due`
    );
  }

  // Customer methods
  async getCustomers(search?: string) {
    const params = new URLSearchParams();
    if (search) params.append('q', search);
    return this.get<any[]>(`/customers?${params.toString()}`);
  }

  // Product/Medicine methods
  /** Master / misc screens — may include pending (unapproved) medicines. */
  async getProducts(search?: string) {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    return this.get<any[]>(`/inventory/medicines?${params.toString()}`);
  }

  /** Stock entry screens (returns, transfers, opening stock search) — approved catalog only. */
  async getApprovedMedicines(search?: string) {
    const params = new URLSearchParams({ active_only: 'true', approved_only: 'true' });
    if (search?.trim()) params.set('search', search.trim());
    return this.get<any[]>(`/inventory/medicines?${params.toString()}`);
  }

  deleteMedicine(id: string) {
    console.log('🔴 deleteMedicine called with ID:', id);
    console.log('🔴 ID type:', typeof id);
    console.log('🔴 ID length:', id?.length);
    const endpoint = `/inventory/medicines/${id}`;
    console.log('🔴 Full endpoint:', endpoint);
    console.log('🔴 Full URL will be:', `${this.baseUrl}${endpoint}`);
    return this.delete<{ message: string }>(endpoint);
  }

  // Supplier methods
  async getSuppliers(search?: string) {
    const params = new URLSearchParams();
    if (search) params.append('q', search);
    return this.get<any[]>(`/purchasing/suppliers?${params.toString()}`);
  }

  // Sales methods
  async getSales(filters?: {
    customer_id?: string;
    from_date?: string;
    to_date?: string;
    payment_method?: string;
    /** Invoice number, customer name, or phone (server ILIKE) */
    q?: string;
    /** Max rows (server caps at 500) */
    limit?: number;
  }) {
    const params = new URLSearchParams();
    if (filters?.customer_id) params.append('customer_id', filters.customer_id);
    if (filters?.from_date) params.append('dateFrom', filters.from_date);
    if (filters?.to_date) params.append('dateTo', filters.to_date);
    if (filters?.payment_method) params.append('payment_method', filters.payment_method);
    if (filters?.q?.trim()) params.append('q', filters.q.trim());
    if (filters?.limit != null && filters.limit > 0) params.append('limit', String(filters.limit));
    const raw = await this.get<any>(`/sales?${params.toString()}`);
    if (Array.isArray(raw)) return raw;
    if (raw?.data && Array.isArray(raw.data)) return raw.data;
    if (raw?.sales && Array.isArray(raw.sales)) return raw.sales;
    return [];
  }

  async updateSaleTags(saleId: string, tags: string[]) {
    return this.patch<{ success: boolean; tags: string[] }>(`/sales/${saleId}/tags`, { tags });
  }

  /** Load one POS sale by invoice number — sales return lines */
  async getSaleByInvoice(invoiceNumber: string) {
    const q = encodeURIComponent(invoiceNumber.trim());
    return this.get<any>(`/sales/lookup?invoice=${q}`);
  }

  // Stock Operations - Transfer In
  async getTransferIns() {
    return this.get<any[]>('/stock/transfer-ins');
  }

  async createTransferIn(data: any) {
    return this.post<any>('/stock/transfer-ins', data);
  }

  async getTransferIn(id: string) {
    return this.get<any>(`/stock/transfer-ins/${id}`);
  }

  async approveTransferIn(id: string) {
    return this.post<any>(`/stock/transfer-ins/${id}/approve`, {});
  }

  // Stock Operations - Transfer Out
  async getTransferOuts() {
    return this.get<any[]>('/stock/transfer-outs');
  }

  async createTransferOut(data: any) {
    return this.post<any>('/stock/transfer-outs', data);
  }

  async getTransferOut(id: string) {
    return this.get<any>(`/stock/transfer-outs/${id}`);
  }

  async approveTransferOut(id: string) {
    return this.post<any>(`/stock/transfer-outs/${id}/approve`, {});
  }

  // Stock Operations - Misc Receive
  async getMiscReceives() {
    return this.get<any[]>('/stock/misc-receives');
  }

  async createMiscReceive(data: any) {
    return this.post<any>('/stock/misc-receives', data);
  }

  async getMiscReceive(id: string) {
    return this.get<any>(`/stock/misc-receives/${id}`);
  }

  async approveMiscReceive(id: string) {
    return this.post<any>(`/stock/misc-receives/${id}/approve`, {});
  }

  // Stock Operations - Misc Issue
  async getMiscIssues() {
    return this.get<any[]>('/stock/misc-issues');
  }

  async createMiscIssue(data: any) {
    return this.post<any>('/stock/misc-issues', data);
  }

  async getMiscIssue(id: string) {
    return this.get<any>(`/stock/misc-issues/${id}`);
  }

  async approveMiscIssue(id: string) {
    return this.post<any>(`/stock/misc-issues/${id}/approve`, {});
  }

  // Stock Operations - Production Out
  async getProductionOuts() {
    return this.get<any[]>('/stock/production-outs');
  }

  async createProductionOut(data: any) {
    return this.post<any>('/stock/production-outs', data);
  }

  async getProductionOut(id: string) {
    return this.get<any>(`/stock/production-outs/${id}`);
  }

  async approveProductionOut(id: string) {
    return this.post<any>(`/stock/production-outs/${id}/approve`, {});
  }

  // Sales Returns
  async getSalesReturns() {
    return this.get<any[]>('/stock/sales-returns');
  }

  async createSalesReturn(data: any) {
    return this.post<any>('/stock/sales-returns', data);
  }

  async getSalesReturn(id: string) {
    return this.get<any>(`/stock/sales-returns/${id}`);
  }

  async submitSalesReturn(id: string) {
    return this.post<any>(`/stock/sales-returns/${id}/submit`, {});
  }

  async approveSalesReturn(id: string) {
    return this.post<any>(`/stock/sales-returns/${id}/approve`, {});
  }

  // Purchase Returns
  async getPurchaseReturns() {
    return this.get<any[]>('/stock/purchase-returns');
  }

  async createPurchaseReturn(data: any) {
    return this.post<any>('/stock/purchase-returns', data);
  }

  async getPurchaseReturn(id: string) {
    return this.get<any>(`/stock/purchase-returns/${id}`);
  }

  async submitPurchaseReturn(id: string) {
    return this.post<any>(`/stock/purchase-returns/${id}/submit`, {});
  }

  async approvePurchaseReturn(id: string) {
    return this.post<any>(`/stock/purchase-returns/${id}/approve`, {});
  }

  async deleteTransferIn(id: string) {
    return this.delete<any>(`/stock/transfer-ins/${id}`);
  }

  async deleteTransferOut(id: string) {
    return this.delete<any>(`/stock/transfer-outs/${id}`);
  }

  async deleteMiscReceive(id: string) {
    return this.delete<any>(`/stock/misc-receives/${id}`);
  }

  async deleteMiscIssue(id: string) {
    return this.delete<any>(`/stock/misc-issues/${id}`);
  }

  async deleteProductionOut(id: string) {
    return this.delete<any>(`/stock/production-outs/${id}`);
  }

  async deleteSalesReturn(id: string) {
    return this.delete<any>(`/stock/sales-returns/${id}`);
  }

  async deletePurchaseReturn(id: string) {
    return this.delete<any>(`/stock/purchase-returns/${id}`);
  }

  // Supplier Returns
  async getSupplierReturns(filters?: {
    status?: string;
    date_from?: string;
    date_to?: string;
    challan_no?: string;
    store_id?: string;
  }) {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.date_from) params.set('date_from', filters.date_from);
    if (filters?.date_to) params.set('date_to', filters.date_to);
    if (filters?.challan_no) params.set('challan_no', filters.challan_no);
    if (filters?.store_id) params.set('store_id', filters.store_id);
    const qs = params.toString();
    return this.get<any[]>(`/stock/supplier-returns${qs ? `?${qs}` : ''}`);
  }

  async createSupplierReturn(data: any) {
    return this.post<any>('/stock/supplier-returns', data);
  }

  async getSupplierReturn(id: string) {
    return this.get<any>(`/stock/supplier-returns/${id}`);
  }

  async approveSupplierReturn(id: string) {
    return this.post<any>(`/stock/supplier-returns/${id}/approve`, {});
  }

  async updateSupplierReturn(id: string, data: any) {
    return this.put<any>(`/stock/supplier-returns/${id}`, data);
  }

  async deleteSupplierReturn(id: string) {
    return this.delete<any>(`/stock/supplier-returns/${id}`);
  }

  async submitSupplierReturn(id: string) {
    return this.post<any>(`/stock/supplier-returns/${id}/submit`, {});
  }

  // Stock Return Receives
  async getStockReturnReceives(filters?: {
    status?: string;
    grn_number?: string;
    receive_date_from?: string;
    receive_date_to?: string;
    supplier_id?: string;
    store_id?: string;
  }) {
    const params = new URLSearchParams();
    if (filters?.status) params.append('status', filters.status);
    if (filters?.grn_number) params.append('grn_number', filters.grn_number);
    if (filters?.receive_date_from) params.append('receive_date_from', filters.receive_date_from);
    if (filters?.receive_date_to) params.append('receive_date_to', filters.receive_date_to);
    if (filters?.supplier_id) params.append('supplier_id', filters.supplier_id);
    if (filters?.store_id) params.append('store_id', filters.store_id);
    return this.get<any[]>(`/stock/stock-return-receives?${params.toString()}`);
  }

  async getStockReturnReceiveNextNumber() {
    return this.get<{ receive_number: string }>('/stock/stock-return-receives/next-number');
  }

  async createStockReturnReceive(data: any) {
    return this.post<any>('/stock/stock-return-receives', data);
  }

  async getStockReturnReceive(id: string) {
    return this.get<any>(`/stock/stock-return-receives/${id}`);
  }

  async updateStockReturnReceive(id: string, data: any) {
    return this.put<any>(`/stock/stock-return-receives/${id}`, data);
  }

  async deleteStockReturnReceive(id: string) {
    return this.delete<any>(`/stock/stock-return-receives/${id}`);
  }

  async submitStockReturnReceive(id: string) {
    return this.post<any>(`/stock/stock-return-receives/${id}/submit`, {});
  }

  async approveStockReturnReceive(id: string) {
    return this.post<any>(`/stock/stock-return-receives/${id}/approve`, {});
  }

  // Patients (PHI — tenant-scoped API)
  async getPatients(filters?: { search?: string; q?: string }) {
    const params = new URLSearchParams();
    const term = filters?.search || filters?.q;
    if (term) params.append('search', term);
    const qs = params.toString();
    return this.get<Record<string, unknown>[]>(`/patients${qs ? `?${qs}` : ''}`);
  }

  async getPatient(patientId: string) {
    return this.get<Record<string, unknown>>(`/patients/${patientId}`);
  }

  async createPatient(body: {
    name: string;
    phone?: string;
    email?: string;
    date_of_birth?: string;
    gender?: string;
    address?: string;
    allergies?: string[];
    medical_conditions?: string[];
  }) {
    return this.post<Record<string, unknown>>('/patients', body);
  }

  async updatePatient(
    patientId: string,
    body: Partial<{
      name: string;
      phone: string;
      email: string;
      date_of_birth: string;
      gender: string;
      address: string;
      allergies: string[];
      medical_conditions: string[];
    }>
  ) {
    return this.patch<Record<string, unknown>>(`/patients/${patientId}`, body);
  }

  async deletePatient(patientId: string) {
    return this.delete<{ success: boolean }>(`/patients/${patientId}`);
  }

  // Prescriptions (tenant-scoped API)
  async getPrescriptions(filters?: {
    status?: string;
    location_id?: string;
    search?: string;
  }) {
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== 'all') {
      params.append('status', filters.status);
    }
    if (filters?.location_id && filters.location_id !== 'all') {
      params.append('location_id', filters.location_id);
    }
    if (filters?.search?.trim()) {
      params.append('search', filters.search.trim());
    }
    const qs = params.toString();
    return this.get<Record<string, unknown>[]>(`/prescriptions${qs ? `?${qs}` : ''}`);
  }

  async getPrescription(prescriptionId: string) {
    return this.get<Record<string, unknown>>(`/prescriptions/${prescriptionId}`);
  }

  /** Resolve Rx by internal id, Rx number, or hospital external_prescription_id (POS scan). */
  async lookupPrescription(q: string) {
    const params = new URLSearchParams({ q });
    return this.get<Record<string, unknown>>(`/prescriptions/lookup?${params.toString()}`);
  }

  async createPrescription(body: {
    location_id: string;
    prescription_number?: string;
    external_prescription_id?: string;
    source?: 'manual' | 'ocr' | 'hospital_api' | 'pos';
    integration_metadata?: Record<string, unknown>;
    patient_id?: string;
    patient?: { name: string; phone?: string; email?: string };
    doctor_name?: string;
    doctor_phone?: string;
    prescription_date?: string;
    ocr_raw_text?: string;
    image_url?: string;
    items: Array<{
      medicine_name: string;
      medicine_id?: string;
      dosage?: string;
      frequency?: string;
      duration?: string;
      prescribed_quantity: number;
      status_flags?: string[];
    }>;
  }) {
    return this.post<Record<string, unknown>>('/prescriptions', body);
  }

  async updatePrescription(
    prescriptionId: string,
    body: Partial<{
      status: string;
      doctor_name: string;
      doctor_phone: string;
      prescription_date: string;
      patient_id: string | null;
      external_prescription_id: string;
    }>
  ) {
    return this.patch<Record<string, unknown>>(`/prescriptions/${prescriptionId}`, body);
  }

  async getStockMovements(filters?: { movement_type?: string; location_id?: string; limit?: number }) {
    const params = new URLSearchParams();
    if (filters?.movement_type && filters.movement_type !== 'all') {
      params.append('movement_type', filters.movement_type);
    }
    if (filters?.location_id && filters.location_id !== 'all') {
      params.append('location_id', filters.location_id);
    }
    if (filters?.limit) params.append('limit', String(filters.limit));
    const qs = params.toString();
    return this.get<Record<string, unknown>[]>(`/stock/movements${qs ? `?${qs}` : ''}`);
  }

  async dispensePrescription(
    prescriptionId: string,
    body: {
      lines: Array<{
        prescription_item_id: string;
        batch_id: string;
        quantity: number;
      }>;
      /** Set true when POS sale already reduced stock (updates Rx only). */
      skip_stock?: boolean;
    }
  ) {
    return this.post<{
      id: string;
      status: string;
      items: Array<{
        id: string;
        prescribed_quantity: number;
        delivered_quantity: number;
        pending_quantity: number;
      }>;
    }>(`/prescriptions/${prescriptionId}/dispense`, body);
  }

  // Locations
  async getLocations(activeOnly: boolean = true) {
    const params = new URLSearchParams();
    if (activeOnly) params.append('active_only', 'true');
    return this.get<any[]>(`/inventory/locations?${params.toString()}`);
  }

  // Purchase Orders
  async getPurchaseOrders(filters?: {
    status?: string;
    supplier_id?: string;
    location_id?: string;
    po_number?: string;
    date_from?: string;
    date_to?: string;
  }) {
    const params = new URLSearchParams();
    if (filters?.status) params.append('status', filters.status);
    if (filters?.supplier_id) params.append('supplier_id', filters.supplier_id);
    if (filters?.location_id) params.append('location_id', filters.location_id);
    if (filters?.po_number) params.append('po_number', filters.po_number);
    if (filters?.date_from) params.append('date_from', filters.date_from);
    if (filters?.date_to) params.append('date_to', filters.date_to);
    return this.get<any[]>(`/purchasing/purchase-orders?${params.toString()}`);
  }

  async getPurchaseOrder(orderId: string) {
    return this.get<any>(`/purchasing/purchase-orders/${orderId}`);
  }

  /** Purchase orders available for GRN receive (includes draft/submitted/approved with open lines). */
  async getGrnPurchaseOrders(filters?: { supplier_id?: string; location_id?: string }) {
    const params = new URLSearchParams();
    if (filters?.supplier_id) params.append('supplier_id', filters.supplier_id);
    if (filters?.location_id) params.append('location_id', filters.location_id);
    const qs = params.toString();
    return this.get<any[]>(`/stock/grn/purchase-orders${qs ? `?${qs}` : ''}`);
  }

  async getGrnPurchaseOrder(orderId: string) {
    return this.get<any>(`/stock/grn/purchase-orders/${orderId}`);
  }

  async createPurchaseOrder(orderData: any) {
    return this.post<any>('/purchasing/purchase-orders', orderData);
  }

  async updatePurchaseOrder(orderId: string, orderData: any) {
    return this.put<any>(`/purchasing/purchase-orders/${orderId}`, orderData);
  }

  async deletePurchaseOrder(orderId: string) {
    return this.delete(`/purchasing/purchase-orders/${orderId}`);
  }

  async submitPurchaseOrder(orderId: string) {
    return this.post<any>(`/purchasing/purchase-orders/${orderId}/submit`, {});
  }

  async approvePurchaseOrder(orderId: string) {
    return this.post<any>(`/purchasing/purchase-orders/${orderId}/approve`, {});
  }

  async rejectPurchaseOrder(orderId: string) {
    return this.post<any>(`/purchasing/purchase-orders/${orderId}/reject`, {});
  }

  // Stock Transactions (for stock calculations)
  async getStockTransactions() {
    return this.get<any[]>('/stock/movements');
  }

  // Customer Purchase Reminders
  async analyzePurchasePattern(customerId: string, medicineId: string) {
    return this.post<any>('/reminders/patterns/analyze', { customer_id: customerId, medicine_id: medicineId });
  }

  async backfillPurchaseHistory() {
    return this.post<any>('/reminders/history/backfill', {});
  }

  async analyzeAllPatterns() {
    return this.post<any>('/reminders/patterns/analyze-all', {});
  }

  // ==================== E-commerce APIs ====================
  
  // E-commerce Settings
  async getEcommerceSettings(locationId: string) {
    return this.get<any>(`/admin/ecommerce/settings?location_id=${locationId}`);
  }

  async createEcommerceSettings(settings: any) {
    return this.post<any>('/admin/ecommerce/settings', settings);
  }

  async updateEcommerceSettings(locationId: string, settings: any) {
    return this.put<any>(`/admin/ecommerce/settings?location_id=${locationId}`, settings);
  }

  // E-commerce Products
  async getEcommerceProducts(locationId: string, filters?: { is_listed?: boolean; skip?: number; limit?: number }) {
    const params = new URLSearchParams({ location_id: locationId });
    if (filters?.is_listed !== undefined) params.append('is_listed', String(filters.is_listed));
    if (filters?.skip) params.append('skip', String(filters.skip));
    if (filters?.limit) params.append('limit', String(filters.limit));
    return this.get<any[]>(`/admin/ecommerce/products?${params.toString()}`);
  }

  async getEcommerceProduct(productId: string, locationId: string) {
    return this.get<any>(`/ecommerce/products/${productId}?location_id=${locationId}`);
  }

  async createEcommerceProduct(product: any) {
    return this.post<any>('/admin/ecommerce/products', product);
  }

  async updateEcommerceProduct(productId: string, product: any) {
    return this.put<any>(`/admin/ecommerce/products/${productId}`, product);
  }

  async syncInventoryToEcommerce(locationId: string, medicineId?: string) {
    const params = new URLSearchParams({ location_id: locationId });
    if (medicineId) params.append('medicine_id', medicineId);
    return this.post<any>(`/admin/ecommerce/products/sync?${params.toString()}`, {});
  }

  // Customer-facing product APIs
  async getEcommerceProductsPublic(locationId: string, filters?: { category?: string; search?: string; featured?: boolean; skip?: number; limit?: number }) {
    const params = new URLSearchParams({ location_id: locationId });
    if (filters?.category) params.append('category', filters.category);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.featured !== undefined) params.append('featured', String(filters.featured));
    if (filters?.skip) params.append('skip', String(filters.skip));
    if (filters?.limit) params.append('limit', String(filters.limit));
    return this.get<any[]>(`/ecommerce/products?${params.toString()}`);
  }

  // E-commerce Orders
  async getEcommerceOrders(locationId: string, filters?: { order_status?: string; payment_status?: string; skip?: number; limit?: number }) {
    const params = new URLSearchParams({ location_id: locationId });
    if (filters?.order_status) params.append('order_status', filters.order_status);
    if (filters?.payment_status) params.append('payment_status', filters.payment_status);
    if (filters?.skip) params.append('skip', String(filters.skip));
    if (filters?.limit) params.append('limit', String(filters.limit));
    return this.get<any[]>(`/admin/ecommerce/orders?${params.toString()}`);
  }

  async getEcommerceOrder(orderId: string, customerId?: string) {
    const params = customerId ? `?customer_id=${customerId}` : '';
    return this.get<any>(`/ecommerce/orders/${orderId}${params}`);
  }

  async createEcommerceOrder(order: any) {
    return this.post<any>('/ecommerce/orders', order);
  }

  async updateEcommerceOrderStatus(orderId: string, orderData: any) {
    return this.put<any>(`/admin/ecommerce/orders/${orderId}/status`, orderData);
  }

  async trackEcommerceOrder(orderId: string) {
    return this.get<any[]>(`/ecommerce/orders/${orderId}/track`);
  }

  // Cart Validation
  async validateCart(locationId: string, items: any[]) {
    const params = new URLSearchParams({ location_id: locationId });
    return this.post<any>(`/ecommerce/cart/validate?${params.toString()}`, { items });
  }

  // Product Reviews
  async getProductReviews(productId: string, skip?: number, limit?: number) {
    const params = new URLSearchParams();
    if (skip) params.append('skip', String(skip));
    if (limit) params.append('limit', String(limit));
    return this.get<any[]>(`/ecommerce/reviews/${productId}?${params.toString()}`);
  }

  async createProductReview(review: any) {
    return this.post<any>('/ecommerce/reviews', review);
  }

  async getEcommerceReviews(filters?: { is_approved?: boolean; skip?: number; limit?: number }) {
    const params = new URLSearchParams();
    if (filters?.is_approved !== undefined) params.append('is_approved', String(filters.is_approved));
    if (filters?.skip) params.append('skip', String(filters.skip));
    if (filters?.limit) params.append('limit', String(filters.limit));
    return this.get<any[]>(`/admin/ecommerce/reviews?${params.toString()}`);
  }

  async updateProductReview(reviewId: string, review: any) {
    return this.put<any>(`/admin/ecommerce/reviews/${reviewId}`, review);
  }

  // Delivery Executives
  async getDeliveryExecutives(locationId: string, filters?: { is_active?: boolean }) {
    const params = new URLSearchParams({ location_id: locationId });
    if (filters?.is_active !== undefined) params.append('is_active', String(filters.is_active));
    return this.get<any[]>(`/admin/ecommerce/delivery-executives?${params.toString()}`);
  }

  async createDeliveryExecutive(executive: any) {
    return this.post<any>('/admin/ecommerce/delivery-executives', executive);
  }

  async updateDeliveryExecutive(executiveId: string, executive: any) {
    return this.put<any>(`/admin/ecommerce/delivery-executives/${executiveId}`, executive);
  }

  // Analytics
  async getEcommerceAnalytics(locationId: string, startDate?: string, endDate?: string) {
    const params = new URLSearchParams({ location_id: locationId });
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return this.get<any>(`/admin/ecommerce/analytics?${params.toString()}`);
  }

  async getCustomerPatterns(customerId: string) {
    return this.get<any[]>(`/reminders/patterns/customer/${customerId}`);
  }

  async getAllPatterns() {
    return this.get<any[]>('/reminders/patterns');
  }

  async createReminderSchedule(data: any) {
    return this.post<any>('/reminders/schedules', data);
  }

  async getReminderSchedules(params?: { customer_id?: string; status?: string }) {
    const query = new URLSearchParams();
    if (params?.customer_id) query.append('customer_id', params.customer_id);
    if (params?.status) query.append('status', params.status);
    return this.get<any[]>(`/reminders/schedules?${query.toString()}`);
  }

  async getUpcomingReminders(days: number = 7) {
    return this.get<any[]>(`/reminders/schedules/upcoming?days=${days}`);
  }

  async updateReminderSchedule(id: string, data: any) {
    return this.patch<any>(`/reminders/schedules/${id}`, data);
  }

  async deleteReminderSchedule(id: string) {
    return this.delete<any>(`/reminders/schedules/${id}`);
  }

  async sendReminder(scheduleId: string) {
    return this.post<any>(`/reminders/schedules/${scheduleId}/send`, {});
  }

  async getReminderNotifications(params?: { customer_id?: string; status?: string; limit?: number }) {
    const query = new URLSearchParams();
    if (params?.customer_id) query.append('customer_id', params.customer_id);
    if (params?.status) query.append('status', params.status);
    if (params?.limit) query.append('limit', params.limit.toString());
    return this.get<any[]>(`/reminders/notifications?${query.toString()}`);
  }

  async getMyReminderNotifications(params?: { limit?: number; unread_only?: boolean }) {
    const query = new URLSearchParams();
    if (params?.limit) query.append('limit', String(params.limit));
    if (params?.unread_only) query.append('unread_only', 'true');
    return this.get<any[]>(`/reminders/my-notifications?${query.toString()}`);
  }

  async getMyReminderUnreadCount() {
    return this.get<{ count: number }>('/reminders/my-notifications/unread-count');
  }

  async markReminderNotificationRead(notificationId: string) {
    return this.patch<unknown>(`/reminders/notifications/${notificationId}/read`, {});
  }

  async updateUserRole(userId: string, role: string) {
    return this.patch<{ success: boolean; role: string }>(`/users/${userId}/role`, { role });
  }

  async createUser(data: {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
    role: string;
  }) {
    return this.post<{ success: boolean; user: Record<string, unknown> }>('/users', {
      email: data.email,
      password: data.password,
      displayName: data.displayName,
      phone: data.phone,
      role: data.role,
    });
  }

  async getCustomerSuggestions(customerId: string) {
    return this.get<any[]>(`/reminders/suggestions/${customerId}`);
  }

  // Accounts - Backfill sales transactions
  async backfillSalesTransactions() {
    return this.post<any>('/accounts/backfill-sales-transactions', {});
  }
}

export const apiClient = new ApiClient(API_BASE_URL);

// For compatibility with Supabase auth interface
export const auth = {
  getUser: async () => {
    return apiClient.getCurrentUser();
  },
  getSession: async () => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
      return { data: { session: null }, error: null };
    }
    return apiClient.getCurrentUser();
  },
  onAuthStateChange: (callback: (event: string, session: any) => void) => {
    // Check session on mount
    apiClient.getCurrentUser().then(({ data }) => {
      if (data.session) {
        callback('SIGNED_IN', data.session);
      } else {
        callback('SIGNED_OUT', null);
      }
    });

    // Return subscription object
    return {
      data: {
        subscription: {
          unsubscribe: () => {}
        }
      }
    };
  },
  signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
    return apiClient.signIn(email, password);
  },
  signUp: async ({ email, password, options }: { email: string; password: string; options?: any }) => {
    return apiClient.signUp(email, password, options?.data?.display_name || email.split('@')[0]);
  },
  signOut: async () => {
    return apiClient.signOut();
  }
};

