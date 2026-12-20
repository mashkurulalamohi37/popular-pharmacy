// API Client to replace Supabase
import { apiClient, auth } from '@/lib/api-client';

// For backward compatibility, export as supabase-like interface
export const supabase = {
  auth,
  
  from: (table: string) => {
    // Map table names to API endpoints
    const endpointMap: Record<string, string> = {
      'batches': '/inventory/batches',
      'locations': '/inventory/locations',
      'medicines': '/inventory/medicines',
      'sales': '/sales',
      'customers': '/customers',
      'suppliers': '/purchasing/suppliers',
      'supplier_returns': '/stock/supplier-returns',
      'profiles': '/users',
      'user_roles': '/users/roles',
      'supplier_return_items': '/stock/supplier-return-items',
    };

    const endpoint = endpointMap[table] || `/${table}`;

    return {
      select: (columns = '*') => {
        let queryParams = new URLSearchParams();
        
        return {
          order: (column: string, options?: { ascending?: boolean }) => {
            queryParams.append('order', column);
            if (options?.ascending === false) {
              queryParams.append('orderDir', 'desc');
            }
            const url = `${endpoint}?${queryParams.toString()}`;
            return Promise.resolve().then(async () => {
              try {
                const data = await apiClient.get<any[]>(url);
                return { data, error: null };
              } catch (error: any) {
                return { data: null, error };
              }
            });
          },
          eq: (column: string, value: any) => {
            queryParams.append(column, value);
            const chainable = {
              eq: (col: string, val: any) => {
                queryParams.append(col, val);
                return chainable;
              },
              in: (col: string, vals: any[]) => {
                queryParams.append(col, vals.join(','));
                return chainable;
              },
              single: async () => {
                const url = `${endpoint}?${queryParams.toString()}`;
                const data = await apiClient.get<any[]>(url);
                return { data: data[0] || null, error: null };
              },
              order: (col: string, options?: { ascending?: boolean }) => {
                queryParams.append('order', col);
                if (options?.ascending === false) {
                  queryParams.append('orderDir', 'desc');
                }
                const url = `${endpoint}?${queryParams.toString()}`;
                return {
                  then: async (resolve?: (result: any) => any) => {
                    try {
                      const data = await apiClient.get<any[]>(url);
                      const result = { data, error: null };
                      return resolve ? resolve(result) : Promise.resolve(result);
                    } catch (error: any) {
                      const result = { data: null, error };
                      return resolve ? resolve(result) : Promise.resolve(result);
                    }
                  }
                };
              },
              then: async (resolve?: (result: any) => any) => {
                const url = `${endpoint}?${queryParams.toString()}`;
                try {
                  const data = await apiClient.get<any[]>(url);
                  const result = { data, error: null };
                  return resolve ? resolve(result) : Promise.resolve(result);
                } catch (error: any) {
                  const result = { data: null, error };
                  return resolve ? resolve(result) : Promise.resolve(result);
                }
              }
            };
            return chainable;
          },
          in: (column: string, values: any[]) => {
            queryParams.append(column, values.join(','));
            const chainable = {
              eq: (col: string, val: any) => {
                queryParams.append(col, val);
                return chainable;
              },
              gt: (col: string, val: any) => {
                queryParams.append(`${col}_gt`, val);
                return chainable;
              },
              gte: (col: string, val: any) => {
                queryParams.append(`${col}_gte`, val);
                return chainable;
              },
              lt: (col: string, val: any) => {
                queryParams.append(`${col}_lt`, val);
                return chainable;
              },
              lte: (col: string, val: any) => {
                queryParams.append(`${col}_lte`, val);
                return chainable;
              },
              order: (col: string, options?: { ascending?: boolean }) => {
                queryParams.append('order', col);
                if (options?.ascending === false) {
                  queryParams.append('orderDir', 'desc');
                }
                const url = `${endpoint}?${queryParams.toString()}`;
                return {
                  then: async (resolve?: (result: any) => any) => {
                    try {
                      const data = await apiClient.get<any[]>(url);
                      const result = { data, error: null };
                      return resolve ? resolve(result) : Promise.resolve(result);
                    } catch (error: any) {
                      const result = { data: null, error };
                      return resolve ? resolve(result) : Promise.resolve(result);
                    }
                  }
                };
              },
              then: async (resolve?: (result: any) => any) => {
                const url = `${endpoint}?${queryParams.toString()}`;
                try {
                  const data = await apiClient.get<any[]>(url);
                  const result = { data, error: null };
                  return resolve ? resolve(result) : Promise.resolve(result);
                } catch (error: any) {
                  const result = { data: null, error };
                  return resolve ? resolve(result) : Promise.resolve(result);
                }
              }
            };
            return chainable;
          },
          gt: (column: string, value: any) => {
            queryParams.append(`${column}_gt`, value);
            const chainable = {
              gt: (col: string, val: any) => {
                queryParams.append(`${col}_gt`, val);
                return chainable;
              },
              gte: (col: string, val: any) => {
                queryParams.append(`${col}_gte`, val);
                return chainable;
              },
              lt: (col: string, val: any) => {
                queryParams.append(`${col}_lt`, val);
                return chainable;
              },
              lte: (col: string, val: any) => {
                queryParams.append(`${col}_lte`, val);
                return chainable;
              },
              eq: (col: string, val: any) => {
                queryParams.append(col, val);
                return chainable;
              },
              order: (col: string, options?: { ascending?: boolean }) => {
                queryParams.append('order', col);
                if (options?.ascending === false) {
                  queryParams.append('orderDir', 'desc');
                }
                const url = `${endpoint}?${queryParams.toString()}`;
                return Promise.resolve().then(async () => {
                  try {
                    const data = await apiClient.get<any[]>(url);
                    return { data, error: null };
                  } catch (error: any) {
                    return { data: null, error };
                  }
                });
              },
              then: async (onFulfilled?: (result: any) => any, onRejected?: (error: any) => any) => {
                const url = `${endpoint}?${queryParams.toString()}`;
                try {
                  const data = await apiClient.get<any[]>(url);
                  const result = { data, error: null };
                  return onFulfilled ? onFulfilled(result) : Promise.resolve(result);
                } catch (error: any) {
                  const result = { data: null, error };
                  if (onRejected) {
                    return onRejected(error);
                  }
                  return Promise.resolve(result);
                }
              }
            };
            return chainable;
          },
          gte: (column: string, value: any) => {
            queryParams.append(`${column}_gte`, value);
            const chainable = {
              gt: (col: string, val: any) => {
                queryParams.append(`${col}_gt`, val);
                return chainable;
              },
              gte: (col: string, val: any) => {
                queryParams.append(`${col}_gte`, val);
                return chainable;
              },
              lt: (col: string, val: any) => {
                queryParams.append(`${col}_lt`, val);
                return chainable;
              },
              lte: (col: string, val: any) => {
                queryParams.append(`${col}_lte`, val);
                return chainable;
              },
              eq: (col: string, val: any) => {
                queryParams.append(col, val);
                return chainable;
              },
              order: (col: string, options?: { ascending?: boolean }) => {
                queryParams.append('order', col);
                if (options?.ascending === false) {
                  queryParams.append('orderDir', 'desc');
                }
                const url = `${endpoint}?${queryParams.toString()}`;
                return Promise.resolve().then(async () => {
                  try {
                    const data = await apiClient.get<any[]>(url);
                    return { data, error: null };
                  } catch (error: any) {
                    return { data: null, error };
                  }
                });
              },
              then: async (onFulfilled?: (result: any) => any, onRejected?: (error: any) => any) => {
                const url = `${endpoint}?${queryParams.toString()}`;
                try {
                  const data = await apiClient.get<any[]>(url);
                  const result = { data, error: null };
                  return onFulfilled ? onFulfilled(result) : Promise.resolve(result);
                } catch (error: any) {
                  const result = { data: null, error };
                  if (onRejected) {
                    return onRejected(error);
                  }
                  return Promise.resolve(result);
                }
              }
            };
            return chainable;
          },
          lte: (column: string, value: any) => {
            queryParams.append(`${column}_lte`, value);
            const chainable = {
              gt: (col: string, val: any) => {
                queryParams.append(`${col}_gt`, val);
                return chainable;
              },
              gte: (col: string, val: any) => {
                queryParams.append(`${col}_gte`, val);
                return chainable;
              },
              lt: (col: string, val: any) => {
                queryParams.append(`${col}_lt`, val);
                return chainable;
              },
              lte: (col: string, val: any) => {
                queryParams.append(`${col}_lte`, val);
                return chainable;
              },
              eq: (col: string, val: any) => {
                queryParams.append(col, val);
                return chainable;
              },
              order: (col: string, options?: { ascending?: boolean }) => {
                queryParams.append('order', col);
                if (options?.ascending === false) {
                  queryParams.append('orderDir', 'desc');
                }
                const url = `${endpoint}?${queryParams.toString()}`;
                return {
                  then: async (resolve?: (result: any) => any) => {
                    try {
                      const data = await apiClient.get<any[]>(url);
                      const result = { data, error: null };
                      return resolve ? resolve(result) : Promise.resolve(result);
                    } catch (error: any) {
                      const result = { data: null, error };
                      return resolve ? resolve(result) : Promise.resolve(result);
                    }
                  }
                };
              },
              then: async (resolve?: (result: any) => any) => {
                const url = `${endpoint}?${queryParams.toString()}`;
                try {
                  const data = await apiClient.get<any[]>(url);
                  const result = { data, error: null };
                  return resolve ? resolve(result) : Promise.resolve(result);
                } catch (error: any) {
                  const result = { data: null, error };
                  return resolve ? resolve(result) : Promise.resolve(result);
                }
              }
            };
            return chainable;
          },
          then: async (onFulfilled?: (result: any) => any, onRejected?: (error: any) => any) => {
            const url = queryParams.toString() ? `${endpoint}?${queryParams.toString()}` : endpoint;
            try {
              const data = await apiClient.get<any[]>(url);
              const result = { data, error: null };
              return onFulfilled ? onFulfilled(result) : Promise.resolve(result);
            } catch (error: any) {
              const result = { data: null, error };
              if (onRejected) {
                return onRejected(error);
              }
              return Promise.resolve(result);
            }
          }
        };
        
        return selectReturn;
      },
      insert: (values: any) => {
        return {
          select: (columns = '*') => ({
            single: async () => {
              const data = await apiClient.post<any>(endpoint, Array.isArray(values) ? values[0] : values);
              return { data, error: null };
            }
          }),
          then: async (callback: (result: any) => any) => {
            const data = await apiClient.post<any>(endpoint, values);
            return callback({ data, error: null });
          }
        };
      },
      update: (values: any) => {
        return {
          eq: (column: string, value: any) => ({
            then: async (callback: (result: any) => any) => {
              const url = `${endpoint}?${column}=${value}`;
              const data = await apiClient.patch<any>(url, values);
              return callback({ data, error: null });
            }
          })
        };
      },
      delete: () => ({
        eq: (column: string, value: any) => ({
          then: async (callback: (result: any) => any) => {
            const url = `${endpoint}?${column}=${value}`;
            await apiClient.delete(url);
            return callback({ data: null, error: null });
          }
        })
      })
    };
  },
  
  channel: (name: string) => ({
    on: (event: string, options: any, callback: () => void) => ({
      subscribe: () => {
        // Real-time subscriptions not implemented yet
        // Could use WebSockets or polling
        return { unsubscribe: () => {} };
      }
    }),
    subscribe: () => ({
      unsubscribe: () => {}
    })
  }),
  
  removeChannel: (channel: any) => {
    // Channel removal
  }
};

export default supabase;

