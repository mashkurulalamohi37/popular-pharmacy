import { query } from '../config/database.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../.env') });

async function getAdminUserId() {
  try {
    const result = await query(
      "SELECT id FROM auth.users WHERE email = 'admin@mediflow.com' LIMIT 1"
    );
    
    if (result.rows.length > 0) {
      console.log('Admin user ID:', result.rows[0].id);
      return result.rows[0].id;
    } else {
      console.log('Admin user not found');
      return null;
    }
  } catch (error) {
    console.error('Error:', error.message);
    return null;
  }
}

getAdminUserId().then(() => process.exit(0));
