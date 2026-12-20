"""
Verify all API endpoints return real data
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from sqlalchemy import text

def check_endpoint_implementation(file_path, endpoint_name, check_patterns):
    """Check if endpoint has real implementation"""
    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        # Find the endpoint function
        import re
        pattern = rf'@router\.\w+\([^)]*\)\s+async def {endpoint_name}'
        match = re.search(pattern, content)
        
        if not match:
            return None, "Endpoint not found"
        
        # Get function body
        start = match.end()
        # Find the function end (next @router or end of file)
        next_router = content.find('@router', start)
        if next_router == -1:
            func_body = content[start:]
        else:
            func_body = content[start:next_router]
        
        # Check for real implementation patterns
        has_real_impl = any(pattern in func_body for pattern in check_patterns)
        
        # Check for stubs
        has_stub = any(
            keyword in func_body.lower() 
            for keyword in ['todo', 'placeholder', 'stub', 'not yet implemented', 'return []', 'return {}']
        )
        
        return has_real_impl, "Stub" if has_stub and not has_real_impl else "Real" if has_real_impl else "Unknown"
    except Exception as e:
        return None, f"Error: {str(e)}"

def verify_all_endpoints():
    """Verify all endpoints"""
    db = SessionLocal()
    
    print("=" * 80)
    print("API ENDPOINTS VERIFICATION - REAL DATA CHECK")
    print("=" * 80)
    print()
    
    results = {
        "Real Implementation": [],
        "Stub/Placeholder": [],
        "Unknown": []
    }
    
    # Check key endpoints
    endpoints_to_check = [
        # Opening Stock
        ("stock.py", "create_opening_stock", ["INSERT INTO", "edi_stock_receive"]),
        ("stock.py", "get_opening_stocks", ["SELECT", "edi_stock_receive"]),
        ("stock.py", "get_opening_stock", ["SELECT", "edi_stock_receive"]),
        ("stock.py", "submit_opening_stock", ["UPDATE", "edi_stock_receive"]),
        ("stock.py", "approve_opening_stock", ["UPDATE", "edi_stock_receive"]),
        
        # Stock Operations
        ("stock.py", "get_grns", ["SELECT", "grns"]),
        ("stock.py", "create_adjustment", ["INSERT", "adjustment"]),
        ("stock.py", "get_adjustments", ["SELECT", "adjustment"]),
        ("stock.py", "create_transfer_in", ["INSERT", "transfer"]),
        ("stock.py", "get_transfer_ins", ["SELECT", "transfer"]),
        
        # Accounts
        ("accounts.py", "get_customer_accounts", ["SELECT", "customers"]),
        ("accounts.py", "get_account_transactions", ["SELECT", "account_transactions"]),
        ("accounts.py", "get_current_balance", ["SELECT", "account_transactions"]),
        ("accounts.py", "get_accounts_summary", ["SELECT", "account_transactions"]),
        
        # E-commerce
        ("ecommerce_admin.py", "get_products", ["SELECT", "ecommerce_products"]),
        ("ecommerce_admin.py", "get_orders", ["SELECT", "ecommerce_orders"]),
        ("ecommerce_admin.py", "get_analytics", ["SELECT", "ecommerce_orders"]),
        
        # Reminders
        ("reminders.py", "get_patterns", ["SELECT"]),
        ("reminders.py", "get_reminder_schedules", ["SELECT"]),
    ]
    
    base_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "app/api/v1")
    
    for file_name, func_name, patterns in endpoints_to_check:
        file_path = os.path.join(base_path, file_name)
        if os.path.exists(file_path):
            has_impl, status = check_endpoint_implementation(file_path, func_name, patterns)
            endpoint_key = f"{file_name}::{func_name}"
            
            if status == "Real":
                results["Real Implementation"].append(endpoint_key)
            elif status == "Stub":
                results["Stub/Placeholder"].append(endpoint_key)
            else:
                results["Unknown"].append(endpoint_key)
    
    # Print results
    print("✅ REAL IMPLEMENTATIONS:")
    print("-" * 80)
    for endpoint in sorted(results["Real Implementation"]):
        print(f"   ✓ {endpoint}")
    print()
    
    print("⚠️  STUB/PLACEHOLDER ENDPOINTS:")
    print("-" * 80)
    for endpoint in sorted(results["Stub/Placeholder"]):
        print(f"   ⚠ {endpoint}")
    print()
    
    if results["Unknown"]:
        print("❓ UNKNOWN STATUS:")
        print("-" * 80)
        for endpoint in sorted(results["Unknown"]):
            print(f"   ? {endpoint}")
        print()
    
    # Database verification
    print("=" * 80)
    print("DATABASE DATA VERIFICATION")
    print("=" * 80)
    print()
    
    checks = [
        ("Opening Stock Entries", "SELECT COUNT(*) FROM edi_stock_receive WHERE receive_type = 'opening'"),
        ("Opening Stock Items", "SELECT COUNT(*) FROM edi_stock_receive_dtl"),
        ("E-commerce Orders", "SELECT COUNT(*) FROM ecommerce_orders"),
        ("E-commerce Products", "SELECT COUNT(*) FROM ecommerce_products"),
        ("Account Transactions", "SELECT COUNT(*) FROM account_transactions"),
        ("Sales", "SELECT COUNT(*) FROM sales"),
        ("Customers", "SELECT COUNT(*) FROM customers"),
        ("Medicines", "SELECT COUNT(*) FROM medicines"),
        ("Locations", "SELECT COUNT(*) FROM locations"),
    ]
    
    for name, query in checks:
        try:
            result = db.execute(text(query))
            count = result.scalar()
            status = "✅" if count > 0 else "⚠️"
            print(f"{status} {name}: {count}")
        except Exception as e:
            print(f"❌ {name}: Error - {str(e)}")
    
    print()
    print("=" * 80)
    print("SUMMARY")
    print("=" * 80)
    print(f"Real implementations: {len(results['Real Implementation'])}")
    print(f"Stub/Placeholder: {len(results['Stub/Placeholder'])}")
    print(f"Unknown: {len(results['Unknown'])}")
    print()
    
    db.close()

if __name__ == "__main__":
    verify_all_endpoints()
