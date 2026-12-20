/**
 * Get a safe error message for client responses
 * In production, returns generic messages to avoid leaking sensitive information
 */
export const getSafeErrorMessage = (error: unknown, defaultMessage: string = 'An error occurred'): string => {
  if (process.env.NODE_ENV === 'production') {
    return defaultMessage;
  }
  
  // In development, return the actual error message
  if (error instanceof Error) {
    return error.message;
  }
  
  return String(error) || defaultMessage;
};

/**
 * Handle route errors consistently
 */
export const handleRouteError = (error: unknown, res: any, defaultMessage: string = 'An error occurred') => {
  console.error('Route error:', error);
  const safeMessage = getSafeErrorMessage(error, defaultMessage);
  res.status(500).json({ error: safeMessage });
};

