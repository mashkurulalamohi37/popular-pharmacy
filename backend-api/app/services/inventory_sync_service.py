"""
Inventory Sync Service for E-commerce
"""
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.models.ecommerce import EcommerceProduct, EcommerceSetting
from app.models.medicine import Medicine
from app.models.batch import Batch
from typing import Optional
import logging

logger = logging.getLogger(__name__)


class InventorySyncService:
    """Service to sync inventory with e-commerce listings"""
    
    @staticmethod
    def sync_product_to_ecommerce(
        db: Session,
        medicine_id: str,
        location_id: str,
        auto_create: bool = False
    ) -> Optional[EcommerceProduct]:
        """
        Sync a medicine product to e-commerce catalog
        
        Args:
            db: Database session
            medicine_id: Medicine ID
            location_id: Location ID
            auto_create: If True, create ecommerce listing if it doesn't exist
            
        Returns:
            EcommerceProduct or None
        """
        # Check if ecommerce is enabled for this location
        setting = db.query(EcommerceSetting).filter(
            EcommerceSetting.location_id == location_id,
            EcommerceSetting.is_enabled == True
        ).first()
        
        if not setting:
            logger.info(f"E-commerce not enabled for location {location_id}")
            return None
        
        # Check if product already exists
        ecommerce_product = db.query(EcommerceProduct).filter(
            EcommerceProduct.medicine_id == medicine_id,
            EcommerceProduct.location_id == location_id
        ).first()
        
        if ecommerce_product:
            # Update existing listing
            if setting.auto_sync_inventory:
                # Sync pricing from latest batch MRP if online_price not set
                if ecommerce_product.online_price is None:
                    latest_batch = db.query(Batch).filter(
                        Batch.medicine_id == medicine_id,
                        Batch.location_id == location_id
                    ).order_by(Batch.created_at.desc()).first()
                    
                    if latest_batch:
                        ecommerce_product.online_price = latest_batch.mrp
                        db.commit()
                        logger.info(f"Updated online_price for product {medicine_id}")
            
            return ecommerce_product
        
        # Create new listing if auto_create is enabled
        if auto_create and setting.auto_sync_inventory:
            medicine = db.query(Medicine).filter(Medicine.id == medicine_id).first()
            if not medicine:
                logger.error(f"Medicine {medicine_id} not found")
                return None
            
            # Get latest batch MRP as default online price
            latest_batch = db.query(Batch).filter(
                Batch.medicine_id == medicine_id,
                Batch.location_id == location_id
            ).order_by(Batch.created_at.desc()).first()
            
            online_price = latest_batch.mrp if latest_batch else None
            
            ecommerce_product = EcommerceProduct(
                location_id=location_id,
                medicine_id=medicine_id,
                is_listed=False,  # Don't auto-list, require manual approval
                online_price=online_price
            )
            
            db.add(ecommerce_product)
            db.commit()
            db.refresh(ecommerce_product)
            
            logger.info(f"Created ecommerce listing for medicine {medicine_id}")
            return ecommerce_product
        
        return None
    
    @staticmethod
    def get_available_stock(
        db: Session,
        ecommerce_product_id: str,
        location_id: str
    ) -> int:
        """
        Get available stock for an e-commerce product
        
        Args:
            db: Database session
            ecommerce_product_id: E-commerce product ID
            location_id: Location ID
            
        Returns:
            Available stock quantity
        """
        ecommerce_product = db.query(EcommerceProduct).filter(
            EcommerceProduct.id == ecommerce_product_id
        ).first()
        
        if not ecommerce_product:
            return 0
        
        # Calculate total stock from batches
        total_stock = db.query(func.sum(Batch.quantity)).filter(
            Batch.medicine_id == ecommerce_product.medicine_id,
            Batch.location_id == location_id
        ).scalar() or 0
        
        return int(total_stock)
    
    @staticmethod
    def update_stock_from_sale(
        db: Session,
        medicine_id: str,
        location_id: str,
        quantity: int
    ) -> bool:
        """
        Update stock after a sale (both POS and e-commerce)
        This is handled by the existing batch system, but we can add validation here
        
        Args:
            db: Database session
            medicine_id: Medicine ID
            location_id: Location ID
            quantity: Quantity sold
            
        Returns:
            True if successful
        """
        # Stock updates are handled by the batch system
        # This method can be used for validation or notifications
        ecommerce_product = db.query(EcommerceProduct).filter(
            EcommerceProduct.medicine_id == medicine_id,
            EcommerceProduct.location_id == location_id,
            EcommerceProduct.is_listed == True
        ).first()
        
        if ecommerce_product:
            # Check if stock is now low
            available_stock = InventorySyncService.get_available_stock(
                db, str(ecommerce_product.id), location_id
            )
            
            if available_stock <= 0 and ecommerce_product.show_stock_availability:
                # Optionally update is_listed to False when out of stock
                # ecommerce_product.is_listed = False
                # db.commit()
                logger.warning(f"Product {medicine_id} is out of stock")
        
        return True
