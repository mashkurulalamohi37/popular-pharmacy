#!/usr/bin/env python3
"""
Migration script to add store_id to transaction tables
This script runs the SQL migration to add store_id column and update existing records
"""

import os
import sys
import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT

# Database connection settings
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:voltdealer123@localhost:15432/volt_dealer_suite"
)

def run_migration():
    """Run the migration SQL script"""
    try:
        # Parse database URL
        if "://" in DATABASE_URL:
            # Parse postgresql://user:pass@host:port/dbname
            parts = DATABASE_URL.replace("postgresql://", "").split("/")
            dbname = parts[1] if len(parts) > 1 else "volt_dealer_suite"
            auth_part = parts[0] if len(parts) > 0 else ""
            
            if "@" in auth_part:
                user_pass, host_port = auth_part.split("@")
                user, password = user_pass.split(":") if ":" in user_pass else (user_pass, "")
                host, port = host_port.split(":") if ":" in host_port else (host_port, "5432")
            else:
                user = "postgres"
                password = "voltdealer123"
                host = "localhost"
                port = "15432"
        else:
            # Fallback to defaults
            user = "postgres"
            password = "voltdealer123"
            host = "localhost"
            port = "15432"
            dbname = "volt_dealer_suite"
        
        print(f"Connecting to database: {host}:{port}/{dbname}")
        
        # Connect to database
        conn = psycopg2.connect(
            host=host,
            port=port,
            database=dbname,
            user=user,
            password=password
        )
        conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        
        # Read and execute migration SQL
        migration_file = os.path.join(os.path.dirname(__file__), "add_store_id_to_transactions.sql")
        
        if not os.path.exists(migration_file):
            print(f"Error: Migration file not found: {migration_file}")
            sys.exit(1)
        
        with open(migration_file, 'r', encoding='utf-8') as f:
            migration_sql = f.read()
        
        print("Running migration: add_store_id_to_transactions.sql")
        print("-" * 60)
        
        cursor = conn.cursor()
        
        # Execute the migration
        cursor.execute(migration_sql)
        
        print("Migration completed successfully!")
        print("-" * 60)
        
        # Verify migration
        print("\nVerifying migration...")
        cursor.execute("""
            SELECT 
                table_name,
                column_name,
                data_type
            FROM information_schema.columns
            WHERE table_name IN (
                'stock_transactions', 'sales', 'purchase_orders',
                'sales_return_orders', 'opening_stock_orders',
                'transfer_in_orders', 'stock_adjustment_orders',
                'misc_receive_orders'
            )
            AND column_name = 'store_id'
            ORDER BY table_name;
        """)
        
        results = cursor.fetchall()
        if results:
            print("\n[OK] store_id column added to the following tables:")
            for table, column, data_type in results:
                print(f"  - {table}")
        else:
            print("[WARNING] No store_id columns found!")
        
        # Check if Sarkar Pharmacy exists
        cursor.execute("SELECT id, name FROM companies WHERE LOWER(name) = LOWER('Sarkar Pharmacy')")
        sarkar_pharmacy = cursor.fetchone()
        if sarkar_pharmacy:
            print(f"\n[OK] Default store found: {sarkar_pharmacy[1]} (ID: {sarkar_pharmacy[0]})")
        else:
            print("\n[WARNING] 'Sarkar Pharmacy' company not found!")
        
        # Count records updated
        cursor.execute("SELECT COUNT(*) FROM stock_transactions WHERE store_id IS NOT NULL")
        stock_tx_count = cursor.fetchone()[0]
        cursor.execute("SELECT COUNT(*) FROM sales WHERE store_id IS NOT NULL")
        sales_count = cursor.fetchone()[0]
        cursor.execute("SELECT COUNT(*) FROM purchase_orders WHERE store_id IS NOT NULL")
        po_count = cursor.fetchone()[0]
        
        print(f"\nRecords with store_id:")
        print(f"  - Stock Transactions: {stock_tx_count}")
        print(f"  - Sales: {sales_count}")
        print(f"  - Purchase Orders: {po_count}")
        
        cursor.close()
        conn.close()
        
        print("\n" + "=" * 60)
        print("Migration completed successfully!")
        print("=" * 60)
        
    except Exception as e:
        print(f"\nError running migration: {e}")
        sys.exit(1)

if __name__ == "__main__":
    run_migration()

