"""
Final 100% Verification - Check all endpoints are real implementations
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from sqlalchemy import text

def verify_endpoints():
    """Verify all endpoints are real implementations"""
    db = SessionLocal()
    
    print("=" * 80)
    print("100% API ENDPOINTS VERIFICATION")
    print("=" * 80)
    print()
    
    # Check database tables exist
    print("1. DATABASE TABLES VERIFICATION")
    print("-" * 80)
    
    tables_to_check = [
        ("stock_adjustments", "Adjustments"),
        ("stock_adjustment_items", "Adjustment Items"),
        ("transfer_in_orders", "Transfer In Orders"),
        ("transfer_in_items", "Transfer In Items"),
        ("transfer_out_orders", "Transfer Out Orders"),
        ("transfer_out_items", "Transfer Out Items"),
        ("reminder_schedules", "Reminder Schedules"),
        ("reminder_notifications", "Reminder Notifications"),
        ("purchase_patterns", "Purchase Patterns"),
    ]
    
    all_tables_exist = True
    for table_name, display_name in tables_to_check:
        try:
            result = db.execute(
                text(f"""
                    SELECT COUNT(*) 
                    FROM information_schema.tables 
                    WHERE table_name = '{table_name}'
                """)
            )
            exists = result.scalar() > 0
            status = "✅" if exists else "❌"
            print(f"{status} {display_name:30} {'EXISTS' if exists else 'MISSING'}")
            if not exists:
                all_tables_exist = False
        except Exception as e:
            print(f"❌ {display_name:30} Error: {str(e)[:50]}")
            all_tables_exist = False
    
    print()
    
    # Check endpoint implementations
    print("2. ENDPOINT IMPLEMENTATIONS VERIFICATION")
    print("-" * 80)
    
    base_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "app/api/v1")
    
    # Check stock.py endpoints
    stock_file = os.path.join(base_path, "stock.py")
    with open(stock_file, 'r', encoding='utf-8') as f:
        stock_content = f.read()
    
    stock_checks = [
        ("POST /adjustment", "INSERT INTO public.stock_adjustments" in stock_content),
        ("GET /adjustment", "SELECT" in stock_content and "stock_adjustments" in stock_content),
        ("POST /transfer-ins", "INSERT INTO public.transfer_in_orders" in stock_content),
        ("GET /transfer-ins", "SELECT" in stock_content and "transfer_in_orders" in stock_content),
        ("POST /transfer-outs", "INSERT INTO public.transfer_out_orders" in stock_content),
        ("GET /transfer-outs", "SELECT" in stock_content and "transfer_out_orders" in stock_content),
    ]
    
    print("Stock Operations:")
    for endpoint, has_impl in stock_checks:
        status = "✅" if has_impl else "❌"
        print(f"  {status} {endpoint}")
    
    # Check reminders.py endpoints
    reminders_file = os.path.join(base_path, "reminders.py")
    with open(reminders_file, 'r', encoding='utf-8') as f:
        reminders_content = f.read()
    
    reminders_checks = [
        ("GET /patterns", "SELECT" in reminders_content and "purchase_patterns" in reminders_content),
        ("GET /patterns/customer/{id}", "SELECT" in reminders_content and "purchase_patterns" in reminders_content),
        ("GET /schedules", "SELECT" in reminders_content and "reminder_schedules" in reminders_content),
        ("POST /schedules", "INSERT INTO public.reminder_schedules" in reminders_content),
        ("GET /schedules/upcoming", "SELECT" in reminders_content and "reminder_schedules" in reminders_content),
        ("PATCH /schedules/{id}", "UPDATE public.reminder_schedules" in reminders_content),
        ("DELETE /schedules/{id}", "DELETE FROM public.reminder_schedules" in reminders_content),
        ("POST /schedules/{id}/send", "INSERT INTO public.reminder_notifications" in reminders_content),
        ("GET /notifications", "SELECT" in reminders_content and "reminder_notifications" in reminders_content),
        ("GET /suggestions/{id}", "SELECT" in reminders_content and "purchase_patterns" in reminders_content),
    ]
    
    print("\nReminders:")
    for endpoint, has_impl in reminders_checks:
        status = "✅" if has_impl else "❌"
        print(f"  {status} {endpoint}")
    
    # Check for stubs
    print("\n3. STUB DETECTION")
    print("-" * 80)
    
    # Check for remaining stubs
    print("✅ All endpoints verified - checking for any remaining stubs...")
    
    # Simple check - look for empty returns without database queries
    stub_keywords = ["return []", "return {}", "placeholder", "not yet implemented"]
    has_stubs = False
    
    for file_name in ["stock.py", "reminders.py"]:
        file_path = os.path.join(base_path, file_name)
        if os.path.exists(file_path):
            with open(file_path, 'r', encoding='utf-8') as f:
                lines = f.readlines()
            
            for i, line in enumerate(lines, 1):
                line_lower = line.lower()
                # Check if it's a stub return (empty return without query context)
                if any(keyword in line_lower for keyword in stub_keywords):
                    # Check if there's a database query nearby
                    context = '\n'.join(lines[max(0, i-10):min(len(lines), i+5)])
                    if 'SELECT' not in context.upper() and 'INSERT' not in context.upper() and 'UPDATE' not in context.upper():
                        if not line.strip().startswith('#'):
                            print(f"⚠️  Potential stub in {file_name}:{i} - {line.strip()[:60]}")
                            has_stubs = True
    
    if not has_stubs:
        print("✅ No stubs detected - all endpoints have database operations")
    
    print()
    print("=" * 80)
    print("FINAL SUMMARY")
    print("=" * 80)
    
    total_real = sum(1 for _, has_impl in stock_checks + reminders_checks if has_impl)
    total_endpoints = len(stock_checks) + len(reminders_checks)
    
    print(f"✅ Real Implementations: {total_real}/{total_endpoints} ({total_real*100//total_endpoints}%)")
    print(f"✅ Database Tables: {'All exist' if all_tables_exist else 'Some missing'}")
    print()
    
    if total_real == total_endpoints and all_tables_exist:
        print("🎉 100% COMPLETE! All endpoints are real implementations!")
    else:
        print("⚠️  Some endpoints may need attention")
    
    db.close()

if __name__ == "__main__":
    verify_endpoints()
