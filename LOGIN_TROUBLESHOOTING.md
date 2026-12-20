# Login Troubleshooting Guide

## Common Login Issues and Solutions

### 1. Backend Server Not Running

**Symptoms:**
- "Cannot connect to server" error
- "Backend server is not running" message
- Network errors in browser console

**Solution:**
```bash
cd server
npm run dev
```

Verify server is running:
- Check terminal for: "Server running on port 3001"
- Test: `http://localhost:3001/api/health`

---

### 2. CORS Errors

**Symptoms:**
- "CORS request blocked" error
- "Invalid or missing response headers" error

**Solution:**
- ✅ CORS configuration has been fixed
- Restart backend server after CORS fix
- Clear browser cache
- Hard refresh (Ctrl+Shift+R)

---

### 3. Database Connection Issues

**Symptoms:**
- "Database connection failed" error
- "ECONNREFUSED" error
- "Password authentication failed" error

**Solution:**
1. **Check PostgreSQL is running:**
   ```bash
   # Windows
   Get-Service -Name postgresql*
   
   # Or check Docker
   docker ps
   ```

2. **Verify database credentials in `server/.env`:**
   ```env
   DB_HOST=localhost
   DB_PORT=5432
   DB_NAME=mediflow
   DB_USER=postgres
   DB_PASSWORD=postgres
   ```

3. **Test database connection:**
   ```bash
   psql -h localhost -U postgres -d mediflow
   ```

---

### 4. User Doesn't Exist

**Symptoms:**
- "Invalid credentials" error
- Login fails but no other errors

**Solution:**
1. **Create a new account** using Sign Up
2. **Or create admin user via script:**
   ```bash
   cd server
   # Check if create_admin script exists
   ```

---

### 5. Invalid Credentials

**Symptoms:**
- "Invalid email or password" error
- Login form shows error

**Solution:**
1. **Verify email format:** Must be valid email (e.g., `user@example.com`)
2. **Check password:** Must be at least 6 characters
3. **Try Sign Up** to create a new account
4. **Check database** to see if user exists:
   ```sql
   SELECT email FROM auth.users;
   ```

---

### 6. Token/Response Format Issues

**Symptoms:**
- Login appears to work but user not logged in
- Token not saved
- Session not maintained

**Solution:**
- Check browser console for errors
- Check Network tab for API response
- Verify token is saved in localStorage

---

## Step-by-Step Debugging

### Step 1: Check Backend Server
```bash
# In terminal
curl http://localhost:3001/api/health
```

Expected response:
```json
{
  "status": "ok",
  "services": {
    "database": "connected",
    "redis": "connected"
  }
}
```

### Step 2: Check Frontend Console
1. Open browser DevTools (F12)
2. Go to Console tab
3. Look for errors when clicking Login
4. Check Network tab for failed requests

### Step 3: Test API Directly
```bash
# Test signin endpoint
curl -X POST http://localhost:3001/api/auth/signin \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'
```

### Step 4: Check Database
```sql
-- Connect to database
psql -h localhost -U postgres -d mediflow

-- Check if users table exists
SELECT * FROM auth.users LIMIT 5;

-- Check if profiles table exists
SELECT * FROM public.profiles LIMIT 5;
```

---

## Quick Fixes

### Fix 1: Restart Everything
```bash
# Stop all servers (Ctrl+C)
# Then restart:

# Terminal 1 - Backend
cd server
npm run dev

# Terminal 2 - Frontend
npm run dev
```

### Fix 2: Clear Browser Data
1. Open DevTools (F12)
2. Application tab → Clear Storage
3. Clear localStorage and sessionStorage
4. Hard refresh (Ctrl+Shift+R)

### Fix 3: Create New Account
If login doesn't work, try creating a new account:
1. Go to Sign Up tab
2. Enter email, password, and name
3. Submit
4. Then try logging in with new credentials

---

## Expected Login Flow

1. **User enters email and password**
2. **Frontend sends POST to `/api/auth/signin`**
3. **Backend validates credentials**
4. **Backend returns:**
   ```json
   {
     "user": { "id": "...", "email": "..." },
     "profile": { ... },
     "role": "cashier",
     "token": "jwt_token_here",
     "session": { ... }
   }
   ```
5. **Frontend saves token to localStorage**
6. **Frontend redirects to dashboard**

---

## Check These Files

1. **Backend Auth Route:** `server/routes/auth.ts`
2. **Frontend Auth Page:** `src/pages/Auth.tsx`
3. **Auth Hook:** `src/hooks/useAuth.ts`
4. **API Client:** `src/lib/api-client.ts`
5. **Database Config:** `server/config/database.ts`
6. **Environment:** `server/.env`

---

## Still Not Working?

1. **Check server logs** - Look for errors in backend terminal
2. **Check browser console** - Look for frontend errors
3. **Check Network tab** - See actual API requests/responses
4. **Verify database** - Ensure tables exist and have data
5. **Test with curl** - Bypass frontend to test backend directly

---

**Need more help?** Check the error message in:
- Browser console
- Backend terminal
- Network tab in DevTools

