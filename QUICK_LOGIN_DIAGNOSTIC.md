# Quick Login Diagnostic Guide

## 🔍 Step-by-Step Diagnosis

### Step 1: Check Backend Server Status

**Open a new terminal and run:**
```bash
curl http://localhost:3001/api/health
```

**Expected Response:**
```json
{
  "status": "ok",
  "services": {
    "database": "connected",
    "redis": "connected"
  }
}
```

**If it fails:**
- Backend server is not running
- Start it: `cd server && npm run dev`

---

### Step 2: Check Browser Console

1. Open browser DevTools (F12)
2. Go to **Console** tab
3. Try to login
4. Look for error messages

**Common Errors:**
- `Failed to fetch` → Backend not running
- `CORS error` → CORS configuration issue
- `401 Unauthorized` → Invalid credentials
- `500 Internal Server Error` → Database/backend error

---

### Step 3: Check Network Tab

1. Open DevTools (F12)
2. Go to **Network** tab
3. Try to login
4. Find the `/auth/signin` request
5. Check:
   - **Status Code** (200 = success, 401 = invalid credentials, 500 = server error)
   - **Request Payload** (email and password sent)
   - **Response** (error message if any)

---

### Step 4: Test API Directly

**Test signin endpoint:**
```bash
curl -X POST http://localhost:3001/api/auth/signin \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"test@example.com\",\"password\":\"test123\"}"
```

**If you get "Invalid credentials":**
- User doesn't exist → Create account with Sign Up
- Wrong password → Try correct password

**If you get connection error:**
- Backend not running → Start backend server

---

### Step 5: Create Test Account

If no account exists, create one:

1. Go to **Sign Up** tab in the app
2. Enter:
   - Email: `admin@example.com`
   - Password: `password123` (min 6 chars)
   - Name: `Admin User`
3. Click Sign Up
4. Then try logging in with those credentials

---

## 🚨 Most Common Issues

### Issue 1: Backend Server Not Running
**Symptom**: "Cannot connect to server"  
**Fix**: 
```bash
cd server
npm run dev
```

### Issue 2: Database Not Connected
**Symptom**: "Database connection failed"  
**Fix**: 
- Check PostgreSQL is running
- Verify `server/.env` file exists with correct credentials

### Issue 3: No User Account
**Symptom**: "Invalid credentials"  
**Fix**: 
- Create account using Sign Up
- Or check database for existing users

### Issue 4: CORS Error
**Symptom**: "CORS request blocked"  
**Fix**: 
- ✅ Already fixed
- Restart backend server
- Clear browser cache

---

## ✅ Quick Fixes

### Fix 1: Restart Everything
```bash
# Stop all (Ctrl+C in terminals)
# Then:

# Terminal 1 - Backend
cd server
npm run dev

# Terminal 2 - Frontend  
npm run dev
```

### Fix 2: Clear Browser Data
1. DevTools (F12) → Application tab
2. Clear Storage → Clear site data
3. Hard refresh (Ctrl+Shift+R)

### Fix 3: Create New Account
1. Use Sign Up to create account
2. Then login with new credentials

---

## 📋 What to Check

- [ ] Backend server running on port 3001
- [ ] Frontend running on port 5173
- [ ] Database connected
- [ ] User account exists
- [ ] No CORS errors in console
- [ ] No network errors in console
- [ ] Correct email/password format

---

**Need more help?** Share the error message from:
- Browser console
- Backend terminal
- Network tab response

