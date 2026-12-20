"""
Stock Operation Schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List
from decimal import Decimal
from datetime import date
import uuid

class AdjustmentItemCreate(BaseModel):
    """Stock adjustment item"""
    medicine_id: uuid.UUID
    batch_id: Optional[uuid.UUID] = None
    adjusted_qty: int
    adjust_type: str = Field(..., pattern="^(positive|negative)$")
    adjust_reason: Optional[str] = None
    remarks: Optional[str] = None

class AdjustmentCreate(BaseModel):
    """Stock adjustment creation"""
    chalan_no: Optional[str] = None
    entry_date: Optional[date] = None
    store_id: uuid.UUID
    notes: Optional[str] = None
    items: List[AdjustmentItemCreate]

class TransferItemCreate(BaseModel):
    """Stock transfer item"""
    medicine_id: uuid.UUID
    batch_id: uuid.UUID
    quantity: int = Field(..., gt=0)
    notes: Optional[str] = None

class TransferInCreate(BaseModel):
    """Transfer in creation"""
    ti_number: Optional[str] = None
    from_store: uuid.UUID
    store_id: uuid.UUID
    notes: Optional[str] = None
    items: List[TransferItemCreate]

class TransferOutCreate(BaseModel):
    """Transfer out creation"""
    to_number: Optional[str] = None
    store_id: uuid.UUID
    to_store: uuid.UUID
    notes: Optional[str] = None
    items: List[TransferItemCreate]

class SupplierReturnItemCreate(BaseModel):
    """Supplier return item"""
    medicine_id: uuid.UUID
    batch_id: uuid.UUID
    batch_number: str
    quantity: int = Field(..., gt=0)
    unit_price: Decimal
    total_price: Decimal
    reason: Optional[str] = None

class SupplierReturnCreate(BaseModel):
    """Supplier return creation"""
    grn_number: Optional[str] = None
    supplier_id: uuid.UUID
    store_id: uuid.UUID
    supplier_invoice_no: Optional[str] = None
    supplier_invoice_date: Optional[date] = None
    notes: Optional[str] = None
    items: List[SupplierReturnItemCreate]

class StockReturnReceiveItemCreate(BaseModel):
    """Stock return receive item"""
    medicine_id: uuid.UUID
    batch_id: Optional[uuid.UUID] = None
    batch_number: Optional[str] = None
    item_code: Optional[str] = None
    item_name: str
    generic: Optional[str] = None
    uom: Optional[str] = None
    receive_qty: int = Field(..., gt=0)
    rate: Decimal = Field(..., gt=0)
    expiry_date: Optional[date] = None
    total_amount: Decimal

class StockReturnReceiveCreate(BaseModel):
    """Stock return receive creation"""
    return_number: Optional[str] = None
    grn_number: Optional[str] = None
    supplier_invoice_no: Optional[str] = None
    supplier_id: Optional[uuid.UUID] = None
    store_id: uuid.UUID
    supplier_invoice_date: Optional[date] = None
    notes: Optional[str] = None
    items: List[StockReturnReceiveItemCreate]

class OpeningStockItemCreate(BaseModel):
    """Opening stock item"""
    medicineId: uuid.UUID
    quantity: int = Field(..., gt=0)
    batchNumber: Optional[str] = None
    expiryDate: Optional[date] = None
    mrp: Optional[Decimal] = Field(None, ge=0)
    costPrice: Optional[Decimal] = Field(None, ge=0)
    currentStock: Optional[int] = Field(None, ge=0)
    au: Optional[str] = None
    category: Optional[str] = None
    packQuantity: Optional[int] = None
    packSize: Optional[str] = None
    supplierId: Optional[uuid.UUID] = None

    class Config:
        populate_by_name = True

class OpeningStockCreate(BaseModel):
    """Opening stock creation"""
    chalanNo: Optional[str] = None
    entryDate: Optional[date] = None
    storeId: uuid.UUID
    notes: Optional[str] = None
    items: List[OpeningStockItemCreate]

    class Config:
        populate_by_name = True
