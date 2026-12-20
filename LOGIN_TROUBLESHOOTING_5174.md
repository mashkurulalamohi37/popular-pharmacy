# Login Troubleshooting for Port 5174

## Issue
Cannot login at `http://localhost:5174/auth`

## Fixes Applied

### 1. CORS Configuration Updated
- Added `http://localhost:5174` and `http://127.0.0.1:5174` to allowed origins
- CORS preflight requests are now working correctly (returns 204)

### 2. Error Message Matching Fixed
- Frontend was checking for "Invalid login credentials" but backend returns "Invalid credentials"
- Updated frontend to check for both error messages
- Added better error handling for network failures

## Testing Steps

### 1. Verify Backend is Running
```bash
cd server
npm run dev
```

The server should be running on `http://localhost:3001`

### 2. Verify Frontend is Running
The frontend should be running on `http://localhost:5174`

### 3. Check for Test Users
You need a user account to login. If you don't have one, create a test user:

```bash
cd server
npm run create-test-user
```

Or manually create a user using the signup form at `http://localhost:5174/auth`

### 4. Test Login
1. Go to `http://localhost:5174/auth`
2. Enter your email and password
3. Click "Sign In"

## Common Issues

### Issue: "Invalid email or password"
**Solution:** 
- Verify the user exists in the database
- Check that the password is correct
- Ensure email is in lowercase (backend normalizes to lowercase)

### Issue: "Backend server is not running"
**Solution:**
- Start the backend: `cd server && npm run dev`
- Verify it's running on port 3001
- Check browser console for CORS errors

### Issue: CORS Errors
**Solution:**
- The CORS configuration has been updated to include port 5174
- Restart the backend server to apply changes
- Clear browser cache or use incognito mode

### Issue: Network Errors
**Solution:**
- Check that both frontend and backend are running
- Verify the API URL in `src/lib/api-client.ts` is `http://localhost:3001/api`
- Check browser console for specific error messages

## Creating a Test User

### Option 1: Use Signup Form
1. Go to `http://localhost:5174/auth`
2. Click on the "Sign Up" tab
3. Fill in:
   - Name
   - Email (e.g., `test@example.com`)
   - Password (at least 6 characters)
4. Click "Sign Up"

### Option 2: Use Script
```bash
cd server
node scripts/create_test_user.js
```

Then edit the script to add your test user:
```javascript
createTestUser('test@example.com', 'password123', 'Test User', 'cashier');
```

### Option 3: Direct Database Query
If you have database access:
```sql
-- Check existing users
SELECT u.email, p.display_name, ur.role 
FROM auth.users u
LEFT JOIN public.profiles p ON u.id = p.user_id
LEFT JOIN public.user_roles ur ON u.id = ur.user_id;

-- Create a test user (you'll need to hash the password)
-- Use the signup endpoint or script instead
```

## Debugging

### Check Browser Console
1. Open DevTools (F12)
2. Go to Console tab
3. Look for:
   - CORS errors
   - Network errors
   - API errors
   - Authentication errors

### Check Network Tab
1. Open DevTools (F12)
2. Go to Network tab
3. Try to login
4. Look for:
   - OPTIONS request (preflight) - should return 204
   - POST to `/api/auth/signin` - check status and response
   - Check response headers for CORS headers

### Check Backend Logs
Look at the terminal where the backend is running for:
- Request logs
- Error messages
- Database connection issues

## Expected Behavior

1. **Successful Login:**
   - User is redirected to dashboard (`/`)
   - Token is stored in localStorage or sessionStorage
   - User data is loaded

2. **Failed Login:**
   - Error toast appears with specific message
   - User stays on login page
   - Form fields remain filled (if "Remember Me" was checked)

## Next Steps

If login still doesn't work:
1. Check browser console for specific errors
2. Check backend logs for request details
3. Verify database connection
4. Test with a fresh user account
5. Try in incognito mode to rule out cache issues

