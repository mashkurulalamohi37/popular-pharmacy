# Quick Login Fix

## The Real Problem

You're getting **401 Invalid credentials** - this means:
1. ✅ Server IS running
2. ✅ CORS might be working (request reached server)
3. ❌ **NO USER EXISTS in the database**

## Solution: Create a User

### Option 1: Use Signup Form (Easiest)
1. Go to `http://localhost:5174/auth`
2. Click the **"Sign Up"** tab
3. Fill in:
   - **Name**: Admin User
   - **Email**: admin@example.com
   - **Password**: admin123 (or any password 6+ characters)
4. Click **"Sign Up"**
5. Now go back to **"Sign In"** tab and login with those credentials

### Option 2: Create User via Script
```bash
cd server
node scripts/create_test_user.js
```

Default credentials:
- **Email**: admin@example.com
- **Password**: admin123
- **Role**: admin

### Option 3: Check Browser Console
1. Open DevTools (F12)
2. Go to Console tab
3. Try to login
4. Look for the ACTUAL error:
   - If you see **CORS error** → Server needs restart
   - If you see **"Invalid credentials"** → No user exists, use Signup
   - If you see **"Failed to fetch"** → Server not running

## Test Login

After creating a user, try:
- **Email**: admin@example.com
- **Password**: admin123

## Still Not Working?

1. **Check server is running:**
   ```bash
   curl http://localhost:3001/api/health
   ```

2. **Check browser console** for the exact error message

3. **Check Network tab:**
   - Look at `/api/auth/signin` request
   - Check if it's blocked (red) or returns 401 (yellow)
   - Check response headers for `Access-Control-Allow-Origin`

4. **Clear browser cache** or use incognito mode

