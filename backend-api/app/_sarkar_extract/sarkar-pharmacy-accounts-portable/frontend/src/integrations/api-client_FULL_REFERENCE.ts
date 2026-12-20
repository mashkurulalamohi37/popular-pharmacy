// API client for Volt Dealer Suite frontend
// This replaces the PostgreSQL client with HTTP API calls

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

const sanitizeBaseUrl = (url: string): string => url.replace(/\/+$/, '')

const resolveApiBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_API_BASE_URL
  if (envUrl && envUrl.trim().length > 0) {
    return sanitizeBaseUrl(envUrl.trim())
  }

  if (typeof window !== 'undefined') {
    const protocol = window.location?.protocol || 'http:'
    const hostname = window.location?.hostname || '127.0.0.1'
    const hostKey = hostname.toLowerCase()

    if (LOCAL_HOSTNAMES.has(hostKey)) {
      // For local development, use port 9000 (matches start_backend.bat)
      return sanitizeBaseUrl(`${protocol}//${hostname}:9000/api`)
    }

    // For production server, use port 9001 for backend API
    if (hostname === '118.179.223.42' || hostname.includes('ideaapi')) {
      return sanitizeBaseUrl(`${protocol}//${hostname}:9001/api`)
    }

    return sanitizeBaseUrl(`${protocol}//${hostname}:9000/api`)
  }

  return sanitizeBaseUrl('http://127.0.0.1:9000/api')
}

const API_BASE_URL = resolveApiBaseUrl()

const TOKEN_STORAGE_KEY = 'volt_dealer_token'

type StoredToken = {
  token: string
  persist: boolean
}

const readStoredToken = (): StoredToken | null => {
  if (typeof window === 'undefined') {
    return null
  }

  const persistentToken = window.localStorage.getItem(TOKEN_STORAGE_KEY)
  if (persistentToken) {
    return { token: persistentToken, persist: true }
  }

  const sessionToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY)
  if (sessionToken) {
    return { token: sessionToken, persist: false }
  }

  return null
}

const clearStoredToken = () => {
  if (typeof window === 'undefined') {
    return
  }
  window.localStorage.removeItem(TOKEN_STORAGE_KEY)
  window.sessionStorage.removeItem(TOKEN_STORAGE_KEY)
}

// Database types (matching the original Supabase types)
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type AppRole = 'admin' | 'manager' | 'employee'
/** Primary methods + legacy DB values */
export type PaymentMethod =
  | 'cash'
  | 'bank_transfer'
  | 'bkash'
  | 'nagad'
  | 'upay'
  | 'visa'
  | 'card'
  | 'upi'
export type TransactionType = 
  | 'purchase' | 'sale' | 'adjustment' | 'return' | 'opening_stock'
  | 'sales_return' | 'transfer_in' | 'transfer_out' | 'stock_adjustment_in'
  | 'stock_adjustment_out' | 'misc_receive' | 'misc_issue' | 'supplier_return'
  | 'production_out' | 'purchase_return'

// Database table types
export interface Profile {
  id: string
  full_name: string
  email: string
  username: string
  phone?: string
  role?: string  // admin, manager, employee
  status?: string  // active, inactive, suspended
  created_at: string
  updated_at: string
}

export interface ProfileSelfUpdate {
  full_name?: string
  phone?: string
  email?: string
  current_password?: string
  new_password?: string
}

export interface UserRole {
  id: string
  user_id: string
  role: AppRole
  created_at: string
}

export interface Category {
  id: string
  name: string
  description?: string
  /** product = stock inventory; service = invoice line only (no stock) */
  kind?: 'product' | 'service'
  created_at: string
  updated_at: string
}

export interface Subcategory {
  id: string
  name: string
  description?: string
  category_id?: string
  created_at: string
  updated_at: string
}

export interface Country {
  id: string
  name: string
  code: string
  created_at: string
  updated_at: string
}

export interface UnitOfMeasure {
  id: string
  name: string
  code: string
  description?: string
  created_at: string
  updated_at: string
}

export interface Supplier {
  id: string
  name: string
  contact_person?: string
  phone?: string
  email?: string
  address?: string
  payment_terms?: string
  created_at: string
  updated_at: string
}

export interface Customer {
  id: string
  name: string
  email?: string
  phone?: string
  address?: string
  company?: string
  created_at: string
  updated_at: string
}

export interface Product {
  id: string
  name: string
  sku: string
  category_id?: string
  category?: string  // Category name returned by backend
  subcategory_id?: string
  supplier_id?: string
  description?: string
  mrp_price?: number
  unit_price?: number  // Backward compatibility
  cost_price: number
  uom_id?: string
  uom?: UnitOfMeasure
  stock_quantity: number
  reorder_level?: number
  min_stock_level?: number
  max_stock_level?: number
  image_url?: string
  brand?: string
  model?: string
  manufacturer?: string
  country_of_origin?: string
  assemble_country?: string
  serial_number?: string
  mrp_unit?: number
  mrp_strip?: number
  warranty_period?: string
  weight?: number
  dimensions?: string
  power_consumption?: string
  voltage_rating?: string
  color?: string
  store_id?: string  // Store/Business point ID
  /** API only: "global" = shared catalog (no store); omit when sending a specific store_id */
  store_scope?: 'global'
  connectivity?: string
  specifications?: string
  features?: string
  compatibility?: string
  package_contents?: string
  emi_management?: boolean
  created_at: string
  updated_at: string
  // Additional fields from joins
  category_name?: string
  subcategory_name?: string
  supplier_name?: string
  /** From category: service lines skip stock on sale */
  category_kind?: 'product' | 'service'
}

export interface StockTransaction {
  id: string
  product_id: string
  transaction_type: TransactionType
  quantity: number
  unit_price?: number
  reference_id?: string
  notes?: string
  from_location?: string
  to_location?: string
  reason?: string
  store_id?: string
  created_by?: string
  created_at: string
  // Additional fields from joins
  product_name?: string
  created_by_name?: string
}

export interface Sale {
  id: string
  sale_number?: string
  customer_id?: string
  customer_name: string
  customer_phone?: string
  customer_email?: string
  total_amount: number
  discount?: number
  tax?: number
  net_amount: number
  amount_paid?: number
  amount_due?: number
  payment_method: PaymentMethod
  payment_status: string
  emi_enabled?: boolean
  emi_months?: number
  emi_amount?: number
  emi_interest_rate?: number
  notes?: string
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  // Additional fields from joins
  created_by_name?: string
  total_overall_due?: number
  // Excess payment fields
  excess_payment_option?: string | null
  change_amount?: number | null
  advance_amount?: number | null
  excess_payment_allocated?: number
  excess_allocation_details?: Array<{
    sale_id: string
    sale_number: string
    amount_allocated: number
    transaction_id?: string
  }>
  advance_payment_amount?: number
  /** Prepaid customer advance (Accounts menu) applied to this invoice */
  advance_applied?: number
  /** Cash collected at sale (amount_paid minus advance_applied) */
  cash_received?: number
  /** Customer prepaid advance pool left after this sale */
  remaining_customer_advance?: number
}

export interface SalesReportSummary {
  total_sales: number
  total_revenue: number
  total_discount: number
  total_tax: number
  total_paid: number
  total_due: number
  total_advance_applied?: number
  average_sale: number
  earliest_sale?: string
  latest_sale?: string
}

export interface SalesReportResponse {
  summary: SalesReportSummary
  records: Sale[]
}

export interface SaleItem {
  id: string
  sale_id: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  created_at: string
  is_service?: boolean
}

export interface Company {
  id: string
  name: string
  email?: string
  phone?: string
  address?: string
  website?: string
  tax_id?: string
  registration_number?: string
  business_type?: string
  established_date?: string
  description?: string
  logo_url?: string
  created_at: string
  updated_at: string
}

export interface DashboardStats {
  totalProducts: number
  totalSales: number
  totalCustomers: number
  lowStockProducts: number
}

export interface LoginResponse {
  access_token: string
  token_type: string
}

export interface RegisterRequest {
  full_name: string
  username: string
  email: string
  password: string
  phone?: string
}

// New Stock Management Types
export interface MasterReceive {
  receive_pk_no: number
  chalan_date: string
  category?: string
  supplier_name?: string
  product_model_number?: string
  receive_type?: string
  status?: number
  au_entry_by: number
  au_entry_at: string
  au_update_by?: number
  au_update_at?: string
}

export interface ReceiveDetails {
  receivedtl_pk_no: number
  receive_pk_no?: number
  chalan_no?: string
  item_barcode?: string
  item_pk_no: number
  item_name?: string
  receive_quantity: number
  unit_price?: number
  status?: number
  au_entry_by: number
  au_entry_at: string
  au_update_by?: number
  au_update_at?: string
  adj_reason?: string
  adj_type?: string
  remarks?: string
}

export interface IssueMaster {
  issue_pk_no: number
  chalan_date: string
  category?: string
  supplier_name?: string
  product_model_number?: string
  issue_type?: string
  status?: number
  au_entry_by: number
  au_entry_at: string
  au_update_by?: number
  au_update_at?: string
}

export interface IssueDetails {
  issuedtl_pk_no: number
  issue_pk_no?: number
  chalan_no?: string
  item_barcode?: string
  item_pk_no: number
  item_name?: string
  issue_quantity: number
  unit_price?: number
  status?: number
  au_entry_by: number
  au_entry_at: string
  au_update_by?: number
  au_update_at?: string
  adj_reason?: string
  adj_type?: string
  remarks?: string
}

// Request types for creating records
export interface MasterReceiveCreate {
  category?: string
  supplier_name?: string
  product_model_number?: string
  receive_type: string
  au_entry_by: number
}

export interface ReceiveDetailsCreate {
  receive_pk_no?: number
  chalan_no?: string
  item_barcode?: string
  item_pk_no: number
  item_name?: string
  receive_quantity: number
  unit_price?: number
  adj_reason?: string
  adj_type?: string
  remarks?: string
  au_entry_by: number
}

export interface IssueMasterCreate {
  category?: string
  supplier_name?: string
  product_model_number?: string
  issue_type: string
  au_entry_by: number
}

export interface IssueDetailsCreate {
  issue_pk_no?: number
  chalan_no?: string
  item_barcode?: string
  item_pk_no: number
  item_name?: string
  issue_quantity: number
  unit_price?: number
  adj_reason?: string
  adj_type?: string
  remarks?: string
  au_entry_by: number
}

// API Response types
export interface StockManagementResponse {
  message: string
  chalan_no: string
  master_id?: number
  details_count?: number
  type?: string
}

// API client class
export class ApiClient {
  private baseUrl: string
  private token: string | null = null
  private shouldPersistToken = true
  private suppressAuthRedirect = false

  constructor(baseUrl: string = API_BASE_URL) {
    this.baseUrl = baseUrl
    const storedToken = readStoredToken()
    if (storedToken) {
      this.token = storedToken.token
      this.shouldPersistToken = storedToken.persist
    }
  }

  // Set authentication token
  setToken(token: string | null, options: { persist?: boolean } = {}) {
    this.token = token
    const persist = options.persist ?? this.shouldPersistToken

    if (typeof window === 'undefined') {
      this.shouldPersistToken = persist
      return
    }

    clearStoredToken()

    if (token) {
      if (persist) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
      } else {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
      }
    }

    this.shouldPersistToken = persist
  }

  // Get authentication token
  getToken(): string | null {
    return this.token
  }

  // Generic fetch method
  private async fetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`
    const suppressAuthRedirect = this.suppressAuthRedirect
    // reset flag for next call
    this.suppressAuthRedirect = false

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...options.headers,
    }

    // Reload token from localStorage on each request (in case it was updated)
    let token: string | null = this.token
    if (typeof window !== 'undefined') {
      token =
        window.localStorage.getItem(TOKEN_STORAGE_KEY) ||
        window.sessionStorage.getItem(TOKEN_STORAGE_KEY) ||
        this.token
    }
    if (token) {
      this.token = token
      headers['Authorization'] = `Bearer ${token}`
    }

    let response: Response
    try {
      response = await fetch(url, {
        headers,
        ...options,
      })
    } catch (error: any) {
      // Handle network errors (backend not running, connection refused, etc.)
      if (error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
        const friendlyError = new Error(
          `Cannot connect to backend server. Please make sure the backend is running on ${url}`
        )
        ;(friendlyError as any).isConnectionError = true
        throw friendlyError
      }
      throw error
    }

    if (!response.ok) {
      // Handle 401 Unauthorized - token might be missing or expired
      if (response.status === 401) {
        if (!suppressAuthRedirect) {
          // Clear invalid token
          this.setToken(null)
          localStorage.removeItem('volt_dealer_token')
          localStorage.removeItem('volt_dealer_user')
          
          // Redirect to login page if not already there
          if (typeof window !== 'undefined' && !window.location.pathname.includes('/auth')) {
            window.location.href = '/auth'
          }
          
          throw new Error('Your session has expired. Please log in again.')
        } else {
          // Caller will handle 401 gracefully without logging out
          // Create a silent error that won't be logged
          const error = new Error('Unauthorized')
          // Mark it as expected/silent
          ;(error as any).isExpected = true
          throw error
        }
      }
      
      let errorMessage = `HTTP ${response.status}`
      try {
        const errorData = await response.json()
        errorMessage = errorData.detail || errorData.error || errorMessage
        // If it's an array of errors (validation), format it
        if (Array.isArray(errorData.detail)) {
          errorMessage = errorData.detail.map((e: any) => e.msg || e.message).join(', ')
        }
      } catch {
        // If JSON parsing fails, use status text
        errorMessage = response.statusText || errorMessage
      }
      throw new Error(errorMessage)
    }

    return response.json()
  }

  // Variant that does NOT auto-redirect/logout on 401
  // This is used during initialization to check for valid tokens without causing redirects
  private async fetchNoAuthRedirect<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    this.suppressAuthRedirect = true
    try {
      return await this.fetch<T>(endpoint, options)
    } catch (error: any) {
      // Re-throw with isExpected flag so callers know this is expected
      if (error.message?.includes('Unauthorized')) {
        const expectedError = new Error('Unauthorized')
        ;(expectedError as any).isExpected = true
        throw expectedError
      }
      throw error
    }
  }

  // Authentication methods
  async authenticateUser(
    username: string,
    password: string,
    persistToken: boolean = true,
  ): Promise<Profile | null> {
    try {
      // Clear any existing token before attempting login
      this.setToken(null, { persist: persistToken })
      
      const trimmed = username.trim().toLowerCase()
      
      // Validate inputs
      if (!trimmed) {
        throw new Error('Username is required')
      }
      if (!password || password.trim().length === 0) {
        throw new Error('Password is required')
      }
      
      const payload = { username: trimmed, password: password.trim() }
      
      // Debug logging (remove in production)
      if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
        console.debug('Login payload:', { username: payload.username, hasPassword: !!payload.password, passwordLength: payload.password.length })
      }

      const response = await this.fetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      
      // Store the token
      this.setToken(response.access_token, { persist: persistToken })
      
      // Get user info
      const user = await this.getCurrentUser()
      return user
    } catch (error: any) {
      console.error('Authentication error:', error)
      // Clear token on error
      this.setToken(null)
      // Re-throw with a more user-friendly message
      if (error.message) {
        throw new Error(error.message)
      }
      throw new Error('Failed to authenticate. Please check your username and password.')
    }
  }

  async registerUser(userData: RegisterRequest): Promise<Profile> {
    return await this.fetch<Profile>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData),
    })
  }

  async getCurrentUser(suppressRedirect: boolean = false): Promise<Profile | null> {
    try {
      if (suppressRedirect) {
        // Use fetchNoAuthRedirect to prevent auto-logout during initialization
        return await this.fetchNoAuthRedirect<Profile>('/auth/me')
      }
      const user = await this.fetch<Profile>('/auth/me')
      return user
    } catch (error: any) {
      // If it's a 401 and we're suppressing redirect, this is expected (no token or expired token)
      // Don't log it as an error to reduce console noise
      if (suppressRedirect && (error.message?.includes('Unauthorized') || (error as any).isExpected)) {
        return null
      }
      // Only log actual errors (not expected 401s during initialization)
      console.error('Get current user error:', error)
      return null
    }
  }

  async logout(): Promise<void> {
    this.setToken(null)
  }

  async getUserRoles(userId: string): Promise<UserRole[]> {
    try {
      const roles = await this.fetch<UserRole[]>(`/users/${userId}/roles`)
      return roles || []
    } catch (error) {
      console.error('Error fetching user roles:', error)
      return []
    }
  }

  // Product methods
  async getProducts(): Promise<Product[]> {
    return this.fetch<Product[]>('/products')
  }

  async getProduct(id: string): Promise<Product | null> {
    return this.fetch<Product | null>(`/products/${id}`)
  }

  async createProduct(product: Partial<Product>): Promise<Product> {
    return this.fetch<Product>('/products', {
      method: 'POST',
      body: JSON.stringify(product),
    })
  }

  async updateProduct(id: string, product: Partial<Product>): Promise<Product> {
    return this.fetch<Product>(`/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(product),
    })
  }

  async deleteProduct(id: string): Promise<void> {
    return this.fetch<void>(`/products/${id}`, {
      method: 'DELETE',
    })
  }

  // Category methods
  async getCategories(): Promise<Category[]> {
    return this.fetch<Category[]>('/categories')
  }

  async createCategory(category: Partial<Category>): Promise<Category> {
    return this.fetch<Category>('/categories', {
      method: 'POST',
      body: JSON.stringify(category),
    })
  }

  async updateCategory(id: string, category: Partial<Category>): Promise<Category> {
    return this.fetch<Category>(`/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(category),
    })
  }

  async deleteCategory(id: string): Promise<void> {
    return this.fetch<void>(`/categories/${id}`, {
      method: 'DELETE',
    })
  }

  async getSubcategories(categoryId?: string): Promise<Subcategory[]> {
    const endpoint = categoryId ? `/subcategories?categoryId=${categoryId}` : '/subcategories'
    return this.fetch<Subcategory[]>(endpoint)
  }

  async createSubcategory(subcategory: Partial<Subcategory>): Promise<Subcategory> {
    return this.fetch<Subcategory>('/subcategories', {
      method: 'POST',
      body: JSON.stringify(subcategory),
    })
  }

  async updateSubcategory(id: string, subcategory: Partial<Subcategory>): Promise<Subcategory> {
    return this.fetch<Subcategory>(`/subcategories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(subcategory),
    })
  }

  async deleteSubcategory(id: string): Promise<void> {
    return this.fetch<void>(`/subcategories/${id}`, {
      method: 'DELETE',
    })
  }

  // Supplier methods
  async getSuppliers(): Promise<Supplier[]> {
    return this.fetch<Supplier[]>('/suppliers')
  }

  async createSupplier(supplier: Partial<Supplier>): Promise<Supplier> {
    return this.fetch<Supplier>('/suppliers', {
      method: 'POST',
      body: JSON.stringify(supplier),
    })
  }

  async updateSupplier(id: string, supplier: Partial<Supplier>): Promise<Supplier> {
    return this.fetch<Supplier>(`/suppliers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(supplier),
    })
  }

  async deleteSupplier(id: string): Promise<void> {
    return this.fetch<void>(`/suppliers/${id}`, {
      method: 'DELETE',
    })
  }

  // Customer methods
  async getCustomers(): Promise<Customer[]> {
    return this.fetch<Customer[]>('/customers')
  }

  async createCustomer(customer: Partial<Customer>): Promise<Customer> {
    return this.fetch<Customer>('/customers', {
      method: 'POST',
      body: JSON.stringify(customer),
    })
  }

  async updateCustomer(id: string, customer: Partial<Customer>): Promise<Customer> {
    return this.fetch<Customer>(`/customers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(customer),
    })
  }

  async deleteCustomer(id: string): Promise<void> {
    return this.fetch<void>(`/customers/${id}`, {
      method: 'DELETE',
    })
  }

  // Country methods
  async getCountries(): Promise<Country[]> {
    return this.fetch<Country[]>('/countries')
  }

  async createCountry(country: Partial<Country>): Promise<Country> {
    return this.fetch<Country>('/countries', {
      method: 'POST',
      body: JSON.stringify(country),
    })
  }

  async updateCountry(id: string, country: Partial<Country>): Promise<Country> {
    return this.fetch<Country>(`/countries/${id}`, {
      method: 'PUT',
      body: JSON.stringify(country),
    })
  }

  // Unit of Measure methods
  async getUnitsOfMeasure(): Promise<UnitOfMeasure[]> {
    return this.fetch<UnitOfMeasure[]>('/units-of-measure')
  }

  async createUnitOfMeasure(uom: Partial<UnitOfMeasure>): Promise<UnitOfMeasure> {
    return this.fetch<UnitOfMeasure>('/units-of-measure', {
      method: 'POST',
      body: JSON.stringify(uom),
    })
  }

  async updateUnitOfMeasure(id: string, uom: Partial<UnitOfMeasure>): Promise<UnitOfMeasure> {
    return this.fetch<UnitOfMeasure>(`/units-of-measure/${id}`, {
      method: 'PUT',
      body: JSON.stringify(uom),
    })
  }

  async deleteUnitOfMeasure(id: string): Promise<void> {
    return this.fetch<void>(`/units-of-measure/${id}`, {
      method: 'DELETE',
    })
  }

  async deleteCountry(id: string): Promise<void> {
    return this.fetch<void>(`/countries/${id}`, {
      method: 'DELETE',
    })
  }

  // Company methods
  async getCompanies(): Promise<Company[]> {
    const result = await this.fetch<Company[]>('/companies')
    // Handle if response is wrapped in an object
    if (result && typeof result === 'object' && 'value' in result && Array.isArray(result.value)) {
      return result.value
    }
    // Handle if result is already an array
    return Array.isArray(result) ? result : []
  }

  async getCompany(id: string): Promise<Company | null> {
    return this.fetch<Company | null>(`/companies/${id}`)
  }

  async createCompany(company: Partial<Company>): Promise<Company> {
    return this.fetch<Company>('/companies', {
      method: 'POST',
      body: JSON.stringify(company),
    })
  }

  async updateCompany(id: string, company: Partial<Company>): Promise<Company> {
    return this.fetch<Company>(`/companies/${id}`, {
      method: 'PUT',
      body: JSON.stringify(company),
    })
  }

  async deleteCompany(id: string): Promise<void> {
    return this.fetch<void>(`/companies/${id}`, {
      method: 'DELETE',
    })
  }

  // Sales methods
  async getSales(): Promise<Sale[]> {
    return this.fetch<Sale[]>('/sales')
  }

  async getSalesReport(params: { startDate?: string; endDate?: string } = {}): Promise<SalesReportResponse> {
    const searchParams = new URLSearchParams()
    if (params.startDate) {
      searchParams.append('start_date', params.startDate)
    }
    if (params.endDate) {
      searchParams.append('end_date', params.endDate)
    }
    const queryString = searchParams.toString()
    return this.fetch<SalesReportResponse>(`/reports/sales${queryString ? `?${queryString}` : ''}`)
  }

  async getSale(id: string): Promise<Sale | null> {
    return this.fetch<Sale | null>(`/sales/${id}`)
  }

  async getSaleItems(saleId: string): Promise<SaleItem[]> {
    return this.fetch<SaleItem[]>(`/sales/${saleId}/items`)
  }

  async getNextSaleNumber(): Promise<string> {
    const response = await this.fetch<{ sale_number: string }>('/sales/next-sale-number')
    return response.sale_number
  }

  // Stock transaction methods
  async getStockTransactions(): Promise<StockTransaction[]> {
    return this.fetch<StockTransaction[]>('/stock-transactions')
  }

  async createStockTransaction(transaction: Partial<StockTransaction>): Promise<StockTransaction> {
    return this.fetch<StockTransaction>('/stock-transactions', {
      method: 'POST',
      body: JSON.stringify(transaction),
    })
  }

  async deleteStockTransaction(id: string): Promise<void> {
    return this.fetch<void>(`/stock-transactions/${id}`, {
      method: 'DELETE',
    })
  }

  async createSale(sale: Partial<Sale>): Promise<Sale> {
    return this.fetch<Sale>('/sales', {
      method: 'POST',
      body: JSON.stringify(sale),
    })
  }

  async createSaleItem(item: Partial<SaleItem>): Promise<SaleItem> {
    return this.fetch<SaleItem>('/sales/items', {
      method: 'POST',
      body: JSON.stringify(item),
    })
  }

  // Dashboard methods
  async getDashboardStats(): Promise<DashboardStats> {
    return this.fetch<DashboardStats>('/dashboard/stats')
  }

  // Health check
  async healthCheck(): Promise<{ status: string; database: string }> {
    return this.fetch<{ status: string; database: string }>('/health')
  }

  // New Stock Management Methods
  
  // Master Receive methods
  async createMasterReceive(receive: MasterReceiveCreate): Promise<MasterReceive> {
    return this.fetch<MasterReceive>('/master-receive', {
      method: 'POST',
      body: JSON.stringify(receive),
    })
  }

  async getMasterReceive(): Promise<MasterReceive[]> {
    return this.fetch<MasterReceive[]>('/master-receive')
  }

  // Receive Details methods
  async createReceiveDetails(detail: ReceiveDetailsCreate): Promise<ReceiveDetails> {
    return this.fetch<ReceiveDetails>('/receive-details', {
      method: 'POST',
      body: JSON.stringify(detail),
    })
  }

  async getReceiveDetails(): Promise<ReceiveDetails[]> {
    return this.fetch<ReceiveDetails[]>('/receive-details')
  }

  // Issue Master methods
  async createIssueMaster(issue: IssueMasterCreate): Promise<IssueMaster> {
    return this.fetch<IssueMaster>('/issue-master', {
      method: 'POST',
      body: JSON.stringify(issue),
    })
  }

  async getIssueMaster(): Promise<IssueMaster[]> {
    return this.fetch<IssueMaster[]>('/issue-master')
  }

  // Issue Details methods
  async createIssueDetails(detail: IssueDetailsCreate): Promise<IssueDetails> {
    return this.fetch<IssueDetails>('/issue-details', {
      method: 'POST',
      body: JSON.stringify(detail),
    })
  }

  async getIssueDetails(): Promise<IssueDetails[]> {
    return this.fetch<IssueDetails[]>('/issue-details')
  }

  // Comprehensive Stock Management methods
  async createOpeningStock(items: ReceiveDetailsCreate[]): Promise<StockManagementResponse> {
    return this.fetch<StockManagementResponse>('/stock-management/opening-stock', {
      method: 'POST',
      body: JSON.stringify(items),
    })
  }

  async createStockAdjustment(
    adjustmentType: 'write_on' | 'write_off',
    items: ReceiveDetailsCreate[]
  ): Promise<StockManagementResponse> {
    return this.fetch<StockManagementResponse>('/stock-management/adjustment', {
      method: 'POST',
      body: JSON.stringify({
        adjustment_type: adjustmentType,
        items: items,
      }),
    })
  }
}

// Purchase Order types
export interface PurchaseOrderItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  product_name?: string
  product_sku?: string
}

export interface PurchaseOrder {
  id: string
  po_number: string
  grn_number?: string
  supplier_id: string
  supplier_name?: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  amount_paid?: number
  amount_due?: number
  payment_method?: string
  store_id?: string
  chalan_no?: string
  chalan_date?: string
  created_by?: string
  entry_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: PurchaseOrderItem[]
  total_overall_due?: number
}

export interface PurchaseOrderCreate {
  supplier_id: string
  notes?: string
  store_id?: string
  chalan_no?: string
  chalan_date?: string
  items: PurchaseOrderItem[]
  amount_paid?: number
  amount_due?: number
  payment_method?: string
}

export interface PurchaseOrderUpdate {
  supplier_id?: string
  notes?: string
  store_id?: string
  chalan_no?: string
  chalan_date?: string
  items?: PurchaseOrderItem[]
  amount_paid?: number
  amount_due?: number
  payment_method?: string
}

// Accounts Module Types
export interface InitialCapital {
  id: string
  amount: number
  description?: string
  set_by: string
  created_at: string
  updated_at: string
}

export interface InitialCapitalCreate {
  amount: number
  description?: string
}

export interface AccountTransaction {
  id: string
  date: string
  description: string
  transaction_type: string
  amount: number
  balance_after: number
  reference_id?: string
  reference_type?: string
  customer_id?: string
  supplier_id?: string
  created_by?: string
  created_at: string
}

export interface Payment {
  id: string
  customer_id: string
  amount: number
  payment_date: string
  payment_method: string
  description?: string
  reference_number?: string
  created_by?: string
  created_at: string
  updated_at: string
  allocations?: Array<{ invoice_id: string; amount_applied: number }>
}

export interface PaymentCreate {
  customer_id: string
  amount: number
  payment_date?: string
  payment_method: string
  description?: string
  reference_number?: string
  invoice_ids?: string[]
}

export interface Expense {
  id: string
  amount: number
  description: string
  category?: string
  date: string
  created_by?: string
  created_at: string
}

export interface ExpenseCreate {
  amount: number
  description: string
  category?: string
  date?: string
}

export interface CashAdjustmentCreate {
  amount: number
  description: string
  adjustment_type: 'deposit' | 'withdrawal'
  date?: string
  /** When set (deposit), booked as customer payment + customer ledger; withdrawal stores customer_id for audit only */
  customer_id?: string
}

export interface AccountsSummary {
  current_balance: number
  initial_capital: number
  total_income: number
  total_expenses: number
  total_sales: number
  total_purchases: number
  total_customer_payments: number
  total_accounts_receivable: number
  total_accounts_payable: number
  profit_loss: number
  period_start?: string
  period_end?: string
}

export interface ProfitLoss {
  period_start: string
  period_end: string
  total_revenue: number
  cost_of_goods_sold: number
  gross_profit: number
  total_expenses: number
  net_profit: number
  opening_balance: number
  closing_balance: number
}

export interface CustomerDue {
  customer_id: string
  customer_name: string
  customer_phone?: string
  /** Gross receivable (unpaid invoices + opening balance) */
  total_due: number
  /** Prepaid deposits not yet applied */
  advance_balance?: number
  /** Amount still owed after netting advance */
  net_owed?: number
  /** Customer credit if advance exceeds gross due */
  credit_balance?: number
  invoice_count: number
  last_payment_date?: string
  last_sale_date?: string
}

// Create a singleton instance
export const apiClient = new ApiClient()

// Purchase Order methods
apiClient.createPurchaseOrder = async function(order: PurchaseOrderCreate): Promise<PurchaseOrder> {
  return this.fetch<PurchaseOrder>('/purchase-orders', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getPurchaseOrders = async function(): Promise<PurchaseOrder[]> {
  return this.fetch<PurchaseOrder[]>('/purchase-orders')
}

apiClient.getPurchaseOrder = async function(orderId: string): Promise<PurchaseOrder> {
  return this.fetch<PurchaseOrder>(`/purchase-orders/${orderId}`)
}

apiClient.updatePurchaseOrder = async function(orderId: string, order: PurchaseOrderUpdate): Promise<PurchaseOrder> {
  return this.fetch<PurchaseOrder>(`/purchase-orders/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  })
}

apiClient.approvePurchaseOrder = async function(orderId: string): Promise<PurchaseOrder> {
  return this.fetch<PurchaseOrder>(`/purchase-orders/${orderId}/approve`, {
    method: 'POST',
  })
}

apiClient.getNextPONumber = async function(): Promise<string> {
  const response = await this.fetch<{ po_number: string }>('/purchase-orders/next-po-number')
  return response.po_number
}

// Sales Return interfaces and methods
export interface SalesReturnItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  reason?: string
  product_name?: string
  product_sku?: string
}

export interface SalesReturn {
  id: string
  sr_number: string
  customer_id?: string
  customer_name?: string
  sale_id?: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: SalesReturnItem[]
}

export interface SalesReturnCreate {
  customer_id?: string
  customer_name?: string
  sale_id?: string
  notes?: string
  store_id?: string
  items: SalesReturnItem[]
}

export interface SalesReturnUpdate {
  customer_id?: string
  customer_name?: string
  sale_id?: string
  notes?: string
  store_id?: string
  items?: SalesReturnItem[]
}

apiClient.getNextSRNumber = async function(): Promise<string> {
  const response = await this.fetch<{ sr_number: string }>('/sales-returns/next-sr-number')
  return response.sr_number
}

export interface SupplierReturnItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price?: number
  reason?: string
  notes?: string
  product_name?: string
  product_sku?: string
}

export interface SupplierReturn {
  id: string
  return_number: string
  supplier_id: string
  supplier_name?: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: SupplierReturnItem[]
}

export interface SupplierReturnCreate {
  supplier_id: string
  store_id?: string
  notes?: string
  items: Array<{
    product_id: string
    quantity: number
    unit_price: number
    reason?: string
    notes?: string
  }>
}

export interface SupplierReturnUpdate {
  supplier_id?: string
  store_id?: string
  notes?: string
  items?: Array<{
    product_id: string
    quantity: number
    unit_price: number
    reason?: string
    notes?: string
  }>
}

apiClient.createSalesReturn = async function(order: SalesReturnCreate): Promise<SalesReturn> {
  return this.fetch<SalesReturn>('/sales-returns', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getSalesReturns = async function(): Promise<SalesReturn[]> {
  return this.fetch<SalesReturn[]>('/sales-returns')
}

apiClient.getSalesReturn = async function(orderId: string): Promise<SalesReturn> {
  return this.fetch<SalesReturn>(`/sales-returns/${orderId}`)
}

apiClient.updateSalesReturn = async function(orderId: string, order: SalesReturnUpdate): Promise<SalesReturn> {
  return this.fetch<SalesReturn>(`/sales-returns/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  })
}

apiClient.approveSalesReturn = async function(orderId: string): Promise<SalesReturn> {
  return this.fetch<SalesReturn>(`/sales-returns/${orderId}/approve`, {
    method: 'POST',
  })
}

apiClient.getNextSupplierReturnNumber = async function(): Promise<string> {
  const response = await this.fetch<{ return_number: string }>('/supplier-returns/next-number')
  return response.return_number
}

apiClient.createSupplierReturn = async function(order: SupplierReturnCreate): Promise<SupplierReturn> {
  return this.fetch<SupplierReturn>('/supplier-returns', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getSupplierReturns = async function(): Promise<SupplierReturn[]> {
  return this.fetch<SupplierReturn[]>('/supplier-returns')
}

apiClient.getSupplierReturn = async function(orderId: string): Promise<SupplierReturn> {
  return this.fetch<SupplierReturn>(`/supplier-returns/${orderId}`)
}

apiClient.updateSupplierReturn = async function(orderId: string, order: SupplierReturnUpdate): Promise<SupplierReturn> {
  return this.fetch<SupplierReturn>(`/supplier-returns/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  })
}

apiClient.approveSupplierReturn = async function(orderId: string): Promise<SupplierReturn> {
  return this.fetch<SupplierReturn>(`/supplier-returns/${orderId}/approve`, {
    method: 'POST',
  })
}

// Opening Stock interfaces and methods
export interface OpeningStockItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  product_name?: string
  product_sku?: string
}

export interface OpeningStock {
  id: string
  os_number: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: OpeningStockItem[]
}

export interface OpeningStockCreate {
  notes?: string
  store_id?: string
  items: OpeningStockItem[]
}

export interface OpeningStockUpdate {
  notes?: string
  items?: OpeningStockItem[]
}

apiClient.getNextOSNumber = async function(): Promise<string> {
  const response = await this.fetch<{ os_number: string }>('/opening-stocks/next-os-number')
  return response.os_number
}

apiClient.createOpeningStock = async function(order: OpeningStockCreate): Promise<OpeningStock> {
  return this.fetch<OpeningStock>('/opening-stocks', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getOpeningStocks = async function(): Promise<OpeningStock[]> {
  return this.fetch<OpeningStock[]>('/opening-stocks')
}

apiClient.getOpeningStock = async function(orderId: string): Promise<OpeningStock> {
  return this.fetch<OpeningStock>(`/opening-stocks/${orderId}`)
}

apiClient.updateOpeningStock = async function(orderId: string, order: OpeningStockUpdate): Promise<OpeningStock> {
  return this.fetch<OpeningStock>(`/opening-stocks/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  })
}

apiClient.approveOpeningStock = async function(orderId: string): Promise<OpeningStock> {
  return this.fetch<OpeningStock>(`/opening-stocks/${orderId}/approve`, {
    method: 'POST',
  })
}

// Transfer In interfaces and methods
export interface TransferInItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  product_name?: string
  product_sku?: string
}

export interface TransferIn {
  id: string
  ti_number: string
  from_store: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: TransferInItem[]
}

export interface TransferInCreate {
  from_store: string
  notes?: string
  store_id?: string
  items: TransferInItem[]
}

export interface TransferInUpdate {
  from_store?: string
  notes?: string
  items?: TransferInItem[]
}

apiClient.getNextTINumber = async function(): Promise<string> {
  const response = await this.fetch<{ ti_number: string }>('/transfer-ins/next-ti-number')
  return response.ti_number
}

apiClient.createTransferIn = async function(order: TransferInCreate): Promise<TransferIn> {
  return this.fetch<TransferIn>('/transfer-ins', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getTransferIns = async function(): Promise<TransferIn[]> {
  return this.fetch<TransferIn[]>('/transfer-ins')
}

apiClient.getTransferIn = async function(orderId: string): Promise<TransferIn> {
  return this.fetch<TransferIn>(`/transfer-ins/${orderId}`)
}

apiClient.updateTransferIn = async function(orderId: string, order: TransferInUpdate): Promise<TransferIn> {
  return this.fetch<TransferIn>(`/transfer-ins/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  })
}

apiClient.approveTransferIn = async function(orderId: string): Promise<TransferIn> {
  return this.fetch<TransferIn>(`/transfer-ins/${orderId}/approve`, {
    method: 'POST',
  })
}

// Stock Adjustment interfaces and methods
export interface StockAdjustmentItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  reason?: string
  product_name?: string
  product_sku?: string
}

export interface StockAdjustment {
  id: string
  sa_number: string
  adjustment_type: 'increase' | 'decrease'
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: StockAdjustmentItem[]
}

export interface StockAdjustmentCreate {
  adjustment_type: 'increase' | 'decrease'
  notes?: string
  store_id?: string
  items: StockAdjustmentItem[]
}

export interface StockAdjustmentUpdate {
  adjustment_type?: 'increase' | 'decrease'
  notes?: string
  items?: StockAdjustmentItem[]
}

apiClient.getNextSANumber = async function(): Promise<string> {
  const response = await this.fetch<{ sa_number: string }>('/stock-adjustments/next-sa-number')
  return response.sa_number
}

apiClient.createStockAdjustment = async function(order: StockAdjustmentCreate): Promise<StockAdjustment> {
  return this.fetch<StockAdjustment>('/stock-adjustments', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getStockAdjustments = async function(): Promise<StockAdjustment[]> {
  return this.fetch<StockAdjustment[]>('/stock-adjustments')
}

apiClient.getStockAdjustment = async function(orderId: string): Promise<StockAdjustment> {
  return this.fetch<StockAdjustment>(`/stock-adjustments/${orderId}`)
}

apiClient.updateStockAdjustment = async function(orderId: string, order: StockAdjustmentUpdate): Promise<StockAdjustment> {
  return this.fetch<StockAdjustment>(`/stock-adjustments/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  })
}

apiClient.approveStockAdjustment = async function(orderId: string): Promise<StockAdjustment> {
  return this.fetch<StockAdjustment>(`/stock-adjustments/${orderId}/approve`, {
    method: 'POST',
  })
}

// Misc Receive interfaces and methods
export interface MiscReceiveItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  product_name?: string
  product_sku?: string
}

export interface MiscReceive {
  id: string
  mr_number: string
  source?: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: MiscReceiveItem[]
}

export interface MiscReceiveCreate {
  source?: string
  notes?: string
  store_id?: string
  items: MiscReceiveItem[]
}

export interface MiscReceiveUpdate {
  source?: string
  notes?: string
  items?: MiscReceiveItem[]
}

export interface CustomerAccountSummary {
  customer_id: string
  customer_name?: string
  customer_phone?: string
  customer_email?: string
  balance: number
  advance_balance?: number
  /** Ledger: gross receivable (unpaid sales + opening) before netting advance */
  gross_due?: number | null
  total_sales: number
  total_payments: number
  last_transaction_at?: string
}

export interface CustomerAccountTransaction {
  id: string
  customer_id: string
  sale_id?: string
  transaction_type:
    | 'sale'
    | 'payment'
    | 'adjustment'
    | 'opening_balance'
    | 'advance_deposit'
    | 'advance_allocation'
    | 'advance_payment'
    | string
  amount: number
  balance_after: number
  /** Running net amount due after this row (gross receivable minus advance pool) */
  net_balance_after?: number | null
  reference_id?: string
  description?: string
  created_at: string
}

export interface CustomerLedgerResponse {
  customer: CustomerAccountSummary
  transactions: CustomerAccountTransaction[]
}

export interface CustomerPaymentRequest {
  customer_id: string
  amount: number
  reference_id?: string
  notes?: string
  sale_id?: string
}

export interface SupplierPaymentRequest {
  supplier_id: string
  amount: number
  reference_id?: string
  notes?: string
  purchase_order_id?: string
}

export interface SupplierAccountSummary {
  supplier_id: string
  supplier_name?: string
  supplier_phone?: string
  supplier_email?: string
  balance: number  // Total amount due (positive = we owe them)
  total_purchases: number
  total_payments: number
  last_transaction_at?: string
}

apiClient.getNextMRNumber = async function(): Promise<string> {
  const response = await this.fetch<{ mr_number: string }>('/misc-receives/next-mr-number')
  return response.mr_number
}

apiClient.createMiscReceive = async function(order: MiscReceiveCreate): Promise<MiscReceive> {
  return this.fetch<MiscReceive>('/misc-receives', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getMiscReceives = async function(): Promise<MiscReceive[]> {
  return this.fetch<MiscReceive[]>('/misc-receives')
}

apiClient.getMiscReceive = async function(orderId: string): Promise<MiscReceive> {
  return this.fetch<MiscReceive>(`/misc-receives/${orderId}`)
}

apiClient.updateMiscReceive = async function(orderId: string, order: MiscReceiveUpdate): Promise<MiscReceive> {
  return this.fetch<MiscReceive>(`/misc-receives/${orderId}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  })
}

apiClient.approveMiscReceive = async function(orderId: string): Promise<MiscReceive> {
  return this.fetch<MiscReceive>(`/misc-receives/${orderId}/approve`, {
    method: 'POST',
  })
}

// Transfer Out interfaces and methods
export interface TransferOutItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  product_name?: string
  product_sku?: string
}

export interface TransferOut {
  id: string
  to_number: string
  to_store: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: TransferOutItem[]
}

export interface TransferOutCreate {
  to_store: string
  notes?: string
  store_id?: string
  items: TransferOutItem[]
}

apiClient.getNextTONumber = async function(): Promise<string> {
  const response = await this.fetch<{ to_number: string }>('/transfer-outs/next-to-number')
  return response.to_number
}

apiClient.createTransferOut = async function(order: TransferOutCreate): Promise<TransferOut> {
  return this.fetch<TransferOut>('/transfer-outs', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getTransferOuts = async function(): Promise<TransferOut[]> {
  return this.fetch<TransferOut[]>('/transfer-outs')
}

apiClient.getTransferOut = async function(orderId: string): Promise<TransferOut> {
  return this.fetch<TransferOut>(`/transfer-outs/${orderId}`)
}

apiClient.approveTransferOut = async function(orderId: string): Promise<TransferOut> {
  return this.fetch<TransferOut>(`/transfer-outs/${orderId}/approve`, {
    method: 'POST',
  })
}

// Misc Issue interfaces and methods
export interface MiscIssueItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  issue_type?: string
  notes?: string
  product_name?: string
  product_sku?: string
}

export interface MiscIssue {
  id: string
  mi_number: string
  issue_type?: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: MiscIssueItem[]
}

export interface MiscIssueCreate {
  issue_type?: string
  notes?: string
  store_id?: string
  items: MiscIssueItem[]
}

apiClient.getNextMINumber = async function(): Promise<string> {
  const response = await this.fetch<{ mi_number: string }>('/misc-issues/next-mi-number')
  return response.mi_number
}

apiClient.createMiscIssue = async function(order: MiscIssueCreate): Promise<MiscIssue> {
  return this.fetch<MiscIssue>('/misc-issues', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getMiscIssues = async function(): Promise<MiscIssue[]> {
  return this.fetch<MiscIssue[]>('/misc-issues')
}

apiClient.getMiscIssue = async function(orderId: string): Promise<MiscIssue> {
  return this.fetch<MiscIssue>(`/misc-issues/${orderId}`)
}

apiClient.approveMiscIssue = async function(orderId: string): Promise<MiscIssue> {
  return this.fetch<MiscIssue>(`/misc-issues/${orderId}/approve`, {
    method: 'POST',
  })
}

// Production Out interfaces and methods
export interface ProductionOutItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  production_order?: string
  notes?: string
  product_name?: string
  product_sku?: string
}

export interface ProductionOut {
  id: string
  po_number: string
  production_order?: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: ProductionOutItem[]
}

export interface ProductionOutCreate {
  production_order?: string
  notes?: string
  store_id?: string
  items: ProductionOutItem[]
}

apiClient.getNextProductionOutNumber = async function(): Promise<string> {
  const response = await this.fetch<{ po_number: string }>('/production-outs/next-po-number')
  return response.po_number
}

apiClient.createProductionOut = async function(order: ProductionOutCreate): Promise<ProductionOut> {
  return this.fetch<ProductionOut>('/production-outs', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getProductionOuts = async function(): Promise<ProductionOut[]> {
  return this.fetch<ProductionOut[]>('/production-outs')
}

apiClient.getProductionOut = async function(orderId: string): Promise<ProductionOut> {
  return this.fetch<ProductionOut>(`/production-outs/${orderId}`)
}

apiClient.approveProductionOut = async function(orderId: string): Promise<ProductionOut> {
  return this.fetch<ProductionOut>(`/production-outs/${orderId}/approve`, {
    method: 'POST',
  })
}

// Purchase Return interfaces and methods
export interface PurchaseReturnItem {
  id?: string
  product_id: string
  quantity: number
  unit_price: number
  total_price: number
  reason?: string
  notes?: string
  product_name?: string
  product_sku?: string
}

export interface PurchaseReturn {
  id: string
  pr_number: string
  supplier_id?: string
  status: 'pending' | 'approved'
  notes?: string
  total_amount: number
  store_id?: string
  created_by?: string
  created_at: string
  updated_at: string
  approved_by?: string
  approved_at?: string
  items: PurchaseReturnItem[]
}

export interface PurchaseReturnCreate {
  supplier_id?: string
  notes?: string
  store_id?: string
  items: PurchaseReturnItem[]
}

apiClient.getNextPRNumber = async function(): Promise<string> {
  const response = await this.fetch<{ pr_number: string }>('/purchase-returns/next-pr-number')
  return response.pr_number
}

apiClient.createPurchaseReturn = async function(order: PurchaseReturnCreate): Promise<PurchaseReturn> {
  return this.fetch<PurchaseReturn>('/purchase-returns', {
    method: 'POST',
    body: JSON.stringify(order),
  })
}

apiClient.getPurchaseReturns = async function(): Promise<PurchaseReturn[]> {
  return this.fetch<PurchaseReturn[]>('/purchase-returns')
}

apiClient.getPurchaseReturn = async function(orderId: string): Promise<PurchaseReturn> {
  return this.fetch<PurchaseReturn>(`/purchase-returns/${orderId}`)
}

apiClient.approvePurchaseReturn = async function(orderId: string): Promise<PurchaseReturn> {
  return this.fetch<PurchaseReturn>(`/purchase-returns/${orderId}/approve`, {
    method: 'POST',
  })
}

apiClient.getCustomerAccounts = async function(): Promise<CustomerAccountSummary[]> {
  return this.fetch<CustomerAccountSummary[]>('/accounts/customers')
}

apiClient.getCustomerLedger = async function(customerId: string): Promise<CustomerLedgerResponse> {
  return this.fetch<CustomerLedgerResponse>(`/accounts/customers/${customerId}/ledger`)
}

apiClient.recordCustomerPayment = async function(payment: CustomerPaymentRequest): Promise<CustomerAccountTransaction> {
  return this.fetch<CustomerAccountTransaction>('/accounts/customer-payments', {
    method: 'POST',
    body: JSON.stringify(payment),
  })
}

apiClient.recordSupplierPayment = async function(payment: SupplierPaymentRequest): Promise<AccountTransaction> {
  return this.fetch<AccountTransaction>('/accounts/supplier-payments', {
    method: 'POST',
    body: JSON.stringify(payment),
  })
}

apiClient.getSupplierAccounts = async function(): Promise<SupplierAccountSummary[]> {
  return this.fetch<SupplierAccountSummary[]>('/accounts/suppliers')
}

apiClient.getSupplierLedger = async function(supplierId: string): Promise<AccountTransaction[]> {
  return this.fetch<AccountTransaction[]>(`/accounts/suppliers/${supplierId}/ledger`)
}

// Accounts Module Methods
apiClient.setInitialCapital = async function(capital: InitialCapitalCreate): Promise<InitialCapital> {
  return this.fetch<InitialCapital>('/accounts/initial-capital', {
    method: 'POST',
    body: JSON.stringify(capital),
  })
}

apiClient.getInitialCapital = async function(): Promise<InitialCapital | null> {
  try {
    return await this.fetch<InitialCapital>('/accounts/initial-capital')
  } catch (error: any) {
    if (error.status === 404) {
      return null
    }
    throw error
  }
}

apiClient.getAccountsSummary = async function(fromDate?: string, toDate?: string): Promise<AccountsSummary> {
  const params = new URLSearchParams()
  if (fromDate) params.append('from_date', fromDate)
  if (toDate) params.append('to_date', toDate)
  const query = params.toString()
  return this.fetch<AccountsSummary>(`/accounts/summary${query ? `?${query}` : ''}`)
}

apiClient.getAccountTransactions = async function(
  fromDate?: string,
  toDate?: string,
  transactionType?: string,
  limit = 100,
  offset = 0
): Promise<AccountTransaction[]> {
  const params = new URLSearchParams()
  if (fromDate) params.append('from_date', fromDate)
  if (toDate) params.append('to_date', toDate)
  if (transactionType) params.append('transaction_type', transactionType)
  params.append('limit', limit.toString())
  params.append('offset', offset.toString())
  return this.fetch<AccountTransaction[]>(`/accounts/transactions?${params.toString()}`)
}

apiClient.recordPayment = async function(payment: PaymentCreate): Promise<Payment> {
  return this.fetch<Payment>('/accounts/payments', {
    method: 'POST',
    body: JSON.stringify(payment),
  })
}

apiClient.recordExpense = async function(expense: ExpenseCreate): Promise<Expense> {
  return this.fetch<Expense>('/accounts/expenses', {
    method: 'POST',
    body: JSON.stringify(expense),
  })
}

apiClient.recordCashAdjustment = async function(adjustment: CashAdjustmentCreate): Promise<AccountTransaction> {
  return this.fetch<AccountTransaction>('/accounts/cash-adjustments', {
    method: 'POST',
    body: JSON.stringify(adjustment),
  })
}

apiClient.getProfitLoss = async function(fromDate: string, toDate: string): Promise<ProfitLoss> {
  return this.fetch<ProfitLoss>(`/accounts/profit-loss?from_date=${fromDate}&to_date=${toDate}`)
}

apiClient.getCustomerDues = async function(): Promise<CustomerDue[]> {
  return this.fetch<CustomerDue[]>('/accounts/customer-dues')
}

apiClient.postCustomerAdvanceDeposit = async function(body: {
  customer_id: string
  amount: number
  notes?: string
}): Promise<CustomerAccountTransaction> {
  return this.fetch<CustomerAccountTransaction>('/accounts/customer-advance', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

// User Management
export interface User {
  id: string
  full_name: string
  email: string
  username?: string
  phone?: string
  role: string
  status: string
  created_at: string
  updated_at: string
  created_by?: string
  updated_by?: string
}

export interface UserCreate {
  full_name: string
  email: string
  username: string
  password: string
  phone?: string
  role?: string
  status?: string
}

export interface UserUpdate {
  full_name?: string
  email?: string
  username?: string
  password?: string
  phone?: string
  role?: string
  status?: string
}

apiClient.getUsers = async function(): Promise<User[]> {
  return this.fetch<User[]>('/users')
}

apiClient.updateMyProfile = async function (data: ProfileSelfUpdate): Promise<Profile> {
  return this.fetch<Profile>('/auth/me', {
    method: 'PUT',
    body: JSON.stringify(data),
  })
}

apiClient.postCustomerOpeningDue = async function (data: {
  customer_id: string
  amount: number
  notes?: string
}): Promise<{ ok: boolean; message?: string }> {
  return this.fetch<{ ok: boolean; message?: string }>('/accounts/customer-opening-due', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

apiClient.postSupplierOpeningDue = async function (data: {
  supplier_id: string
  amount: number
  notes?: string
}): Promise<{ ok: boolean; message?: string }> {
  return this.fetch<{ ok: boolean; message?: string }>('/accounts/supplier-opening-due', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

apiClient.createUser = async function(user: UserCreate): Promise<User> {
  return this.fetch<User>('/users', {
    method: 'POST',
    body: JSON.stringify(user)
  })
}

apiClient.updateUser = async function(userId: string, user: UserUpdate): Promise<User> {
  return this.fetch<User>(`/users/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(user)
  })
}

apiClient.deleteUser = async function(userId: string): Promise<{ message: string }> {
  return this.fetch<{ message: string }>(`/users/${userId}`, {
    method: 'DELETE'
  })
}

// Export for compatibility with existing code
export default apiClient
