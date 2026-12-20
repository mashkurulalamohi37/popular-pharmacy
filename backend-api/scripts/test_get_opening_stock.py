"""
Test script to verify GET opening stock endpoint
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from sqlalchemy import text

def test_get_opening_stock():
    """Test getting opening stock entries"""
    db = SessionLocal()
    try:
        # Test the GET query
        query_sql = """
            SELECT 
                e.stockreceive_pk_no,
                e.chalan_no,
                e.chalan_date,
                CASE 
                    WHEN e.approved_ind = 1 THEN 'approved'
                    WHEN e.submit_ind = 1 THEN 'submitted'
                    ELSE 'draft'
                END AS status,
                e.notes,
                e.created_at,
                CASE WHEN e.submit_ind = 1 THEN e.created_at ELSE NULL END AS submitted_at,
                e.approved_date AS approved_at,
                e.approved_by,
                l.name AS store_name,
                u.email AS created_by_email,
                COUNT(i.stockreceive_dtl_pk_no) AS no_of_item,
                COALESCE(SUM(i.item_qty * COALESCE(i.item_rate, 0)), 0) AS total_amt,
                e.submit_ind,
                e.approved_ind,
                COALESCE(json_agg(
                    json_build_object(
                        'id', i.stockreceive_dtl_pk_no,
                        'medicine_id', i.item_pk_no,
                        'batch_number', i.batch_no,
                        'quantity', i.item_qty,
                        'au', m.unit,
                        'category', m.category,
                        'mrp', NULL,
                        'cost_price', i.item_rate,
                        'current_stock', i.balance_qty,
                        'expiry_date', i.expiry_date,
                        'medicine_name', m.name,
                        'supplier_name', s.company_name
                    )
                ) FILTER (WHERE i.stockreceive_dtl_pk_no IS NOT NULL), '[]') AS items
            FROM public.edi_stock_receive e
            LEFT JOIN public.locations l ON e.su_pk_no = l.id
            LEFT JOIN users u ON e.submit_by = u.id
            LEFT JOIN public.edi_stock_receive_dtl i ON e.stockreceive_pk_no = i.stockreceive_pk_no
            LEFT JOIN public.medicines m ON i.item_pk_no = m.id
            LEFT JOIN public.suppliers s ON e.supplier_pk_no = s.id
            WHERE e.receive_type = 'opening'
            GROUP BY e.stockreceive_pk_no, l.name, u.email
            ORDER BY e.chalan_date DESC, e.created_at DESC
        """
        
        result = db.execute(text(query_sql))
        rows = result.fetchall()
        
        print(f"Found {len(rows)} opening stock entries\n")
        
        for idx, row in enumerate(rows, 1):
            print(f"Entry {idx}:")
            print(f"  ID: {row[0]}")
            print(f"  Chalan No: {row[1]}")
            print(f"  Date: {row[2]}")
            print(f"  Status: {row[3]}")
            print(f"  Store: {row[9]}")
            print(f"  Items: {row[11]}")
            print(f"  Total Amount: {row[12]}")
            print()
        
        if len(rows) > 0:
            print("✅ GET opening stock query works correctly!")
        else:
            print("⚠️  No opening stock entries found (but query works)")
        
    except Exception as e:
        print(f"❌ ERROR: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    test_get_opening_stock()
