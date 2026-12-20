/**
 * Generic Medical API Service
 * Handles communication with external generic names API
 */

const EXTERNAL_API_BASE_URL = process.env.GENERIC_MEDICAL_API_URL || 'http://118.179.223.42:8080';
const EXTERNAL_API_EMAIL = process.env.GENERIC_MEDICAL_API_EMAIL || '';
const EXTERNAL_API_PASSWORD = process.env.GENERIC_MEDICAL_API_PASSWORD || '';
const EXTERNAL_API_TOKEN = process.env.GENERIC_MEDICAL_API_TOKEN || '';

// API base path for generic medical endpoints
// The user-provided URL is the web interface, so we need to find the actual API endpoints
// Common patterns: /api/product-setup/generic-name, /api/v1/generic-name, /api/generic-name

// Token cache
let cachedToken: string | null = null;
let tokenExpiry: number = 0;

/**
 * Check if the Generic Medical API is configured
 */
export function isApiConfigured(): boolean {
  return !!(EXTERNAL_API_TOKEN || (EXTERNAL_API_EMAIL && EXTERNAL_API_PASSWORD));
}

/**
 * Login to external API and get JWT token
 */
async function getAuthToken(): Promise<string> {
  // Return cached token if still valid (with 5 minute buffer)
  if (cachedToken && Date.now() < tokenExpiry - 5 * 60 * 1000) {
    return cachedToken;
  }

  // If explicit token is provided in env, use it
  if (EXTERNAL_API_TOKEN) {
    cachedToken = EXTERNAL_API_TOKEN;
    tokenExpiry = Date.now() + 3600 * 1000; // Assume 1 hour expiry
    return cachedToken;
  }

  // Otherwise, login with email/password
  if (!EXTERNAL_API_EMAIL || !EXTERNAL_API_PASSWORD) {
    throw new Error('Either GENERIC_MEDICAL_API_TOKEN or GENERIC_MEDICAL_API_EMAIL and GENERIC_MEDICAL_API_PASSWORD must be set in environment variables');
  }

  try {
    // Try different possible login endpoints (API endpoints, not web URLs)
    const possibleLoginUrls = [
      `${EXTERNAL_API_BASE_URL}/api/auth/login`,
      `${EXTERNAL_API_BASE_URL}/api/v1/auth/login`,
      `${EXTERNAL_API_BASE_URL}/api/login`,
      `${EXTERNAL_API_BASE_URL}/api/v1/login`,
      `${EXTERNAL_API_BASE_URL}/auth/login`,
      `${EXTERNAL_API_BASE_URL}/login`,
    ];

    let lastError: Error | null = null;
    
    for (const loginUrl of possibleLoginUrls) {
      try {
        console.log(`Trying login URL: ${loginUrl}`);
        const response = await fetch(loginUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: EXTERNAL_API_EMAIL,
            password: EXTERNAL_API_PASSWORD,
          }),
        });

        if (response.ok) {
          const data = await response.json();
          // Handle different response formats (access_token or token)
          cachedToken = data.access_token || data.token || data.jwt;
          if (!cachedToken) {
            throw new Error('No token received in login response');
          }
          // Set expiry (default 1 hour if not provided)
          tokenExpiry = Date.now() + (data.expires_in || 3600) * 1000;
          console.log(`Successfully authenticated using: ${loginUrl}`);
          return cachedToken;
        } else {
          lastError = new Error(`Login failed: ${response.status} ${response.statusText}`);
          console.log(`Login failed at ${loginUrl}: ${response.status} ${response.statusText}`);
        }
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        console.log(`Error trying ${loginUrl}:`, lastError.message);
        continue;
      }
    }

    // If all login attempts failed, throw the last error
    throw lastError || new Error('All login attempts failed');
  } catch (error) {
    console.error('Error logging in to external API:', error);
    throw new Error(`Failed to authenticate with external API: ${error instanceof Error ? error.message : String(error)}`);
  }
}

interface GenericNameItem {
  generic_name_id: number;
  generic_name: string;
  therapeutic_class?: string;
  status: number;
  status_label?: string;
  total_products?: number;
  total_barcodes?: number;
  active_products?: number;
  active_barcodes?: number;
}

interface GenericNamesResponse {
  items: GenericNameItem[];
  total: number;
  skip: number;
  limit: number;
}

/**
 * Fetch generic names from external API
 */
export async function fetchGenericNames(options: {
  search?: string;
  status?: number;
  limit?: number;
  skip?: number;
} = {}): Promise<GenericNamesResponse> {
  const params = new URLSearchParams();
  
  if (options.search) {
    params.append('search', options.search);
  }
  if (options.status !== undefined) {
    params.append('status', options.status.toString());
  }
  if (options.limit) {
    params.append('limit', options.limit.toString());
  } else {
    params.append('limit', '100');
  }
  if (options.skip) {
    params.append('skip', options.skip.toString());
  }
  
  // Try different possible API endpoint structures
  // The web URL is http://118.179.223.42:8080/product-setup/generic-name
  // So the API endpoints are likely:
  const possibleEndpoints = [
    `${EXTERNAL_API_BASE_URL}/api/product-setup/generic-name`,  // /api/product-setup/generic-name
    `${EXTERNAL_API_BASE_URL}/api/v1/product-setup/generic-name`,  // /api/v1/product-setup/generic-name
    `${EXTERNAL_API_BASE_URL}/api/generic-name`,  // /api/generic-name
    `${EXTERNAL_API_BASE_URL}/api/v1/generic-name`,  // /api/v1/generic-name
    `${EXTERNAL_API_BASE_URL}/api/generic-medical/generic-name`,  // /api/generic-medical/generic-name
    `${EXTERNAL_API_BASE_URL}/api/v1/generic-medical/generic-name`,  // /api/v1/generic-medical/generic-name
  ];
  
  // Get authentication token (if available)
  let token: string | null = null;
  let useBasicAuth = false;
  
  try {
    token = await getAuthToken();
  } catch (authError) {
    // If JWT authentication fails, try Basic Auth
    console.warn('JWT authentication failed, trying Basic Auth:', authError);
    useBasicAuth = true;
  }
  
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else if (useBasicAuth && EXTERNAL_API_EMAIL && EXTERNAL_API_PASSWORD) {
    // Use Basic Authentication as fallback
    const basicAuth = Buffer.from(`${EXTERNAL_API_EMAIL}:${EXTERNAL_API_PASSWORD}`).toString('base64');
    headers['Authorization'] = `Basic ${basicAuth}`;
  }

  // Try each endpoint until one works
  let lastError: Error | null = null;
  const queryString = params.toString() ? '?' + params.toString() : '';
  
  for (const baseUrl of possibleEndpoints) {
    const url = `${baseUrl}${queryString}`;
    
    try {
      console.log(`Trying endpoint: ${url}`);
      console.log(`Using headers:`, { ...headers, Authorization: headers.Authorization ? '***' : 'none' });
      
      const response = await fetch(url, {
        method: 'GET',
        headers,
      });

    // Check content type before parsing
    const contentType = response.headers.get('content-type') || '';
    const responseText = await response.text();
    
    console.log(`Response status: ${response.status}`);
    console.log(`Response content-type: ${contentType}`);
    console.log(`Response preview (first 500 chars):`, responseText.substring(0, 500));

    if (!response.ok) {
      console.error(`API Error Response (${response.status}):`, responseText.substring(0, 1000));
      
      if (response.status === 429) {
        throw new Error('Too Many Requests: The external API rate limit has been exceeded. Please wait a moment before trying again.');
      }
      
      // If response is HTML, provide a more helpful error
      if (contentType.includes('text/html')) {
        throw new Error(`External API returned HTML page (likely an error page). Status: ${response.status} ${response.statusText}. The endpoint may not exist or authentication failed.`);
      }
      
      throw new Error(`External API error: ${response.status} ${response.statusText}. Response: ${responseText.substring(0, 200)}`);
    }

      // Check if response is HTML (shouldn't happen with 200 status, but just in case)
      if (contentType.includes('text/html')) {
        console.warn(`Endpoint ${url} returned HTML, trying next endpoint...`);
        lastError = new Error('External API returned HTML instead of JSON. The endpoint may be incorrect or the API structure has changed.');
        continue; // Try next endpoint
      }

      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.warn(`Failed to parse JSON from ${url}, trying next endpoint...`);
        lastError = new Error(`Failed to parse API response as JSON. Response preview: ${responseText.substring(0, 200)}`);
        continue; // Try next endpoint
      }
      
      // Success! Return the data
      console.log(`Successfully fetched from endpoint: ${url}`);
      
      // Handle different response formats
      // If the API returns data directly as an array, wrap it in the expected format
      if (Array.isArray(data)) {
        return {
          items: data,
          total: data.length,
          skip: options.skip || 0,
          limit: options.limit || 100,
        };
      }
      
      // If the API returns data in a different structure, try to adapt it
      if (data.data && Array.isArray(data.data)) {
        return {
          items: data.data,
          total: data.total || data.data.length,
          skip: data.skip || options.skip || 0,
          limit: data.limit || options.limit || 100,
        };
      }
      
      return data;
    } catch (error) {
      console.warn(`Error with endpoint ${url}:`, error instanceof Error ? error.message : String(error));
      lastError = error instanceof Error ? error : new Error(String(error));
      continue; // Try next endpoint
    }
  }
  
  // If all endpoints failed, throw the last error
  console.error('All endpoint attempts failed');
  throw lastError || new Error('Failed to fetch generic names from any endpoint');
}

/**
 * Get a specific generic name by ID with barcodes
 */
export async function fetchGenericNameById(genericNameId: number): Promise<GenericNameItem> {
  // Try different possible API endpoint structures for getting by ID
  const possibleEndpoints = [
    `${EXTERNAL_API_BASE_URL}/api/product-setup/generic-name/${genericNameId}`,
    `${EXTERNAL_API_BASE_URL}/api/v1/product-setup/generic-name/${genericNameId}`,
    `${EXTERNAL_API_BASE_URL}/api/generic-name/${genericNameId}`,
    `${EXTERNAL_API_BASE_URL}/api/v1/generic-name/${genericNameId}`,
    `${EXTERNAL_API_BASE_URL}/api/generic-medical/generic-name/${genericNameId}`,
    `${EXTERNAL_API_BASE_URL}/api/v1/generic-medical/generic-name/${genericNameId}`,
  ];
  
  // Get authentication token (if available)
  let token: string | null = null;
  let useBasicAuth = false;
  
  try {
    token = await getAuthToken();
  } catch (authError) {
    // If JWT authentication fails, try Basic Auth
    console.warn('JWT authentication failed, trying Basic Auth:', authError);
    useBasicAuth = true;
  }
  
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else if (useBasicAuth && EXTERNAL_API_EMAIL && EXTERNAL_API_PASSWORD) {
    // Use Basic Authentication as fallback
    const basicAuth = Buffer.from(`${EXTERNAL_API_EMAIL}:${EXTERNAL_API_PASSWORD}`).toString('base64');
    headers['Authorization'] = `Basic ${basicAuth}`;
  }

  // Try each endpoint until one works
  let lastError: Error | null = null;
  
  for (const url of possibleEndpoints) {
    try {
      console.log(`Trying endpoint: ${url}`);
      console.log(`Using headers:`, { ...headers, Authorization: headers.Authorization ? '***' : 'none' });
      
      const response = await fetch(url, {
        method: 'GET',
        headers,
      });

    // Check content type before parsing
    const contentType = response.headers.get('content-type') || '';
    const responseText = await response.text();
    
    console.log(`Response status: ${response.status}`);
    console.log(`Response content-type: ${contentType}`);

    if (!response.ok) {
      console.error(`API Error Response (${response.status}):`, responseText.substring(0, 1000));
      
      if (response.status === 429) {
        throw new Error('Too Many Requests: The external API rate limit has been exceeded. Please wait a moment before trying again.');
      }
      if (response.status === 404) {
        throw new Error(`Generic name with ID ${genericNameId} not found`);
      }
      
      // If response is HTML, provide a more helpful error
      if (contentType.includes('text/html')) {
        throw new Error(`External API returned HTML page (likely an error page). Status: ${response.status} ${response.statusText}. The endpoint may not exist or authentication failed.`);
      }
      
      throw new Error(`External API error: ${response.status} ${response.statusText}. Response: ${responseText.substring(0, 200)}`);
    }

      // Check if response is HTML
      if (contentType.includes('text/html')) {
        console.warn(`Endpoint ${url} returned HTML, trying next endpoint...`);
        lastError = new Error('External API returned HTML instead of JSON. The endpoint may be incorrect or the API structure has changed.');
        continue; // Try next endpoint
      }

      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.warn(`Failed to parse JSON from ${url}, trying next endpoint...`);
        lastError = new Error(`Failed to parse API response as JSON. Response preview: ${responseText.substring(0, 200)}`);
        continue; // Try next endpoint
      }
      
      // Success! Return the data
      console.log(`Successfully fetched from endpoint: ${url}`);
      return data;
    } catch (error) {
      console.warn(`Error with endpoint ${url}:`, error instanceof Error ? error.message : String(error));
      lastError = error instanceof Error ? error : new Error(String(error));
      continue; // Try next endpoint
    }
  }
  
  // If all endpoints failed, throw the last error
  console.error(`All endpoint attempts failed for generic name ID ${genericNameId}`);
  throw lastError || new Error(`Failed to fetch generic name ${genericNameId} from any endpoint`);
}

