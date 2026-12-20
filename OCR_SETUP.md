# Prescription OCR Setup

The prescription OCR feature requires Supabase environment variables to be configured.

## Required Environment Variables

Add these to your `server/.env` file:

```env
# Supabase Configuration for OCR
SUPABASE_URL=https://nmwzsfwgbtxdpxvohikn.supabase.co
SUPABASE_ANON_KEY=your-supabase-anon-key-here
```

## How to Get Your Supabase Anon Key

1. **If you have access to your Supabase project:**
   - Go to https://supabase.com/dashboard
   - Select your project (project ID: `nmwzsfwgbtxdpxvohikn`)
   - Go to Settings → API
   - Copy the "anon" or "public" key
   - Paste it as `SUPABASE_ANON_KEY` in your `.env` file

2. **If you don't have access:**
   - You'll need to create a new Supabase project or get access to the existing one
   - The OCR function needs to be deployed to Supabase Edge Functions
   - Or you can set up an alternative OCR service

## Adding to .env File

1. Navigate to the server directory:
   ```powershell
   cd "w:\D_folder\shamim bhai\mediflow-pro\server"
   ```

2. Open or create the `.env` file

3. Add these lines:
   ```env
   SUPABASE_URL=https://nmwzsfwgbtxdpxvohikn.supabase.co
   SUPABASE_ANON_KEY=your-actual-anon-key-here
   ```

4. **Restart your server** for the changes to take effect

## Verify Configuration

After adding the variables and restarting, try uploading a prescription image again. The error should be gone.

## Alternative: Disable OCR Feature

If you don't have Supabase access and want to disable OCR temporarily, you can modify `server/routes/prescriptions.js` to return a helpful error message instead of failing.
