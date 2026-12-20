# IMMEDIATE LOGIN SOLUTION

## The Problem
You're getting **401 Invalid credentials** - this means **NO USER EXISTS** in your database.

## EASIEST SOLUTION - Use Signup Form

1. **Go to**: `http://localhost:5174/auth`
2. **Click the "Sign Up" tab** (not Sign In)
3. **Fill in**:
   - Name: `Admin User`
   - Email: `admin@example.com`
   - Password: `admin123` (must be 6+ characters)
4. **Click "Sign Up"**
5. **Now go back to "Sign In" tab** and login with:
   - Email: `admin@example.com`
   - Password: `admin123`

## If Signup Doesn't Work

### Check Browser Console (F12)
- If you see **CORS error** → The server needs to be restarted
- If you see **"Failed to fetch"** → Server is not running

### Restart Server
```bash
# Stop the server (Ctrl+C)
cd server
npm run dev
```

### Check Server is Running
Open: `http://localhost:3001/api/health`
Should show: `{"status":"ok"}`

## Why This Happens

The database is empty - no users exist yet. The signup form will create the first user.

## After Creating User

You can login with the credentials you used to sign up.

---

**TL;DR: Use the Signup form at http://localhost:5174/auth to create your first user, then login.**

