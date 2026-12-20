from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy import create_engine, Column, Integer, String, Float, Boolean, DateTime, Text, ForeignKey, func, text, inspect, and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
from pydantic import BaseModel, EmailStr
from typing import List, Optional, Dict, Tuple
from datetime import datetime, timedelta, date, time
import os
import uuid
import secrets
from passlib.context import CryptContext
from jose import JWTError, jwt
from dotenv import load_dotenv
from sqlalchemy import Sequence

# Load environment variables
load_dotenv()

# Database configuration
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./volt_dealer_suite.db")

# Redis configuration
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

# Environment
ENVIRONMENT = os.getenv("ENVIRONMENT", "development")

# Authentication configuration
SECRET_KEY = os.getenv("SECRET_KEY", secrets.token_urlsafe(32))
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

# Password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# JWT token security
security = HTTPBearer()

# Create FastAPI app
app = FastAPI(title="Volt Dealer Suite API", version="1.0.0")

# CORS middleware
# Get allowed origins from environment or use defaults
# In production, set ALLOWED_ORIGINS environment variable with your domain
DEFAULT_ORIGINS = "http://localhost:3000,http://localhost:8080,http://localhost:8081,http://localhost:5173,http://localhost:8000,http://127.0.0.1:3000,http://127.0.0.1:8080,http://127.0.0.1:5173,http://127.0.0.1:8000,http://118.179.223.42:8085,http://118.179.223.42:3003"
ALLOWED_ORIGINS_STR = os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS)
# Add common production origins if in production
if os.getenv("ENVIRONMENT") == "production":
    # Add your production domain here or set via ALLOWED_ORIGINS env var
    production_origins = os.getenv("PRODUCTION_ORIGINS", "")
    if production_origins:
        ALLOWED_ORIGINS_STR = f"{ALLOWED_ORIGINS_STR},{production_origins}"
# Split and strip whitespace from each origin
ALLOWED_ORIGINS = [origin.strip() for origin in ALLOWED_ORIGINS_STR.split(",") if origin.strip()]

print(f"DEBUG: ALLOWED_ORIGINS = {ALLOWED_ORIGINS}")  # Debug output

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
    expose_headers=["*"],
    max_age=3600,
)

# Ensure CORS headers are present on every response (including errors)
# Note: CORSMiddleware handles OPTIONS preflight automatically
@app.middleware("http")
async def ensure_cors_headers(request, call_next):
    response = await call_next(request)
    origin = request.headers.get("origin")
    if origin and origin in ALLOWED_ORIGINS:
        # Only add if not already set by CORSMiddleware
        if "Access-Control-Allow-Origin" not in response.headers:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Credentials"] = "true"
        existing_vary = response.headers.get("Vary")
        if existing_vary and "Origin" not in existing_vary:
            response.headers["Vary"] = f"{existing_vary}, Origin"
        elif not existing_vary:
            response.headers["Vary"] = "Origin"
    return response

# Exception handlers to ensure CORS headers are included in error responses
@app.exception_handler(HTTPException)
async def http_exception_handler(request, exc: HTTPException):
    response = JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=exc.headers if hasattr(exc, 'headers') and exc.headers else {}
    )
    # Manually add CORS headers to error response
    origin = request.headers.get("origin")
    if origin and origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Methods"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "*"
    return response

@app.exception_handler(Exception)
async def unhandled_exception_handler(request, exc: Exception):
    # Fallback for unhandled errors to ensure CORS headers are present
    response = JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error"}
    )
    origin = request.headers.get("origin")
    if origin and origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Methods"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "*"
    return response

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    response = JSONResponse(
        status_code=422,
        content={"detail": exc.errors()}
    )
    # Manually add CORS headers to error response
    origin = request.headers.get("origin")
    if origin and origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Methods"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "*"
    return response

# Database setup
if "sqlite" in DATABASE_URL:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def ensure_sales_table_updates():
    try:
        inspector = inspect(engine)
        sales_columns = {column["name"] for column in inspector.get_columns("sales")}
    except Exception as e:
        print(f"Warning: unable to inspect sales table: {e}")
        return

    newly_added = set()

    def add_column(column_name: str, ddl: str):
        nonlocal sales_columns
        if column_name not in sales_columns:
            try:
                with engine.begin() as connection:
                    connection.execute(text(ddl))
                newly_added.add(column_name)
                sales_columns.add(column_name)
                print(f"Added {column_name} column to sales table.")
            except Exception as e:
                print(f"Warning: unable to add {column_name} column: {e}")

    add_column("sale_number", "ALTER TABLE sales ADD COLUMN sale_number VARCHAR(64)")
    add_column("customer_id", "ALTER TABLE sales ADD COLUMN customer_id VARCHAR(64)")
    add_column("amount_paid", "ALTER TABLE sales ADD COLUMN amount_paid FLOAT DEFAULT 0")
    add_column("amount_due", "ALTER TABLE sales ADD COLUMN amount_due FLOAT DEFAULT 0")

    # Backfill sale numbers and payment data
    try:
        with SessionLocal() as db:
            if "amount_paid" in sales_columns:
                db.execute(
                    text(
                        "UPDATE sales SET amount_paid = COALESCE(amount_paid, net_amount) "
                        "WHERE amount_paid IS NULL"
                    )
                )
            if "amount_due" in sales_columns:
                db.execute(
                    text(
                        "UPDATE sales SET amount_due = COALESCE(net_amount, 0) - COALESCE(amount_paid, 0) "
                        "WHERE amount_due IS NULL"
                    )
                )

            sales_without_number = (
                db.query(Sale)
                .filter(Sale.sale_number.is_(None))
                .order_by(Sale.created_at.asc())
                .all()
            )

            if sales_without_number:
                for sale in sales_without_number:
                    sale.sale_number = generate_sale_number(db)
                db.commit()
                if "sale_number" in newly_added:
                    print(f"Backfilled sale numbers for {len(sales_without_number)} existing sales.")
    except Exception as e:
        print(f"Warning: unable to backfill sales data: {e}")

def ensure_profiles_table_updates():
    try:
        inspector = inspect(engine)
        profile_columns = {column["name"] for column in inspector.get_columns("profiles")}
    except Exception as e:
        print(f"Warning: unable to inspect profiles table: {e}")
        return

    def add_column(column_name: str, ddl: str):
        if column_name not in profile_columns:
            try:
                with engine.begin() as connection:
                    connection.execute(text(ddl))
                profile_columns.add(column_name)
                print(f"Added {column_name} column to profiles table.")
            except Exception as e:
                print(f"Warning: unable to add {column_name} column to profiles table: {e}")

    add_column("username", "ALTER TABLE profiles ADD COLUMN username VARCHAR(255)")

    try:
        with engine.begin() as connection:
            connection.execute(
                text("CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username)")
            )
    except Exception as e:
        print(f"Warning: unable to create unique index on profiles.username: {e}")

    try:
        with SessionLocal() as db:
            existing_usernames = {
                row[0]
                for row in db.query(Profile.username)
                .filter(Profile.username.isnot(None))
                .all()
                if row[0]
            }

            profiles = (
                db.query(Profile)
                .filter(or_(Profile.username.is_(None), Profile.username == ""))
                .all()
            )

            for profile in profiles:
                base_username = None
                if profile.email:
                    base_username = profile.email.split("@")[0]
                if not base_username and profile.full_name:
                    base_username = "".join(profile.full_name.lower().split())
                if not base_username:
                    base_username = "user"

                candidate = base_username.lower()
                suffix = 1
                while candidate in existing_usernames or not candidate:
                    candidate = f"{base_username.lower()}{suffix}"
                    suffix += 1

                profile.username = candidate
                existing_usernames.add(candidate)

            if profiles:
                db.commit()
    except Exception as e:
        print(f"Warning: unable to backfill profile usernames: {e}")

def ensure_uom_table_exists():
    """Ensure units_of_measure table exists and products has uom_id column"""
    try:
        inspector = inspect(engine)
        tables = inspector.get_table_names()
        
        # Create units_of_measure table if it doesn't exist
        if 'units_of_measure' not in tables:
            try:
                with engine.begin() as connection:
                    connection.execute(text("""
                        CREATE TABLE units_of_measure (
                            id VARCHAR(255) PRIMARY KEY,
                            name VARCHAR(255) NOT NULL UNIQUE,
                            code VARCHAR(255) NOT NULL UNIQUE,
                            description TEXT,
                            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                        )
                    """))
                print("Created units_of_measure table.")
            except Exception as e:
                print(f"Warning: unable to create units_of_measure table: {e}")
        
        # Add uom_id column to products if it doesn't exist
        if 'products' in tables:
            product_columns = {col['name'] for col in inspector.get_columns('products')}
            if 'uom_id' not in product_columns:
                try:
                    with engine.begin() as connection:
                        connection.execute(text("""
                            ALTER TABLE products 
                            ADD COLUMN uom_id VARCHAR(255)
                        """))
                    print("Added uom_id column to products table.")
                except Exception as e:
                    print(f"Warning: unable to add uom_id column to products table: {e}")
    except Exception as e:
        print(f"Warning: unable to ensure UOM table exists: {e}")

def ensure_purchase_order_table_updates():
    try:
        inspector = inspect(engine)
        po_columns = {column["name"] for column in inspector.get_columns("purchase_orders")}
    except Exception as e:
        print(f"Warning: unable to inspect purchase_orders table: {e}")
        return

    def add_column(column_name: str, ddl: str):
        if column_name not in po_columns:
            try:
                with engine.begin() as connection:
                    connection.execute(text(ddl))
                po_columns.add(column_name)
                print(f"Added {column_name} column to purchase_orders table.")
            except Exception as e:
                print(f"Warning: unable to add {column_name} column to purchase_orders table: {e}")

    add_column("chalan_no", "ALTER TABLE purchase_orders ADD COLUMN chalan_no VARCHAR(255)")
    add_column("chalan_date", "ALTER TABLE purchase_orders ADD COLUMN chalan_date TIMESTAMP")
    add_column("amount_paid", "ALTER TABLE purchase_orders ADD COLUMN amount_paid FLOAT DEFAULT 0")
    add_column("amount_due", "ALTER TABLE purchase_orders ADD COLUMN amount_due FLOAT DEFAULT 0")
    add_column("payment_method", "ALTER TABLE purchase_orders ADD COLUMN payment_method VARCHAR(50)")

def ensure_audit_columns():
    """Add audit columns (entry_by, entry_at, update_by, update_at, status, record_status) to all transaction tables"""
    tables_to_update = [
        "sales", "purchase_orders", "sales_return_orders", "supplier_return_orders",
        "opening_stock_orders", "transfer_in_orders", "stock_adjustment_orders",
        "misc_receive_orders", "products", "profiles"
    ]
    
    try:
        inspector = inspect(engine)
    except Exception as e:
        print(f"Warning: unable to inspect database: {e}")
        return
    
    for table_name in tables_to_update:
        try:
            columns = {column["name"] for column in inspector.get_columns(table_name)}
        except Exception as e:
            print(f"Warning: unable to inspect {table_name} table: {e}")
            continue
        
        def add_column(column_name: str, ddl: str):
            if column_name not in columns:
                try:
                    with engine.begin() as connection:
                        connection.execute(text(ddl))
                    columns.add(column_name)
                    print(f"Added {column_name} column to {table_name} table.")
                except Exception as e:
                    print(f"Warning: unable to add {column_name} column to {table_name} table: {e}")
        
        # Add audit columns
        add_column("entry_by", f"ALTER TABLE {table_name} ADD COLUMN entry_by VARCHAR(255)")
        add_column("entry_at", f"ALTER TABLE {table_name} ADD COLUMN entry_at TIMESTAMP")
        add_column("update_by", f"ALTER TABLE {table_name} ADD COLUMN update_by VARCHAR(255)")
        add_column("update_at", f"ALTER TABLE {table_name} ADD COLUMN update_at TIMESTAMP")
        
        # Add status/record_status columns for transaction tables (not products/profiles which already have status)
        if table_name not in ["products", "profiles"]:
            # Check if status already exists (for order status like pending/approved)
            if "status" not in columns:
                add_column("status", f"ALTER TABLE {table_name} ADD COLUMN status VARCHAR(50) DEFAULT 'pending'")
            # Add record_status for soft delete
            add_column("record_status", f"ALTER TABLE {table_name} ADD COLUMN record_status VARCHAR(50) DEFAULT 'active'")
        
        # For profiles, add status and role if missing
        if table_name == "profiles":
            add_column("status", f"ALTER TABLE {table_name} ADD COLUMN status VARCHAR(50) DEFAULT 'active'")
            add_column("role", f"ALTER TABLE {table_name} ADD COLUMN role VARCHAR(50) DEFAULT 'employee'")
            add_column("created_by", f"ALTER TABLE {table_name} ADD COLUMN created_by VARCHAR(255)")
            add_column("updated_by", f"ALTER TABLE {table_name} ADD COLUMN updated_by VARCHAR(255)")
        
        # For products, add status if missing
        if table_name == "products":
            add_column("status", f"ALTER TABLE {table_name} ADD COLUMN status VARCHAR(50) DEFAULT 'active'")
            # Add store_id column if missing
            add_column("store_id", f"ALTER TABLE {table_name} ADD COLUMN store_id VARCHAR(255) REFERENCES companies(id)")
            # Rename unit_price to mrp_price if needed
            if "unit_price" in columns and "mrp_price" not in columns:
                try:
                    with engine.begin() as connection:
                        connection.execute(text(f"ALTER TABLE {table_name} RENAME COLUMN unit_price TO mrp_price"))
                    print(f"Renamed unit_price to mrp_price in {table_name} table.")
                except Exception as e:
                    print(f"Warning: unable to rename unit_price to mrp_price in {table_name} table: {e}")

# Database Models
class Profile(Base):
    __tablename__ = "profiles"
    
    id = Column(String, primary_key=True)
    full_name = Column(String, nullable=False)
    email = Column(String, unique=True, nullable=False)
    username = Column(String, unique=True, nullable=True)
    password_hash = Column(String, nullable=False)
    phone = Column(String)
    status = Column(String, default="active")  # active, inactive, suspended
    role = Column(String, default="employee")  # admin, manager, employee
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    updated_by = Column(String, nullable=True)  # Store user name, not ID
    roles = relationship("UserRole", back_populates="user")

class UserRole(Base):
    __tablename__ = "user_roles"
    
    id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("profiles.id"), nullable=False)
    role = Column(String, nullable=False)  # admin, manager, employee
    created_at = Column(DateTime, default=datetime.utcnow)
    user = relationship("Profile", back_populates="roles")

class Category(Base):
    __tablename__ = "categories"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    description = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Subcategory(Base):
    __tablename__ = "subcategories"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    description = Column(Text)
    category_id = Column(String, ForeignKey("categories.id"))
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Country(Base):
    __tablename__ = "countries"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    code = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class UnitOfMeasure(Base):
    __tablename__ = "units_of_measure"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False, unique=True)
    code = Column(String, nullable=False, unique=True)  # e.g., "kg", "l", "pcs"
    description = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Supplier(Base):
    __tablename__ = "suppliers"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    contact_person = Column(String)
    phone = Column(String)
    email = Column(String)
    address = Column(Text)
    payment_terms = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Customer(Base):
    __tablename__ = "customers"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    email = Column(String)
    phone = Column(String)
    address = Column(Text)
    company = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Company(Base):
    __tablename__ = "companies"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    email = Column(String)
    phone = Column(String)
    address = Column(Text)
    website = Column(String)
    tax_id = Column(String)
    registration_number = Column(String)
    business_type = Column(String)
    established_date = Column(String)
    description = Column(Text)
    logo_url = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Product(Base):
    __tablename__ = "products"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    sku = Column(String, unique=True, nullable=False)
    category_id = Column(String, ForeignKey("categories.id"))
    subcategory_id = Column(String, ForeignKey("subcategories.id"))
    supplier_id = Column(String, ForeignKey("suppliers.id"))
    description = Column(Text)
    status = Column(String, default="active")  # active, inactive, discontinued
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    mrp_price = Column(Float, nullable=False)  # Renamed from unit_price
    cost_price = Column(Float, nullable=False)
    uom_id = Column(String, ForeignKey("units_of_measure.id"), nullable=True)
    stock_quantity = Column(Integer, default=0)
    reorder_level = Column(Integer, default=0)
    min_stock_level = Column(Integer, default=0)
    max_stock_level = Column(Integer, default=0)
    image_url = Column(String)
    brand = Column(String)
    model = Column(String)
    manufacturer = Column(String)
    country_of_origin = Column(String)
    assemble_country = Column(String)
    serial_number = Column(String)
    mrp_unit = Column(Float)
    mrp_strip = Column(Float)
    warranty_period = Column(String)
    weight = Column(Float)
    dimensions = Column(String)
    power_consumption = Column(String)
    voltage_rating = Column(String)
    color = Column(String)
    connectivity = Column(String)
    specifications = Column(Text)
    features = Column(Text)
    compatibility = Column(String)
    package_contents = Column(Text)
    emi_management = Column(Boolean, default=False)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)  # Store/Business point ID
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class StockTransaction(Base):
    __tablename__ = "stock_transactions"
    
    id = Column(String, primary_key=True)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    transaction_type = Column(String, nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float)
    reference_id = Column(String)
    notes = Column(Text)
    from_location = Column(String)
    to_location = Column(String)
    reason = Column(String)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, ForeignKey("profiles.id"))
    created_at = Column(DateTime, default=datetime.utcnow)

class Sale(Base):
    __tablename__ = "sales"
    
    id = Column(String, primary_key=True)
    sale_number = Column(String, nullable=True)
    customer_id = Column(String, ForeignKey("customers.id"), nullable=True)
    customer_name = Column(String, nullable=False)
    customer_phone = Column(String)
    customer_email = Column(String)
    total_amount = Column(Float, nullable=False)
    discount = Column(Float, default=0)
    tax = Column(Float, default=0)
    net_amount = Column(Float, nullable=False)
    amount_paid = Column(Float, default=0)
    amount_due = Column(Float, default=0)
    payment_method = Column(String, nullable=False)
    payment_status = Column(String, nullable=False)
    emi_enabled = Column(Boolean, default=False)
    emi_months = Column(Integer)
    emi_amount = Column(Float)
    emi_interest_rate = Column(Float)
    notes = Column(Text)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    status = Column(String, default="active")  # active, inactive, deleted

class SaleItem(Base):
    __tablename__ = "sales_items"
    
    id = Column(String, primary_key=True)
    sale_id = Column(String, ForeignKey("sales.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

class PurchaseOrder(Base):
    __tablename__ = "purchase_orders"
    
    id = Column(String, primary_key=True)
    po_number = Column(String, unique=True, nullable=False)
    chalan_no = Column(String, nullable=True)
    chalan_date = Column(DateTime, nullable=True)
    supplier_id = Column(String, ForeignKey("suppliers.id"), nullable=False)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    amount_paid = Column(Float, default=0)
    amount_due = Column(Float, default=0)
    payment_method = Column(String, nullable=True)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")  # active, inactive, deleted
    approved_by = Column(String, nullable=True)  # Store user name, not ID
    approved_at = Column(DateTime)
    items = relationship("PurchaseOrderItem", back_populates="purchase_order", cascade="all, delete-orphan")

class PurchaseOrderItem(Base):
    __tablename__ = "purchase_order_items"
    
    id = Column(String, primary_key=True)
    purchase_order_id = Column(String, ForeignKey("purchase_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    purchase_order = relationship("PurchaseOrder", back_populates="items")

class SalesReturnOrder(Base):
    __tablename__ = "sales_return_orders"
    
    id = Column(String, primary_key=True)
    sr_number = Column(String, unique=True, nullable=False)
    customer_id = Column(String, ForeignKey("customers.id"), nullable=True)
    customer_name = Column(String, nullable=True)
    sale_id = Column(String, ForeignKey("sales.id"), nullable=True)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")  # active, inactive, deleted
    approved_by = Column(String, nullable=True)  # Store user name, not ID
    approved_at = Column(DateTime)
    items = relationship("SalesReturnItem", back_populates="sales_return_order", cascade="all, delete-orphan")

class SalesReturnItem(Base):
    __tablename__ = "sales_return_items"
    
    id = Column(String, primary_key=True)
    sales_return_order_id = Column(String, ForeignKey("sales_return_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    reason = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    sales_return_order = relationship("SalesReturnOrder", back_populates="items")

class SupplierReturnOrder(Base):
    __tablename__ = "supplier_return_orders"
    
    id = Column(String, primary_key=True)
    return_number = Column(String, unique=True, nullable=False)
    supplier_id = Column(String, ForeignKey("suppliers.id"), nullable=False)
    status = Column(String, default="pending")
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")  # active, inactive, deleted
    approved_by = Column(String, nullable=True)  # Store user name, not ID
    approved_at = Column(DateTime)
    items = relationship("SupplierReturnItem", back_populates="supplier_return_order", cascade="all, delete-orphan")

class SupplierReturnItem(Base):
    __tablename__ = "supplier_return_items"
    
    id = Column(String, primary_key=True)
    supplier_return_order_id = Column(String, ForeignKey("supplier_return_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    reason = Column(String, nullable=True)
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    supplier_return_order = relationship("SupplierReturnOrder", back_populates="items")

class CustomerAccount(Base):
    __tablename__ = "customer_accounts"
    
    id = Column(String, primary_key=True)
    customer_id = Column(String, ForeignKey("customers.id"), unique=True, nullable=False)
    balance = Column(Float, default=0)
    total_sales = Column(Float, default=0)
    total_payments = Column(Float, default=0)
    last_transaction_at = Column(DateTime, default=datetime.utcnow)

class CustomerAccountTransaction(Base):
    __tablename__ = "customer_account_transactions"
    
    id = Column(String, primary_key=True)
    customer_id = Column(String, ForeignKey("customers.id"), nullable=False)
    sale_id = Column(String, ForeignKey("sales.id"), nullable=True)
    transaction_type = Column(String, nullable=False)  # sale, payment, adjustment
    amount = Column(Float, nullable=False)
    balance_after = Column(Float, nullable=False)
    reference_id = Column(String)
    description = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

# Accounts Module Models
class InitialCapital(Base):
    __tablename__ = "initial_capital"
    
    id = Column(String, primary_key=True)
    amount = Column(Float, nullable=False)
    description = Column(Text)
    set_by = Column(String, ForeignKey("profiles.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class AccountTransaction(Base):
    """General ledger for all financial transactions affecting cash balance"""
    __tablename__ = "account_transactions"
    
    id = Column(String, primary_key=True)
    date = Column(DateTime, nullable=False, default=datetime.utcnow)
    description = Column(Text, nullable=False)
    transaction_type = Column(String, nullable=False)  # SALE_RECEIPT, CUSTOMER_PAYMENT, PURCHASE_PAYMENT, EXPENSE, CAPITAL_IN, CAPITAL_OUT, ADJUSTMENT
    amount = Column(Float, nullable=False)  # Positive for cash in, negative for cash out
    balance_after = Column(Float, nullable=False)  # Running balance after this transaction
    reference_id = Column(String)  # ID of related record (sale_id, purchase_id, payment_id, etc.)
    reference_type = Column(String)  # sale, purchase, payment, expense, etc.
    customer_id = Column(String, ForeignKey("customers.id"), nullable=True)
    supplier_id = Column(String, ForeignKey("suppliers.id"), nullable=True)
    created_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class Payment(Base):
    """Records customer payments (can be linked to invoices or on-account)"""
    __tablename__ = "payments"
    
    id = Column(String, primary_key=True)
    customer_id = Column(String, ForeignKey("customers.id"), nullable=False)
    amount = Column(Float, nullable=False)
    payment_date = Column(DateTime, nullable=False, default=datetime.utcnow)
    payment_method = Column(String, nullable=False)  # cash, card, bkash, upay, bank_transfer
    description = Column(Text)
    reference_number = Column(String)  # Check number, transaction ID, etc.
    created_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    allocations = relationship("InvoicePaymentAllocation", back_populates="payment", cascade="all, delete-orphan")

class InvoicePaymentAllocation(Base):
    """Links payments to invoices (many-to-many: one payment can cover multiple invoices, one invoice can be paid by multiple payments)"""
    __tablename__ = "invoice_payment_allocations"
    
    id = Column(String, primary_key=True)
    payment_id = Column(String, ForeignKey("payments.id", ondelete="CASCADE"), nullable=False)
    sale_id = Column(String, ForeignKey("sales.id"), nullable=False)  # Using Sale as Invoice
    amount_applied = Column(Float, nullable=False)  # How much of this payment was applied to this invoice
    created_at = Column(DateTime, default=datetime.utcnow)
    
    # Relationships
    payment = relationship("Payment", back_populates="allocations")

class OpeningStockOrder(Base):
    __tablename__ = "opening_stock_orders"
    
    id = Column(String, primary_key=True)
    os_number = Column(String, unique=True, nullable=False)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")  # active, inactive, deleted
    approved_by = Column(String, nullable=True)  # Store user name, not ID
    approved_at = Column(DateTime)
    items = relationship("OpeningStockItem", back_populates="opening_stock_order", cascade="all, delete-orphan")

class OpeningStockItem(Base):
    __tablename__ = "opening_stock_items"
    
    id = Column(String, primary_key=True)
    opening_stock_order_id = Column(String, ForeignKey("opening_stock_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    opening_stock_order = relationship("OpeningStockOrder", back_populates="items")

class TransferInOrder(Base):
    __tablename__ = "transfer_in_orders"
    
    id = Column(String, primary_key=True)
    ti_number = Column(String, unique=True, nullable=False)
    from_store = Column(String, nullable=False)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")  # active, inactive, deleted
    approved_by = Column(String, nullable=True)  # Store user name, not ID
    approved_at = Column(DateTime)
    items = relationship("TransferInItem", back_populates="transfer_in_order", cascade="all, delete-orphan")

class TransferInItem(Base):
    __tablename__ = "transfer_in_items"
    
    id = Column(String, primary_key=True)
    transfer_in_order_id = Column(String, ForeignKey("transfer_in_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    transfer_in_order = relationship("TransferInOrder", back_populates="items")

class StockAdjustmentOrder(Base):
    __tablename__ = "stock_adjustment_orders"
    
    id = Column(String, primary_key=True)
    sa_number = Column(String, unique=True, nullable=False)
    adjustment_type = Column(String, nullable=False)  # increase, decrease
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")  # active, inactive, deleted
    approved_by = Column(String, nullable=True)  # Store user name, not ID
    approved_at = Column(DateTime)
    items = relationship("StockAdjustmentItem", back_populates="stock_adjustment_order", cascade="all, delete-orphan")

class StockAdjustmentItem(Base):
    __tablename__ = "stock_adjustment_items"
    
    id = Column(String, primary_key=True)
    stock_adjustment_order_id = Column(String, ForeignKey("stock_adjustment_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    reason = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    stock_adjustment_order = relationship("StockAdjustmentOrder", back_populates="items")

class MiscReceiveOrder(Base):
    __tablename__ = "misc_receive_orders"
    
    id = Column(String, primary_key=True)
    mr_number = Column(String, unique=True, nullable=False)
    source = Column(String, nullable=True)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, nullable=True)  # Store user name, not ID
    entry_by = Column(String, nullable=True)  # Store user name, not ID
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)  # Store user name, not ID
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")  # active, inactive, deleted
    approved_by = Column(String, nullable=True)  # Store user name, not ID
    approved_at = Column(DateTime)
    items = relationship("MiscReceiveItem", back_populates="misc_receive_order", cascade="all, delete-orphan")

class MiscReceiveItem(Base):
    __tablename__ = "misc_receive_items"
    
    id = Column(String, primary_key=True)
    misc_receive_order_id = Column(String, ForeignKey("misc_receive_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    misc_receive_order = relationship("MiscReceiveOrder", back_populates="items")

# Transfer Out Models
class TransferOutOrder(Base):
    __tablename__ = "transfer_out_orders"
    
    id = Column(String, primary_key=True)
    to_number = Column(String, unique=True, nullable=False)
    to_store = Column(String, nullable=False)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    entry_by = Column(String, nullable=True)
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")
    approved_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    approved_at = Column(DateTime)
    items = relationship("TransferOutItem", back_populates="transfer_out_order", cascade="all, delete-orphan")

class TransferOutItem(Base):
    __tablename__ = "transfer_out_items"
    
    id = Column(String, primary_key=True)
    transfer_out_order_id = Column(String, ForeignKey("transfer_out_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    transfer_out_order = relationship("TransferOutOrder", back_populates="items")

# Misc Issue Models
class MiscIssueOrder(Base):
    __tablename__ = "misc_issue_orders"
    
    id = Column(String, primary_key=True)
    mi_number = Column(String, unique=True, nullable=False)
    issue_type = Column(String, nullable=True)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    entry_by = Column(String, nullable=True)
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")
    approved_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    approved_at = Column(DateTime)
    items = relationship("MiscIssueItem", back_populates="misc_issue_order", cascade="all, delete-orphan")

class MiscIssueItem(Base):
    __tablename__ = "misc_issue_items"
    
    id = Column(String, primary_key=True)
    misc_issue_order_id = Column(String, ForeignKey("misc_issue_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    issue_type = Column(String, nullable=True)
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    misc_issue_order = relationship("MiscIssueOrder", back_populates="items")

# Production Out Models
class ProductionOutOrder(Base):
    __tablename__ = "production_out_orders"
    
    id = Column(String, primary_key=True)
    po_number = Column(String, unique=True, nullable=False)
    production_order = Column(String, nullable=True)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    entry_by = Column(String, nullable=True)
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")
    approved_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    approved_at = Column(DateTime)
    items = relationship("ProductionOutItem", back_populates="production_out_order", cascade="all, delete-orphan")

class ProductionOutItem(Base):
    __tablename__ = "production_out_items"
    
    id = Column(String, primary_key=True)
    production_out_order_id = Column(String, ForeignKey("production_out_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    production_order = Column(String, nullable=True)
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    production_out_order = relationship("ProductionOutOrder", back_populates="items")

# Purchase Return Models
class PurchaseReturnOrder(Base):
    __tablename__ = "purchase_return_orders"
    
    id = Column(String, primary_key=True)
    pr_number = Column(String, unique=True, nullable=False)
    supplier_id = Column(String, ForeignKey("suppliers.id"), nullable=True)
    status = Column(String, default="pending")  # pending, approved
    notes = Column(Text)
    total_amount = Column(Float, default=0)
    store_id = Column(String, ForeignKey("companies.id"), nullable=True)
    created_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    entry_by = Column(String, nullable=True)
    entry_at = Column(DateTime, default=datetime.utcnow)
    update_by = Column(String, nullable=True)
    update_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    record_status = Column(String, default="active")
    approved_by = Column(String, ForeignKey("profiles.id"), nullable=True)
    approved_at = Column(DateTime)
    items = relationship("PurchaseReturnItem", back_populates="purchase_return_order", cascade="all, delete-orphan")

class PurchaseReturnItem(Base):
    __tablename__ = "purchase_return_items"
    
    id = Column(String, primary_key=True)
    purchase_return_order_id = Column(String, ForeignKey("purchase_return_orders.id"), nullable=False)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    reason = Column(String, nullable=True)
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    purchase_return_order = relationship("PurchaseReturnOrder", back_populates="items")

# New Stock Management Tables
class ElcReceiveMaster(Base):
    __tablename__ = "elc_receive_master"
    
    receive_pk_no = Column(Integer, primary_key=True, autoincrement=True)
    chalan_date = Column(DateTime, nullable=False, default=datetime.utcnow)
    chalan_no = Column(String(100), nullable=True)
    category = Column(String, nullable=True)
    supplier_name = Column(String, nullable=True)
    product_model_number = Column(String, nullable=True)
    receive_type = Column(String(50), nullable=True)
    status = Column(Integer, nullable=True, default=1)
    au_entry_by = Column(Integer, nullable=False)
    au_entry_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    au_update_by = Column(Integer, nullable=True)
    au_update_at = Column(DateTime, nullable=True)

class ElcReceiveDetails(Base):
    __tablename__ = "elc_receive_details"
    
    receivedtl_pk_no = Column(Integer, primary_key=True, autoincrement=True)
    receive_pk_no = Column(Integer, ForeignKey("elc_receive_master.receive_pk_no"), nullable=True)
    chalan_no = Column(String(100), nullable=True)
    item_barcode = Column(String(200), nullable=True)
    item_pk_no = Column(Integer, nullable=False)
    item_name = Column(String(200), nullable=True)
    receive_quantity = Column(Float, nullable=False, default=0)
    unit_price = Column(Float, nullable=True)
    status = Column(Integer, nullable=True, default=0)
    au_entry_by = Column(Integer, nullable=False)
    au_entry_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    au_update_by = Column(Integer, nullable=True)
    au_update_at = Column(DateTime, nullable=True)
    adj_reason = Column(String(1000), nullable=True)
    adj_type = Column(String(100), nullable=True)
    remarks = Column(String(200), nullable=True)

class ElcIssueMaster(Base):
    __tablename__ = "elc_issue_master"
    
    issue_pk_no = Column(Integer, primary_key=True, autoincrement=True)
    chalan_date = Column(DateTime, nullable=False, default=datetime.utcnow)
    chalan_no = Column(String(100), nullable=True)
    category = Column(String, nullable=True)
    supplier_name = Column(String, nullable=True)
    product_model_number = Column(String, nullable=True)
    issue_type = Column(String(50), nullable=True)
    status = Column(Integer, nullable=True, default=1)
    au_entry_by = Column(Integer, nullable=False)
    au_entry_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    au_update_by = Column(Integer, nullable=True)
    au_update_at = Column(DateTime, nullable=True)

class ElcIssueDetails(Base):
    __tablename__ = "elc_issue_details"
    
    issuedtl_pk_no = Column(Integer, primary_key=True, autoincrement=True)
    issue_pk_no = Column(Integer, ForeignKey("elc_issue_master.issue_pk_no"), nullable=True)
    chalan_no = Column(String(100), nullable=True)
    item_barcode = Column(String(200), nullable=True)
    item_pk_no = Column(Integer, nullable=False)
    item_name = Column(String(200), nullable=True)
    issue_quantity = Column(Float, nullable=False, default=0)
    unit_price = Column(Float, nullable=True)
    status = Column(Integer, nullable=True, default=0)
    au_entry_by = Column(Integer, nullable=False)
    au_entry_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    au_update_by = Column(Integer, nullable=True)
    au_update_at = Column(DateTime, nullable=True)
    adj_reason = Column(String(1000), nullable=True)
    adj_type = Column(String(100), nullable=True)
    remarks = Column(String(200), nullable=True)

# Dependency to get database session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Authentication helper functions
def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        # Fallback verification
        import hashlib
        return hashlib.sha256(plain_password.encode()).hexdigest() == hashed_password

def get_password_hash(password: str) -> str:
    try:
        return pwd_context.hash(password)
    except Exception:
        # Fallback to simple hash if bcrypt fails
        import hashlib
        return hashlib.sha256(password.encode()).hexdigest()

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def get_user_by_email(db: Session, email: str):
    return (
        db.query(Profile)
        .filter(func.lower(Profile.email) == email.lower())
        .first()
    )

def get_user_by_username(db: Session, username: str):
    # Try to find user by username first
    user = (
        db.query(Profile)
        .filter(func.lower(Profile.username) == username.lower())
        .first()
    )
    # If not found, try to find by email (for backwards compatibility)
    if not user:
        user = (
            db.query(Profile)
            .filter(func.lower(Profile.email) == username.lower())
            .first()
        )
    return user

# Chalan Generation Functions
def generate_chalan_number(receive_type: str, db: Session) -> str:
    """
    Generate chalan number in format: TYPE + 6 digits + MMYYYY
    Examples: OP000001112025, TR000001112025, ADJ000001112025
    """
    from datetime import datetime
    
    # Get current month and year
    now = datetime.now()
    month_year = f"{now.month:02d}{now.year}"
    
    # Map receive types to prefixes
    type_prefixes = {
        'OP': 'OP',      # Opening Stock
        'TRNS': 'TR',    # Transfer
        'ADJ': 'ADJ',    # Adjustment
        'PUR': 'PUR',    # Purchase
        'RET': 'RET'     # Return
    }
    
    prefix = type_prefixes.get(receive_type, 'GEN')
    
    # Get the next sequential number for this type and month/year
    # Count existing records for this type and month/year
    if receive_type in ['OP', 'TRNS', 'ADJ']:
        # For receive types, check elc_receive_master table
        count = db.query(ElcReceiveMaster).filter(
            ElcReceiveMaster.receive_type == receive_type,
            func.extract('month', ElcReceiveMaster.chalan_date) == now.month,
            func.extract('year', ElcReceiveMaster.chalan_date) == now.year
        ).count()
    else:
        # For issue types, check elc_issue_master table
        count = db.query(ElcIssueMaster).filter(
            ElcIssueMaster.issue_type == receive_type,
            func.extract('month', ElcIssueMaster.chalan_date) == now.month,
            func.extract('year', ElcIssueMaster.chalan_date) == now.year
        ).count()
    
    # Generate next sequential number (1-based)
    next_number = count + 1
    
    # Format as 6-digit number with leading zeros
    sequential = f"{next_number:06d}"
    
    # Combine: PREFIX + 6 digits + MMYYYY
    chalan_no = f"{prefix}{sequential}{month_year}"
    
    return chalan_no

def generate_po_number(db: Session) -> str:
    """
    Generate Purchase Order number in format: POXXXXXX
    Example: PO100001
    """
    # Get the next sequential number
    count = db.query(PurchaseOrder).filter(
        PurchaseOrder.po_number.like("PO%")
    ).count()
    
    # Generate next sequential number (1-based)
    next_number = count + 1
    
    # Format as 6-digit number with leading zeros
    sequential = f"{next_number:06d}"
    
    return f"PO{sequential}"

def generate_order_number(db: Session, model_class, number_field: str, prefix: str) -> str:
    """
    Generic function to generate order numbers in format: PREFIXXXXXXX
    Example: SR100001, OS100020
    """
    # Get the next sequential number
    count = db.query(model_class).filter(
        getattr(model_class, number_field).like(f"{prefix}%")
    ).count()
    
    # Generate next sequential number (1-based)
    next_number = count + 1
    
    # Format as 6-digit number with leading zeros
    sequential = f"{next_number:06d}"
    
    return f"{prefix}{sequential}"

def generate_sr_number(db: Session) -> str:
    """Generate Sales Return number: SRXXXXXX"""
    return generate_order_number(db, SalesReturnOrder, "sr_number", "SR")

def generate_os_number(db: Session) -> str:
    """Generate Opening Stock number: OSXXXXXX"""
    return generate_order_number(db, OpeningStockOrder, "os_number", "OS")

def generate_ti_number(db: Session) -> str:
    """Generate Transfer In number: TIXXXXXX"""
    return generate_order_number(db, TransferInOrder, "ti_number", "TI")

def generate_sa_number(db: Session) -> str:
    """Generate Stock Adjustment number: SAXXXXXX"""
    return generate_order_number(db, StockAdjustmentOrder, "sa_number", "SA")

def generate_mr_number(db: Session) -> str:
    """Generate Misc Receive number: MRXXXXXX"""
    return generate_order_number(db, MiscReceiveOrder, "mr_number", "MR")

def generate_sale_number(db: Session) -> str:
    """Generate Sale number: SLXXXXXX"""
    return generate_order_number(db, Sale, "sale_number", "SL")

def generate_supplier_return_number(db: Session) -> str:
    """Generate Supplier Return number: SRNXXXXXX"""
    return generate_order_number(db, SupplierReturnOrder, "return_number", "SRN")

def generate_to_number(db: Session) -> str:
    """Generate Transfer Out number: TOXXXXXX"""
    return generate_order_number(db, TransferOutOrder, "to_number", "TO")

def generate_mi_number(db: Session) -> str:
    """Generate Misc Issue number: MIXXXXXX"""
    return generate_order_number(db, MiscIssueOrder, "mi_number", "MI")

def generate_production_out_number(db: Session) -> str:
    """Generate Production Out number: POXXXXXX"""
    return generate_order_number(db, ProductionOutOrder, "po_number", "PO")

def generate_pr_number(db: Session) -> str:
    """Generate Purchase Return number: PRXXXXXX"""
    return generate_order_number(db, PurchaseReturnOrder, "pr_number", "PR")

def generate_numeric_id(db: Session, table_name: str) -> str:
    """
    Generate a numeric ID for a given table.
    Returns a string of numeric digits, maximum 8 characters (e.g., "100000", "100001", "99999999")
    """
    # Get the model class based on table name
    model_map = {
        "profiles": Profile,
        "products": Product,
    }
    
    model_class = model_map.get(table_name)
    if not model_class:
        # Fallback to UUID if table not found
        return str(uuid.uuid4())
    
    # Get the highest numeric ID
    existing_ids = db.query(model_class.id).all()
    max_id = 99999  # Start from 100000 (6 digits) to ensure consistency
    
    for (id_val,) in existing_ids:
        try:
            # Try to parse as integer
            num_id = int(id_val)
            if num_id > max_id:
                max_id = num_id
        except (ValueError, TypeError):
            # Skip non-numeric IDs (UUIDs, etc.)
            continue
    
    # Generate next numeric ID (max 8 digits: 99999999)
    next_id = max_id + 1
    
    # Cap at 99999999 (8 digits maximum)
    if next_id > 99999999:
        raise ValueError(f"Cannot generate ID for {table_name}: Maximum ID limit (99999999) reached")
    
    # Format as string without leading zeros, but ensure minimum 6 digits for consistency
    # This will give us IDs like: 100000, 100001, ..., 99999999
    if next_id < 100000:
        return f"{next_id:06d}"  # Pad to 6 digits if less than 100000
    else:
        return str(next_id)  # Return as-is (will be 6-8 digits)

def is_numeric_id(user_id: str) -> bool:
    """Check if a user ID is numeric and within 8 characters"""
    try:
        num_id = int(user_id)
        return len(user_id) <= 8 and num_id > 0
    except (ValueError, TypeError):
        return False

def migrate_user_ids_to_numeric(db: Session):
    """
    Migrate existing UUID-based user IDs to numeric IDs.
    Updates all foreign key references in related tables.
    """
    try:
        # Get all users with non-numeric IDs
        all_users = db.query(Profile).all()
        users_to_migrate = [u for u in all_users if not is_numeric_id(u.id)]
        
        if not users_to_migrate:
            print("All user IDs are already numeric.")
            return
        
        print(f"Found {len(users_to_migrate)} users with non-numeric IDs. Migrating to numeric IDs...")
        
        # Create mapping of old ID to new ID
        id_mapping = {}
        
        for user in users_to_migrate:
            old_id = user.id
            # Generate new numeric ID, but make sure it doesn't conflict with existing numeric IDs
            new_id = generate_numeric_id(db, "profiles")
            # Double-check the new ID doesn't already exist
            existing = db.query(Profile).filter(Profile.id == new_id).first()
            if existing and existing.id != old_id:
                # If conflict, find next available
                max_num = int(new_id)
                while db.query(Profile).filter(Profile.id == str(max_num)).first():
                    max_num += 1
                new_id = str(max_num) if max_num <= 99999999 else f"{max_num:08d}"
            id_mapping[old_id] = new_id
            print(f"  Migrating user {user.full_name} ({old_id}) -> {new_id}")
        
        # Update all foreign key references BEFORE updating the profiles table
        # Tables that reference profiles.id:
        tables_to_update = [
            ("user_roles", "user_id"),
            ("stock_transactions", "created_by"),
            ("opening_stock_orders", "created_by"),
            ("opening_stock_orders", "approved_by"),
            ("transfer_in_orders", "created_by"),
            ("transfer_in_orders", "approved_by"),
            ("stock_adjustment_orders", "created_by"),
            ("stock_adjustment_orders", "approved_by"),
            ("misc_receive_orders", "created_by"),
            ("misc_receive_orders", "approved_by"),
            ("transfer_out_orders", "created_by"),
            ("transfer_out_orders", "approved_by"),
            ("misc_issue_orders", "created_by"),
            ("misc_issue_orders", "approved_by"),
            ("production_out_orders", "created_by"),
            ("production_out_orders", "approved_by"),
            ("purchase_return_orders", "created_by"),
            ("purchase_return_orders", "approved_by"),
            ("supplier_return_orders", "created_by"),
            ("supplier_return_orders", "approved_by"),
            ("account_transactions", "created_by"),
        ]
        
        # Update foreign key references first
        updated_count = 0
        for table_name, column_name in tables_to_update:
            for old_id, new_id in id_mapping.items():
                try:
                    result = db.execute(
                        text(f"UPDATE {table_name} SET {column_name} = :new_id WHERE {column_name} = :old_id"),
                        {"new_id": new_id, "old_id": old_id}
                    )
                    if result.rowcount > 0:
                        updated_count += result.rowcount
                except Exception as e:
                    # Table or column might not exist, skip silently
                    pass
        
        # Now update user IDs in profiles table (this is the primary key)
        for old_id, new_id in id_mapping.items():
            try:
                # For SQLite/PostgreSQL, we need to handle primary key updates carefully
                # First, update the user record
                user = db.query(Profile).filter(Profile.id == old_id).first()
                if user:
                    # Create a temporary new user with new ID, copy data, then delete old
                    # Actually, simpler: use raw SQL to update
                    db.execute(
                        text("UPDATE profiles SET id = :new_id WHERE id = :old_id"),
                        {"new_id": new_id, "old_id": old_id}
                    )
            except Exception as e:
                print(f"  Error updating profile {old_id} to {new_id}: {e}")
                continue
        
        db.commit()
        print(f"Successfully migrated {len(id_mapping)} users to numeric IDs (updated {updated_count} foreign key references)")
    except Exception as e:
        print(f"Warning: Could not migrate user IDs to numeric: {e}")
        import traceback
        traceback.print_exc()
        db.rollback()

def parse_date_range(start_date: Optional[str], end_date: Optional[str]) -> Tuple[Optional[datetime], Optional[datetime]]:
    start_dt = None
    end_dt = None

    def parse(value: str, end: bool = False) -> datetime:
        try:
            parsed_date = datetime.strptime(value, "%Y-%m-%d")
            return datetime.combine(parsed_date.date(), time.max if end else time.min)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")

    if start_date:
        start_dt = parse(start_date, end=False)
    if end_date:
        end_dt = parse(end_date, end=True)
    if start_dt and end_dt and end_dt < start_dt:
        raise HTTPException(status_code=400, detail="end_date must be greater than or equal to start_date.")
    return start_dt, end_dt

def ensure_customer_account(db: Session, customer_id: str) -> CustomerAccount:
    account = db.query(CustomerAccount).filter(CustomerAccount.customer_id == customer_id).first()
    if not account:
        account = CustomerAccount(
            id=str(uuid.uuid4()),
            customer_id=customer_id,
            balance=0,
            total_sales=0,
            total_payments=0,
            last_transaction_at=datetime.utcnow()
        )
        db.add(account)
        db.flush()
    return account

def record_customer_transaction(
    db: Session,
    customer_id: str,
    transaction_type: str,
    amount: float,
    reference_id: Optional[str] = None,
    description: Optional[str] = None,
    sale_id: Optional[str] = None
) -> Optional[CustomerAccountTransaction]:
    if amount == 0:
        return None

    account = ensure_customer_account(db, customer_id)
    new_balance = (account.balance or 0) + amount
    account.balance = new_balance if new_balance >= 0 else 0

    if transaction_type == "sale":
        account.total_sales = (account.total_sales or 0) + amount
    elif transaction_type == "payment":
        account.total_payments = (account.total_payments or 0) + abs(amount)

    account.last_transaction_at = datetime.utcnow()
    db.add(account)

    transaction = CustomerAccountTransaction(
        id=str(uuid.uuid4()),
        customer_id=customer_id,
        sale_id=sale_id,
        transaction_type=transaction_type,
        amount=amount,
        balance_after=account.balance,
        reference_id=reference_id,
        description=description,
        created_at=datetime.utcnow()
    )
    db.add(transaction)
    return transaction

def resolve_sale_customer_id(db: Session, sale_data: Dict[str, Optional[str]]) -> Optional[str]:
    customer_id = sale_data.get("customer_id")
    if customer_id:
        return customer_id

    phone = sale_data.get("customer_phone")
    email = sale_data.get("customer_email")
    name = sale_data.get("customer_name") or "Walk-in Customer"

    existing_customer = None
    if phone:
        existing_customer = db.query(Customer).filter(func.lower(Customer.phone) == phone.lower()).first()
    if not existing_customer and email:
        existing_customer = db.query(Customer).filter(func.lower(Customer.email) == email.lower()).first()

    if existing_customer:
        sale_data["customer_id"] = existing_customer.id
        updated = False
        if not existing_customer.name and name:
            existing_customer.name = name
            updated = True
        if not existing_customer.phone and phone:
            existing_customer.phone = phone
            updated = True
        if not existing_customer.email and email:
            existing_customer.email = email
            updated = True
        if updated:
            db.add(existing_customer)
        return existing_customer.id

    if phone or email:
        new_customer = Customer(
            id=str(uuid.uuid4()),
            name=name,
            phone=phone,
            email=email,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        db.add(new_customer)
        db.flush()
        sale_data["customer_id"] = new_customer.id
        return new_customer.id

    return None

def authenticate_user(db: Session, username: str, password: str):
    try:
        if not username:
            return False

        normalized = username.strip().lower()
        if not normalized:
            return False

        user = get_user_by_username(db, normalized)

        if not user:
            return False
        
        # Check if user has a password hash
        if not user.password_hash:
            return False
            
        if not verify_password(password, user.password_hash):
            return False
        return user
    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Error in authenticate_user: {str(e)}", exc_info=True)
        return False

def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        token = credentials.credentials
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    
    user = db.query(Profile).filter(Profile.id == user_id).first()
    if user is None:
        raise credentials_exception
    return user

def get_store_stock_quantity(db: Session, product_id: str, store_id: Optional[str]) -> int:
    """
    Calculate the available stock quantity for a product in a specific store.
    If store_id is None, returns the product's global stock_quantity.
    Otherwise, calculates stock from stock_transactions for that store.
    If no transactions exist for the store, falls back to product.stock_quantity if:
    - Product belongs to that store (product.store_id == store_id), OR
    - Product has no store_id assigned (product.store_id is None/empty)
    """
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        return 0
    
    if not store_id:
        # If no store specified, return global stock
        return product.stock_quantity or 0
    
    # Calculate stock from transactions for this store
    transactions = db.query(StockTransaction).filter(
        StockTransaction.product_id == product_id,
        StockTransaction.store_id == store_id
    ).all()
    
    if transactions:
        # If transactions exist, calculate from them
        stock = sum(tx.quantity for tx in transactions)
        return max(0, stock)
    else:
        # If no transactions exist for this store, use fallback logic
        # Fallback to product.stock_quantity if:
        # 1. Product belongs to this store, OR
        # 2. Product has no store_id assigned (can be used in any store)
        if not product.store_id or product.store_id == store_id:
            return product.stock_quantity or 0
        else:
            # Product belongs to a different store and has no transactions for this store = 0 stock
            return 0  # Ensure stock is never negative

def get_store_name(db: Session, store_id: Optional[str]) -> str:
    """Get store name from store_id"""
    if not store_id:
        return "Global"
    store = db.query(Company).filter(Company.id == store_id).first()
    return store.name if store else f"Store {store_id[:8]}"

def get_sarkar_pharmacy_store_id(db: Session) -> Optional[str]:
    """Get the store ID for 'Sarkar Pharmacy' company"""
    sarkar_pharmacy = db.query(Company).filter(func.lower(Company.name) == "sarkar pharmacy").first()
    return sarkar_pharmacy.id if sarkar_pharmacy else None

def ensure_products_have_store_id(db: Session):
    """Ensure all products have a store_id. Set to Sarkar Pharmacy if missing."""
    try:
        sarkar_store_id = get_sarkar_pharmacy_store_id(db)
        if not sarkar_store_id:
            print("Warning: 'Sarkar Pharmacy' company not found. Cannot set default store_id for products.")
            return
        
        # Check if store_id column exists before trying to update
        try:
            # Try to query with store_id filter - if column doesn't exist, this will fail
            products_without_store = db.query(Product).filter(Product.store_id.is_(None)).all()
            if products_without_store:
                for product in products_without_store:
                    product.store_id = sarkar_store_id
                db.commit()
                print(f"Updated {len(products_without_store)} products with default store_id (Sarkar Pharmacy)")
        except Exception as e:
            # Column doesn't exist yet, skip this update
            print(f"Note: store_id column not found in products table yet. Run database migration to add it. Error: {e}")
    except Exception as e:
        print(f"Warning: Unable to set default store_id for products: {e}")
        db.rollback()

# Accounts Module Helper Functions
def get_current_cash_balance(db: Session) -> float:
    """Calculate current cash balance from initial capital and all transactions"""
    # Get initial capital
    initial_capital = db.query(InitialCapital).order_by(InitialCapital.created_at.desc()).first()
    base_balance = initial_capital.amount if initial_capital else 0.0
    
    # Sum all transactions
    result = db.query(func.sum(AccountTransaction.amount)).scalar()
    total_transactions = result if result is not None else 0.0
    
    return base_balance + total_transactions

def get_last_transaction_balance(db: Session) -> float:
    """Get the balance_after from the most recent transaction, or initial capital if no transactions"""
    last_transaction = db.query(AccountTransaction).order_by(AccountTransaction.date.desc(), AccountTransaction.created_at.desc()).first()
    if last_transaction:
        return last_transaction.balance_after
    
    initial_capital = db.query(InitialCapital).order_by(InitialCapital.created_at.desc()).first()
    return initial_capital.amount if initial_capital else 0.0

def create_account_transaction(
    db: Session,
    description: str,
    transaction_type: str,
    amount: float,
    reference_id: Optional[str] = None,
    reference_type: Optional[str] = None,
    customer_id: Optional[str] = None,
    supplier_id: Optional[str] = None,
    created_by: Optional[str] = None,
    transaction_date: Optional[datetime] = None
) -> AccountTransaction:
    """Create an account transaction and update running balance"""
    current_balance = get_last_transaction_balance(db)
    new_balance = current_balance + amount
    
    transaction = AccountTransaction(
        id=str(uuid.uuid4()),
        date=transaction_date or datetime.utcnow(),
        description=description,
        transaction_type=transaction_type,
        amount=amount,
        balance_after=new_balance,
        reference_id=reference_id,
        reference_type=reference_type,
        customer_id=customer_id,
        supplier_id=supplier_id,
        created_by=created_by,
        created_at=datetime.utcnow()
    )
    db.add(transaction)
    return transaction

def allocate_payment_to_invoices(
    db: Session,
    payment_id: str,
    customer_id: str,
    payment_amount: float,
    invoice_ids: Optional[List[str]] = None
) -> List[InvoicePaymentAllocation]:
    """Allocate a payment to invoices (oldest first if invoice_ids not specified)"""
    allocations = []
    remaining_amount = payment_amount
    
    if invoice_ids:
        # Allocate to specific invoices
        for invoice_id in invoice_ids:
            if remaining_amount <= 0:
                break
            
            sale = db.query(Sale).filter(Sale.id == invoice_id, Sale.customer_id == customer_id).first()
            if not sale:
                continue
            
            due_amount = sale.amount_due or 0
            if due_amount <= 0:
                continue
            
            amount_to_apply = min(remaining_amount, due_amount)
            
            # Update sale
            sale.amount_paid = (sale.amount_paid or 0) + amount_to_apply
            sale.amount_due = max(0, (sale.amount_due or 0) - amount_to_apply)
            sale.payment_status = "completed" if sale.amount_due == 0 else "partial"
            
            # Create allocation
            allocation = InvoicePaymentAllocation(
                id=str(uuid.uuid4()),
                payment_id=payment_id,
                sale_id=invoice_id,
                amount_applied=amount_to_apply,
                created_at=datetime.utcnow()
            )
            db.add(allocation)
            allocations.append(allocation)
            remaining_amount -= amount_to_apply
    else:
        # Auto-allocate to oldest unpaid invoices
        unpaid_sales = db.query(Sale).filter(
            Sale.customer_id == customer_id,
            Sale.amount_due > 0
        ).order_by(Sale.created_at.asc()).all()
        
        for sale in unpaid_sales:
            if remaining_amount <= 0:
                break
            
            due_amount = sale.amount_due or 0
            amount_to_apply = min(remaining_amount, due_amount)
            
            # Update sale
            sale.amount_paid = (sale.amount_paid or 0) + amount_to_apply
            sale.amount_due = max(0, (sale.amount_due or 0) - amount_to_apply)
            sale.payment_status = "completed" if sale.amount_due == 0 else "partial"
            
            # Create allocation
            allocation = InvoicePaymentAllocation(
                id=str(uuid.uuid4()),
                payment_id=payment_id,
                sale_id=sale.id,
                amount_applied=amount_to_apply,
                created_at=datetime.utcnow()
            )
            db.add(allocation)
            allocations.append(allocation)
            remaining_amount -= amount_to_apply
    
    return allocations

def calculate_profit_for_sale(db: Session, sale_id: str) -> float:
    """Calculate profit for a sale (revenue - cost of goods sold)"""
    sale = db.query(Sale).filter(Sale.id == sale_id).first()
    if not sale:
        return 0.0
    
    sale_items = db.query(SaleItem).filter(SaleItem.sale_id == sale_id).all()
    total_revenue = sale.net_amount or 0
    total_cost = 0.0
    
    for item in sale_items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        if product:
            cost_price = product.cost_price or 0
            total_cost += cost_price * item.quantity
    
    return total_revenue - total_cost

# Pydantic models for requests
class LoginRequest(BaseModel):
    username: Optional[str] = None
    email: Optional[EmailStr] = None
    password: str

class RegisterRequest(BaseModel):
    full_name: str
    username: str
    email: str
    password: str
    phone: Optional[str] = None

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    user_id: Optional[str] = None

class CategoryCreate(BaseModel):
    name: str
    description: Optional[str] = None

class SubcategoryCreate(BaseModel):
    name: str
    description: Optional[str] = None
    category_id: Optional[str] = None

class CountryCreate(BaseModel):
    name: str
    code: str

class SupplierCreate(BaseModel):
    name: str
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    payment_terms: Optional[str] = None

class CustomerCreate(BaseModel):
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    company: Optional[str] = None

class CompanyCreate(BaseModel):
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    website: Optional[str] = None
    tax_id: Optional[str] = None
    registration_number: Optional[str] = None
    business_type: Optional[str] = None
    established_date: Optional[str] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None

class ProductCreate(BaseModel):
    # Note: unit_price is accepted for backward compatibility but stored as mrp_price
    name: str
    sku: str
    category_id: Optional[str] = None
    subcategory_id: Optional[str] = None
    supplier_id: Optional[str] = None
    description: Optional[str] = None
    mrp_price: Optional[float] = None
    unit_price: Optional[float] = None  # Backward compatibility - maps to mrp_price
    cost_price: float
    uom_id: Optional[str] = None
    stock_quantity: int = 0
    reorder_level: int = 0
    min_stock_level: int = 0
    max_stock_level: int = 0
    image_url: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    manufacturer: Optional[str] = None
    country_of_origin: Optional[str] = None
    assemble_country: Optional[str] = None
    serial_number: Optional[str] = None
    mrp_unit: Optional[float] = None
    mrp_strip: Optional[float] = None
    warranty_period: Optional[str] = None
    weight: Optional[float] = None
    dimensions: Optional[str] = None
    power_consumption: Optional[str] = None
    voltage_rating: Optional[str] = None
    color: Optional[str] = None
    connectivity: Optional[str] = None
    specifications: Optional[str] = None
    features: Optional[str] = None
    compatibility: Optional[str] = None
    package_contents: Optional[str] = None
    emi_management: bool = False
    store_id: Optional[str] = None  # Store/Business point ID

class StockTransactionCreate(BaseModel):
    product_id: str
    transaction_type: str
    quantity: int
    unit_price: Optional[float] = None
    reference_id: Optional[str] = None
    notes: Optional[str] = None
    from_location: Optional[str] = None
    to_location: Optional[str] = None
    reason: Optional[str] = None
    created_by: Optional[str] = None

class SaleCreate(BaseModel):
    customer_id: Optional[str] = None
    customer_name: str
    customer_phone: Optional[str] = None
    customer_email: Optional[str] = None
    total_amount: float
    discount: float = 0
    tax: float = 0
    net_amount: float
    amount_paid: Optional[float] = None
    amount_due: Optional[float] = None
    payment_method: str
    payment_status: str
    emi_enabled: bool = False
    emi_months: Optional[int] = None
    emi_amount: Optional[float] = None
    emi_interest_rate: Optional[float] = None
    notes: Optional[str] = None
    created_by: Optional[str] = None
    store_id: Optional[str] = None

class SaleItemCreate(BaseModel):
    sale_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float

class PurchaseOrderItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float

class PurchaseOrderCreate(BaseModel):
    supplier_id: str
    notes: Optional[str] = None
    store_id: Optional[str] = None
    chalan_no: Optional[str] = None
    chalan_date: Optional[date] = None
    items: List[PurchaseOrderItemCreate]
    amount_paid: Optional[float] = None
    amount_due: Optional[float] = None
    payment_method: Optional[str] = None

class PurchaseOrderUpdate(BaseModel):
    supplier_id: Optional[str] = None
    notes: Optional[str] = None
    store_id: Optional[str] = None
    chalan_no: Optional[str] = None
    chalan_date: Optional[date] = None
    items: Optional[List[PurchaseOrderItemCreate]] = None
    amount_paid: Optional[float] = None
    amount_due: Optional[float] = None
    payment_method: Optional[str] = None

# Sales Return Models
class SalesReturnItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    reason: Optional[str] = None

class SalesReturnCreate(BaseModel):
    customer_id: Optional[str] = None
    customer_name: Optional[str] = None
    sale_id: Optional[str] = None
    notes: Optional[str] = None
    items: List[SalesReturnItemCreate]

class SalesReturnUpdate(BaseModel):
    customer_id: Optional[str] = None
    customer_name: Optional[str] = None
    sale_id: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[SalesReturnItemCreate]] = None

# Supplier Return Models
class SupplierReturnItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    reason: Optional[str] = None
    notes: Optional[str] = None

class SupplierReturnCreate(BaseModel):
    supplier_id: str
    store_id: Optional[str] = None
    notes: Optional[str] = None
    items: List[SupplierReturnItemCreate]

class SupplierReturnUpdate(BaseModel):
    supplier_id: Optional[str] = None
    store_id: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[SupplierReturnItemCreate]] = None

# Account Management Models
class CustomerPaymentCreate(BaseModel):
    customer_id: str
    amount: float
    reference_id: Optional[str] = None
    notes: Optional[str] = None
    sale_id: Optional[str] = None

class SupplierPaymentCreate(BaseModel):
    supplier_id: str
    amount: float
    reference_id: Optional[str] = None
    notes: Optional[str] = None
    purchase_order_id: Optional[str] = None

# Opening Stock Models
class OpeningStockItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float

class OpeningStockCreate(BaseModel):
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[OpeningStockItemCreate]

class OpeningStockUpdate(BaseModel):
    notes: Optional[str] = None
    items: Optional[List[OpeningStockItemCreate]] = None

# Transfer In Models
class TransferInItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float

class TransferInCreate(BaseModel):
    from_store: str
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[TransferInItemCreate]

class TransferInUpdate(BaseModel):
    from_store: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[TransferInItemCreate]] = None

# Stock Adjustment Models
class StockAdjustmentItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    reason: Optional[str] = None

class StockAdjustmentCreate(BaseModel):
    adjustment_type: str  # increase or decrease
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[StockAdjustmentItemCreate]

class StockAdjustmentUpdate(BaseModel):
    adjustment_type: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[StockAdjustmentItemCreate]] = None

# Misc Receive Models
class MiscReceiveItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float

class MiscReceiveCreate(BaseModel):
    source: Optional[str] = None
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[MiscReceiveItemCreate]

class MiscReceiveUpdate(BaseModel):
    source: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[MiscReceiveItemCreate]] = None

# Transfer Out Models
class TransferOutItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float

class TransferOutCreate(BaseModel):
    to_store: str
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[TransferOutItemCreate]

class TransferOutUpdate(BaseModel):
    to_store: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[TransferOutItemCreate]] = None

# Misc Issue Models
class MiscIssueItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    issue_type: Optional[str] = None
    notes: Optional[str] = None

class MiscIssueCreate(BaseModel):
    issue_type: Optional[str] = None
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[MiscIssueItemCreate]

class MiscIssueUpdate(BaseModel):
    issue_type: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[MiscIssueItemCreate]] = None

# Production Out Models
class ProductionOutItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    production_order: Optional[str] = None
    notes: Optional[str] = None

class ProductionOutCreate(BaseModel):
    production_order: Optional[str] = None
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[ProductionOutItemCreate]

class ProductionOutUpdate(BaseModel):
    production_order: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[ProductionOutItemCreate]] = None

# Purchase Return Models
class PurchaseReturnItemCreate(BaseModel):
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    reason: Optional[str] = None
    notes: Optional[str] = None

class PurchaseReturnCreate(BaseModel):
    supplier_id: Optional[str] = None
    notes: Optional[str] = None
    store_id: Optional[str] = None
    items: List[PurchaseReturnItemCreate]

class PurchaseReturnUpdate(BaseModel):
    supplier_id: Optional[str] = None
    notes: Optional[str] = None
    items: Optional[List[PurchaseReturnItemCreate]] = None

# Pydantic models for API
class ProfileResponse(BaseModel):
    id: str
    full_name: str
    email: str
    username: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    status: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class CategoryResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class SubcategoryResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    category_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class CountryResponse(BaseModel):
    id: str
    name: str
    code: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class UnitOfMeasureResponse(BaseModel):
    id: str
    name: str
    code: str
    description: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class UnitOfMeasureCreate(BaseModel):
    name: str
    code: str
    description: Optional[str] = None

class SupplierResponse(BaseModel):
    id: str
    name: str
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    payment_terms: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class CustomerResponse(BaseModel):
    id: str
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    company: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class CompanyResponse(BaseModel):
    id: str
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    website: Optional[str] = None
    tax_id: Optional[str] = None
    registration_number: Optional[str] = None
    business_type: Optional[str] = None
    established_date: Optional[str] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class ProductResponse(BaseModel):
    id: str
    name: str
    sku: str
    category_id: Optional[str] = None
    category: Optional[str] = None
    subcategory_id: Optional[str] = None
    supplier_id: Optional[str] = None
    description: Optional[str] = None
    mrp_price: float
    unit_price: Optional[float] = None  # Backward compatibility
    cost_price: float
    uom_id: Optional[str] = None
    uom: Optional[UnitOfMeasureResponse] = None
    stock_quantity: int
    reorder_level: int
    min_stock_level: int
    max_stock_level: int
    image_url: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    manufacturer: Optional[str] = None
    country_of_origin: Optional[str] = None
    assemble_country: Optional[str] = None
    serial_number: Optional[str] = None
    mrp_unit: Optional[float] = None
    mrp_strip: Optional[float] = None
    warranty_period: Optional[str] = None
    weight: Optional[float] = None
    dimensions: Optional[str] = None
    power_consumption: Optional[str] = None
    voltage_rating: Optional[str] = None
    color: Optional[str] = None
    connectivity: Optional[str] = None
    specifications: Optional[str] = None
    features: Optional[str] = None
    compatibility: Optional[str] = None
    package_contents: Optional[str] = None
    emi_management: bool
    store_id: Optional[str] = None  # Store/Business point ID
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class StockTransactionResponse(BaseModel):
    id: str
    product_id: str
    transaction_type: str
    quantity: int
    unit_price: Optional[float] = None
    reference_id: Optional[str] = None
    notes: Optional[str] = None
    from_location: Optional[str] = None
    to_location: Optional[str] = None
    reason: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

class SaleResponse(BaseModel):
    id: str
    sale_number: Optional[str] = None
    customer_id: Optional[str] = None
    customer_name: str
    customer_phone: Optional[str] = None
    customer_email: Optional[str] = None
    total_amount: float
    discount: float
    tax: float
    net_amount: float
    amount_paid: float
    amount_due: float
    payment_method: str
    payment_status: str
    emi_enabled: bool
    emi_months: Optional[int] = None
    emi_amount: Optional[float] = None
    emi_interest_rate: Optional[float] = None
    notes: Optional[str] = None
    created_by: Optional[str] = None
    store_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    total_overall_due: Optional[float] = None

    class Config:
        from_attributes = True

class SaleItemResponse(BaseModel):
    id: str
    sale_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    created_at: datetime

    class Config:
        from_attributes = True

class PurchaseOrderItemResponse(BaseModel):
    id: str
    purchase_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class PurchaseOrderResponse(BaseModel):
    id: str
    po_number: str
    grn_number: Optional[str] = None
    supplier_id: str
    supplier_name: Optional[str] = None
    status: str
    notes: Optional[str] = None
    total_amount: float
    amount_paid: Optional[float] = 0
    amount_due: Optional[float] = 0
    payment_method: Optional[str] = None
    store_id: Optional[str] = None
    chalan_no: Optional[str] = None
    chalan_date: Optional[datetime] = None
    created_by: Optional[str] = None
    entry_by: Optional[str] = None
    entry_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[PurchaseOrderItemResponse] = []
    total_overall_due: Optional[float] = None

    class Config:
        from_attributes = True

# Sales Return Response Models
class SalesReturnItemResponse(BaseModel):
    id: str
    sales_return_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    reason: Optional[str] = None
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class SalesReturnResponse(BaseModel):
    id: str
    sr_number: str
    customer_id: Optional[str] = None
    customer_name: Optional[str] = None
    sale_id: Optional[str] = None
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[SalesReturnItemResponse] = []

    class Config:
        from_attributes = True

class SupplierReturnItemResponse(BaseModel):
    id: str
    supplier_return_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    reason: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class SupplierReturnResponse(BaseModel):
    id: str
    return_number: str
    supplier_id: str
    supplier_name: Optional[str] = None
    status: str
    notes: Optional[str] = None
    total_amount: float
    store_id: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[SupplierReturnItemResponse] = []

    class Config:
        from_attributes = True

class SalesReportSummary(BaseModel):
    total_sales: int
    total_revenue: float
    total_discount: float
    total_tax: float
    total_paid: float
    total_due: float
    average_sale: float
    earliest_sale: Optional[datetime] = None
    latest_sale: Optional[datetime] = None

class SalesReportResponseModel(BaseModel):
    summary: SalesReportSummary
    records: List[SaleResponse]

class CustomerAccountSummaryResponse(BaseModel):
    customer_id: str
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_email: Optional[str] = None
    balance: float
    total_sales: float
    total_payments: float
    last_transaction_at: Optional[datetime] = None

class SupplierAccountSummaryResponse(BaseModel):
    supplier_id: str
    supplier_name: Optional[str] = None
    supplier_phone: Optional[str] = None
    supplier_email: Optional[str] = None
    balance: float  # Total amount due (positive = we owe them)
    total_purchases: float
    total_payments: float
    last_transaction_at: Optional[datetime] = None

class CustomerAccountTransactionResponse(BaseModel):
    id: str
    customer_id: str
    sale_id: Optional[str] = None
    transaction_type: str
    amount: float
    balance_after: float
    reference_id: Optional[str] = None
    description: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

# Accounts Module Pydantic Models
class InitialCapitalCreate(BaseModel):
    amount: float
    description: Optional[str] = None

class InitialCapitalResponse(BaseModel):
    id: str
    amount: float
    description: Optional[str] = None
    set_by: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class AccountTransactionResponse(BaseModel):
    id: str
    date: datetime
    description: str
    transaction_type: str
    amount: float
    balance_after: float
    reference_id: Optional[str] = None
    reference_type: Optional[str] = None
    customer_id: Optional[str] = None
    supplier_id: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

class PaymentCreate(BaseModel):
    customer_id: str
    amount: float
    payment_date: Optional[datetime] = None
    payment_method: str  # cash, card, bkash, upay, bank_transfer
    description: Optional[str] = None
    reference_number: Optional[str] = None
    invoice_ids: Optional[List[str]] = None  # Optional: specific invoices to pay, if None, auto-allocate

class PaymentResponse(BaseModel):
    id: str
    customer_id: str
    amount: float
    payment_date: datetime
    payment_method: str
    description: Optional[str] = None
    reference_number: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    allocations: Optional[List[dict]] = None  # Invoice allocations

    class Config:
        from_attributes = True

class ExpenseCreate(BaseModel):
    amount: float
    description: str
    category: Optional[str] = None  # rent, salary, utilities, misc, etc.
    date: Optional[datetime] = None

class ExpenseResponse(BaseModel):
    id: str
    amount: float
    description: str
    category: Optional[str] = None
    date: datetime
    created_by: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

class CashAdjustmentCreate(BaseModel):
    amount: float
    description: str
    adjustment_type: str  # deposit (capital_in) or withdrawal (capital_out)
    date: Optional[datetime] = None

class AccountsSummaryResponse(BaseModel):
    current_balance: float
    initial_capital: float
    total_income: float
    total_expenses: float
    total_sales: float
    total_purchases: float
    total_customer_payments: float
    total_accounts_receivable: float
    total_accounts_payable: float
    profit_loss: float
    period_start: Optional[datetime] = None
    period_end: Optional[datetime] = None

class ProfitLossResponse(BaseModel):
    period_start: datetime
    period_end: datetime
    total_revenue: float
    cost_of_goods_sold: float
    gross_profit: float
    total_expenses: float
    net_profit: float
    opening_balance: float
    closing_balance: float

class CustomerDueResponse(BaseModel):
    customer_id: str
    customer_name: str
    customer_phone: Optional[str] = None
    total_due: float
    invoice_count: int
    last_payment_date: Optional[datetime] = None
    last_sale_date: Optional[datetime] = None

class CustomerLedgerResponse(BaseModel):
    customer: CustomerAccountSummaryResponse
    transactions: List[CustomerAccountTransactionResponse]

# Opening Stock Response Models
class OpeningStockItemResponse(BaseModel):
    id: str
    opening_stock_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class OpeningStockResponse(BaseModel):
    id: str
    os_number: str
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[OpeningStockItemResponse] = []

    class Config:
        from_attributes = True

# Transfer In Response Models
class TransferInItemResponse(BaseModel):
    id: str
    transfer_in_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class TransferInResponse(BaseModel):
    id: str
    ti_number: str
    from_store: str
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[TransferInItemResponse] = []

    class Config:
        from_attributes = True

# Stock Adjustment Response Models
class StockAdjustmentItemResponse(BaseModel):
    id: str
    stock_adjustment_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    reason: Optional[str] = None
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class StockAdjustmentResponse(BaseModel):
    id: str
    sa_number: str
    adjustment_type: str
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[StockAdjustmentItemResponse] = []

    class Config:
        from_attributes = True

# Misc Receive Response Models
class MiscReceiveItemResponse(BaseModel):
    id: str
    misc_receive_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class MiscReceiveResponse(BaseModel):
    id: str
    mr_number: str
    source: Optional[str] = None
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[MiscReceiveItemResponse] = []

    class Config:
        from_attributes = True

# Transfer Out Response Models
class TransferOutItemResponse(BaseModel):
    id: str
    transfer_out_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class TransferOutResponse(BaseModel):
    id: str
    to_number: str
    to_store: str
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[TransferOutItemResponse] = []

    class Config:
        from_attributes = True

# Misc Issue Response Models
class MiscIssueItemResponse(BaseModel):
    id: str
    misc_issue_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    issue_type: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class MiscIssueResponse(BaseModel):
    id: str
    mi_number: str
    issue_type: Optional[str] = None
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[MiscIssueItemResponse] = []

    class Config:
        from_attributes = True

# Production Out Response Models
class ProductionOutItemResponse(BaseModel):
    id: str
    production_out_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    production_order: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class ProductionOutResponse(BaseModel):
    id: str
    po_number: str
    production_order: Optional[str] = None
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[ProductionOutItemResponse] = []

    class Config:
        from_attributes = True

# Purchase Return Response Models
class PurchaseReturnItemResponse(BaseModel):
    id: str
    purchase_return_order_id: str
    product_id: str
    quantity: int
    unit_price: float
    total_price: float
    reason: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    product_name: Optional[str] = None
    product_sku: Optional[str] = None

    class Config:
        from_attributes = True

class PurchaseReturnResponse(BaseModel):
    id: str
    pr_number: str
    supplier_id: Optional[str] = None
    status: str
    notes: Optional[str] = None
    total_amount: float
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    items: List[PurchaseReturnItemResponse] = []

    class Config:
        from_attributes = True

# New Stock Management Pydantic Models
class ElcReceiveMasterCreate(BaseModel):
    category: Optional[str] = None
    supplier_name: Optional[str] = None
    product_model_number: Optional[str] = None
    receive_type: str
    au_entry_by: int

class ElcReceiveMasterResponse(BaseModel):
    receive_pk_no: int
    chalan_date: datetime
    chalan_no: Optional[str] = None
    category: Optional[str] = None
    supplier_name: Optional[str] = None
    product_model_number: Optional[str] = None
    receive_type: Optional[str] = None
    status: Optional[int] = None
    au_entry_by: int
    au_entry_at: datetime
    au_update_by: Optional[int] = None
    au_update_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class ElcReceiveDetailsCreate(BaseModel):
    receive_pk_no: Optional[int] = None
    chalan_no: Optional[str] = None
    item_barcode: Optional[str] = None
    item_pk_no: int
    item_name: Optional[str] = None
    receive_quantity: float
    unit_price: Optional[float] = None
    adj_reason: Optional[str] = None
    adj_type: Optional[str] = None
    remarks: Optional[str] = None
    au_entry_by: int

class ElcReceiveDetailsResponse(BaseModel):
    receivedtl_pk_no: int
    receive_pk_no: Optional[int] = None
    chalan_no: Optional[str] = None
    item_barcode: Optional[str] = None
    item_pk_no: int
    item_name: Optional[str] = None
    receive_quantity: float
    unit_price: Optional[float] = None
    status: Optional[int] = None
    au_entry_by: int
    au_entry_at: datetime
    au_update_by: Optional[int] = None
    au_update_at: Optional[datetime] = None
    adj_reason: Optional[str] = None
    adj_type: Optional[str] = None
    remarks: Optional[str] = None

    class Config:
        from_attributes = True

class ElcIssueMasterCreate(BaseModel):
    category: Optional[str] = None
    supplier_name: Optional[str] = None
    product_model_number: Optional[str] = None
    issue_type: str
    au_entry_by: int

class ElcIssueMasterResponse(BaseModel):
    issue_pk_no: int
    chalan_date: datetime
    chalan_no: Optional[str] = None
    category: Optional[str] = None
    supplier_name: Optional[str] = None
    product_model_number: Optional[str] = None
    issue_type: Optional[str] = None
    status: Optional[int] = None
    au_entry_by: int
    au_entry_at: datetime
    au_update_by: Optional[int] = None
    au_update_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class ElcIssueDetailsCreate(BaseModel):
    issue_pk_no: Optional[int] = None
    chalan_no: Optional[str] = None
    item_barcode: Optional[str] = None
    item_pk_no: int
    item_name: Optional[str] = None
    issue_quantity: float
    unit_price: Optional[float] = None
    adj_reason: Optional[str] = None
    adj_type: Optional[str] = None
    remarks: Optional[str] = None
    au_entry_by: int

class ElcIssueDetailsResponse(BaseModel):
    issuedtl_pk_no: int
    issue_pk_no: Optional[int] = None
    chalan_no: Optional[str] = None
    item_barcode: Optional[str] = None
    item_pk_no: int
    item_name: Optional[str] = None
    issue_quantity: float
    unit_price: Optional[float] = None
    status: Optional[int] = None
    au_entry_by: int
    au_entry_at: datetime
    au_update_by: Optional[int] = None
    au_update_at: Optional[datetime] = None
    adj_reason: Optional[str] = None
    adj_type: Optional[str] = None
    remarks: Optional[str] = None

    class Config:
        from_attributes = True

# API Endpoints
@app.get("/api/health")
async def health_check():
    return {"status": "OK", "database": "Connected"}

# Authentication endpoints
@app.post("/api/auth/login", response_model=Token)
async def login(request: LoginRequest, db: Session = Depends(get_db)):
    # Debug logging
    import logging
    logger = logging.getLogger(__name__)
    logger.debug(f"Login request received: username={request.username}, email={request.email}, has_password={bool(request.password)}")
    
    try:
        username = (request.username or "").strip()

        if not username:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Username is required for login"
            )

        if request.email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please log in using your username instead of email"
            )

        if not request.password:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Password is required for login"
            )

        user = authenticate_user(db, username, request.password)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect username or password",
                headers={"WWW-Authenticate": "Bearer"},
            )
        
        access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
        access_token = create_access_token(
            data={"sub": user.id}, expires_delta=access_token_expires
        )
        return {"access_token": access_token, "token_type": "bearer"}
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        # Log the error for debugging
        logger.error(f"Login error: {str(e)}", exc_info=True)
        # Return a generic error message to avoid exposing internal details
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An error occurred during login. Please try again later."
        )

@app.post("/api/auth/register", response_model=ProfileResponse)
async def register(request: RegisterRequest, db: Session = Depends(get_db)):
    email = request.email.strip().lower()

    # Check if user already exists
    existing_user = get_user_by_email(db, email)
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )

    username = request.username.strip().lower()
    if not username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username is required"
        )

    existing_username = get_user_by_username(db, username)
    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already taken"
        )
    
    # Create new user with numeric ID
    new_user_id = generate_numeric_id(db, "profiles")
    hashed_password = get_password_hash(request.password)
    user = Profile(
        id=new_user_id,
        full_name=request.full_name,
        email=email,
        username=username,
        password_hash=hashed_password,
        phone=request.phone
    )
    
    db.add(user)
    db.commit()
    db.refresh(user)
    
    # Create default role (employee)
    role = UserRole(
        id=str(uuid.uuid4()),
        user_id=user.id,
        role="employee"
    )
    db.add(role)
    db.commit()
    
    return user

@app.get("/api/auth/me", response_model=ProfileResponse)
async def get_current_user_info(current_user: Profile = Depends(get_current_user)):
    return current_user

@app.get("/api/users/{user_id}/roles")
async def get_user_roles(user_id: str, db: Session = Depends(get_db)):
    roles = db.query(UserRole).filter(UserRole.user_id == user_id).all()
    return [{"role": role.role} for role in roles]

# User Management Endpoints
class UserCreate(BaseModel):
    full_name: str
    email: str
    username: str
    password: str
    phone: Optional[str] = None
    role: str = "employee"  # admin, manager, employee
    status: str = "active"  # active, inactive, suspended

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    status: Optional[str] = None

class UserResponse(BaseModel):
    id: str
    full_name: str
    email: str
    username: Optional[str] = None
    phone: Optional[str] = None
    role: str
    status: str
    created_at: datetime
    updated_at: datetime
    created_by: Optional[str] = None
    updated_by: Optional[str] = None

    class Config:
        from_attributes = True

@app.get("/api/users", response_model=List[UserResponse])
async def get_users(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    """Get all users - Admin only"""
    current_user = get_current_user(credentials, db)
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can view all users")
    
    users = db.query(Profile).all()
    return users

@app.post("/api/users", response_model=UserResponse)
async def create_user(
    user: UserCreate,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    """Create a new user - Admin only"""
    current_user = get_current_user(credentials, db)
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can create users")
    
    # Check if email exists
    existing_email = db.query(Profile).filter(Profile.email == user.email.lower()).first()
    if existing_email:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # Check if username exists
    existing_username = db.query(Profile).filter(Profile.username == user.username.lower()).first()
    if existing_username:
        raise HTTPException(status_code=400, detail="Username already taken")
    
    # Create new user with numeric ID
    new_user_id = generate_numeric_id(db, "profiles")
    password_hash = pwd_context.hash(user.password)
    
    new_user = Profile(
        id=new_user_id,
        full_name=user.full_name,
        email=user.email.lower(),
        username=user.username.lower(),
        password_hash=password_hash,
        phone=user.phone,
        role=user.role,
        status=user.status,
        created_by=current_user.full_name,
        updated_by=current_user.full_name
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

@app.put("/api/users/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: str,
    user: UserUpdate,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    """Update a user - Admin only"""
    current_user = get_current_user(credentials, db)
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can update users")
    
    db_user = db.query(Profile).filter(Profile.id == user_id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Check email uniqueness if changing
    if user.email and user.email.lower() != db_user.email:
        existing_email = db.query(Profile).filter(Profile.email == user.email.lower()).first()
        if existing_email:
            raise HTTPException(status_code=400, detail="Email already registered")
        db_user.email = user.email.lower()
    
    # Check username uniqueness if changing
    if user.username and user.username.lower() != db_user.username:
        existing_username = db.query(Profile).filter(Profile.username == user.username.lower()).first()
        if existing_username:
            raise HTTPException(status_code=400, detail="Username already taken")
        db_user.username = user.username.lower()
    
    # Update fields
    if user.full_name:
        db_user.full_name = user.full_name
    if user.phone is not None:
        db_user.phone = user.phone
    if user.role:
        db_user.role = user.role
    if user.status:
        db_user.status = user.status
    if user.password:
        db_user.password_hash = pwd_context.hash(user.password)
    
    db_user.updated_by = current_user.full_name
    db_user.updated_at = datetime.utcnow()
    
    db.commit()
    db.refresh(db_user)
    return db_user

@app.delete("/api/users/{user_id}")
async def delete_user(
    user_id: str,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    """Delete a user - Admin only (soft delete by setting status to inactive)"""
    current_user = get_current_user(credentials, db)
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can delete users")
    
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own account")
    
    db_user = db.query(Profile).filter(Profile.id == user_id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Soft delete - set status to inactive
    db_user.status = "inactive"
    db_user.updated_by = current_user.full_name
    db_user.updated_at = datetime.utcnow()
    
    db.commit()
    return {"message": "User deactivated successfully"}

# CRUD endpoints for all entities
@app.get("/api/categories", response_model=List[CategoryResponse])
async def get_categories(db: Session = Depends(get_db)):
    return db.query(Category).all()

@app.get("/api/subcategories", response_model=List[SubcategoryResponse])
async def get_subcategories(db: Session = Depends(get_db)):
    return db.query(Subcategory).all()

@app.get("/api/countries", response_model=List[CountryResponse])
async def get_countries(db: Session = Depends(get_db)):
    return db.query(Country).all()

@app.get("/api/units-of-measure", response_model=List[UnitOfMeasureResponse])
async def get_units_of_measure(db: Session = Depends(get_db)):
    return db.query(UnitOfMeasure).order_by(UnitOfMeasure.name).all()

@app.post("/api/units-of-measure", response_model=UnitOfMeasureResponse)
async def create_unit_of_measure(uom: UnitOfMeasureCreate, db: Session = Depends(get_db)):
    # Check if code already exists
    existing = db.query(UnitOfMeasure).filter(UnitOfMeasure.code == uom.code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Unit of measure with this code already exists")
    
    db_uom = UnitOfMeasure(
        id=str(uuid.uuid4()),
        **uom.dict()
    )
    db.add(db_uom)
    db.commit()
    db.refresh(db_uom)
    return db_uom

@app.put("/api/units-of-measure/{uom_id}", response_model=UnitOfMeasureResponse)
async def update_unit_of_measure(uom_id: str, uom: UnitOfMeasureCreate, db: Session = Depends(get_db)):
    db_uom = db.query(UnitOfMeasure).filter(UnitOfMeasure.id == uom_id).first()
    if not db_uom:
        raise HTTPException(status_code=404, detail="Unit of measure not found")
    
    # Check if code already exists for another UOM
    existing = db.query(UnitOfMeasure).filter(UnitOfMeasure.code == uom.code, UnitOfMeasure.id != uom_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Unit of measure with this code already exists")
    
    for key, value in uom.dict().items():
        setattr(db_uom, key, value)
    
    db.commit()
    db.refresh(db_uom)
    return db_uom

@app.delete("/api/units-of-measure/{uom_id}")
async def delete_unit_of_measure(uom_id: str, db: Session = Depends(get_db)):
    db_uom = db.query(UnitOfMeasure).filter(UnitOfMeasure.id == uom_id).first()
    if not db_uom:
        raise HTTPException(status_code=404, detail="Unit of measure not found")
    
    # Check if any products are using this UOM
    products_using = db.query(Product).filter(Product.uom_id == uom_id).count()
    if products_using > 0:
        raise HTTPException(status_code=400, detail=f"Cannot delete unit of measure. {products_using} product(s) are using it.")
    
    db.delete(db_uom)
    db.commit()
    return {"message": "Unit of measure deleted successfully"}

@app.get("/api/suppliers", response_model=List[SupplierResponse])
async def get_suppliers(db: Session = Depends(get_db)):
    return db.query(Supplier).all()

@app.get("/api/customers", response_model=List[CustomerResponse])
async def get_customers(db: Session = Depends(get_db)):
    return db.query(Customer).all()

@app.get("/api/companies", response_model=List[CompanyResponse])
async def get_companies(db: Session = Depends(get_db)):
    return db.query(Company).all()

@app.get("/api/products", response_model=List[ProductResponse])
async def get_products(db: Session = Depends(get_db)):
    products = db.query(Product).all()
    result = []
    for product in products:
        product_dict = {
            "id": product.id,
            "name": product.name,
            "sku": product.sku,
            "category_id": product.category_id,
            "category": None,
            "subcategory_id": product.subcategory_id,
            "supplier_id": product.supplier_id,
            "description": product.description,
            "mrp_price": product.mrp_price,
            "unit_price": product.mrp_price,  # Keep for backward compatibility
            "cost_price": product.cost_price,
            "uom_id": product.uom_id,
            "uom": None,
            "stock_quantity": product.stock_quantity,
            "reorder_level": product.reorder_level,
            "min_stock_level": product.min_stock_level,
            "max_stock_level": product.max_stock_level,
            "image_url": product.image_url,
            "brand": product.brand,
            "model": product.model,
            "manufacturer": product.manufacturer,
            "country_of_origin": product.country_of_origin,
            "assemble_country": product.assemble_country,
            "serial_number": product.serial_number,
            "mrp_unit": product.mrp_unit,
            "mrp_strip": product.mrp_strip,
            "warranty_period": product.warranty_period,
            "weight": product.weight,
            "dimensions": product.dimensions,
            "power_consumption": product.power_consumption,
            "voltage_rating": product.voltage_rating,
            "color": product.color,
            "connectivity": product.connectivity,
            "specifications": product.specifications,
            "features": product.features,
            "compatibility": product.compatibility,
            "package_contents": product.package_contents,
            "emi_management": product.emi_management,
            "store_id": None,  # Will be set below if column exists
            "created_at": product.created_at,
            "updated_at": product.updated_at
        }
        
        # Get store_id if it exists
        try:
            product_dict["store_id"] = getattr(product, 'store_id', None)
        except Exception:
            # Column doesn't exist yet, leave as None
            product_dict["store_id"] = None
        
        # Get category name if category_id exists
        if product.category_id:
            category = db.query(Category).filter(Category.id == product.category_id).first()
            if category:
                product_dict["category"] = category.name
        
        # Get UOM if uom_id exists
        if product.uom_id:
            uom = db.query(UnitOfMeasure).filter(UnitOfMeasure.id == product.uom_id).first()
            if uom:
                product_dict["uom"] = UnitOfMeasureResponse(
                    id=uom.id,
                    name=uom.name,
                    code=uom.code,
                    description=uom.description,
                    created_at=uom.created_at,
                    updated_at=uom.updated_at
                )
        
        result.append(ProductResponse(**product_dict))
    
    return result

@app.get("/api/sales", response_model=List[SaleResponse])
async def get_sales(db: Session = Depends(get_db)):
    sales = db.query(Sale).order_by(Sale.created_at.desc()).all()

    customer_due_rows = db.query(
        Sale.customer_id,
        Sale.customer_name,
        Sale.customer_phone,
        func.sum(func.coalesce(Sale.amount_due, 0)).label("total_due")
    ).group_by(Sale.customer_id, Sale.customer_name, Sale.customer_phone).all()

    customer_total_due_map = {}
    for cust_id, cust_name, cust_phone, total_due in customer_due_rows:
        key = cust_id or f"{cust_name}|{cust_phone or ''}"
        customer_total_due_map[key] = float(total_due or 0)

    result: List[SaleResponse] = []
    for sale in sales:
        key = sale.customer_id or f"{sale.customer_name}|{sale.customer_phone or ''}"
        sale_response = SaleResponse.model_validate(sale, from_attributes=True)
        sale_response.total_overall_due = customer_total_due_map.get(key, float(sale.amount_due or 0))
        result.append(sale_response)

    return result

@app.get("/api/sales/next-sale-number")
async def get_next_sale_number(db: Session = Depends(get_db)):
    sale_number = generate_sale_number(db)
    return {"sale_number": sale_number}

@app.get("/api/reports/sales", response_model=SalesReportResponseModel)
async def get_sales_report(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db)
):
    start_dt, end_dt = parse_date_range(start_date, end_date)

    query = db.query(Sale)
    if start_dt:
        query = query.filter(Sale.created_at >= start_dt)
    if end_dt:
        query = query.filter(Sale.created_at <= end_dt)

    sales = query.order_by(Sale.created_at.desc()).all()

    # Map of customer -> total outstanding across all sales (ignores date filters to show overall exposure)
    customer_due_rows = db.query(
        Sale.customer_id,
        Sale.customer_name,
        Sale.customer_phone,
        func.sum(func.coalesce(Sale.amount_due, 0)).label("total_due")
    ).group_by(Sale.customer_id, Sale.customer_name, Sale.customer_phone).all()

    customer_total_due_map = {}
    for cust_id, cust_name, cust_phone, total_due in customer_due_rows:
        # Fallback key uses name + phone when customer_id is missing
        key = cust_id or f"{cust_name}|{cust_phone or ''}"
        customer_total_due_map[key] = float(total_due or 0)

    total_revenue = sum(s.net_amount or 0 for s in sales)
    total_discount = sum(s.discount or 0 for s in sales)
    total_tax = sum(s.tax or 0 for s in sales)
    total_paid = sum(s.amount_paid or 0 for s in sales)
    total_due = sum(s.amount_due or 0 for s in sales)

    average_sale = total_revenue / len(sales) if sales else 0
    earliest_sale = min((s.created_at for s in sales), default=None)
    latest_sale = max((s.created_at for s in sales), default=None)

    summary = SalesReportSummary(
        total_sales=len(sales),
        total_revenue=total_revenue,
        total_discount=total_discount,
        total_tax=total_tax,
        total_paid=total_paid,
        total_due=total_due,
        average_sale=average_sale,
        earliest_sale=earliest_sale,
        latest_sale=latest_sale
    )

    records_with_totals: List[SaleResponse] = []
    for sale in sales:
        key = sale.customer_id or f"{sale.customer_name}|{sale.customer_phone or ''}"
        overall_due = customer_total_due_map.get(key, float(sale.amount_due or 0))

        sale_response = SaleResponse.model_validate(sale, from_attributes=True)
        sale_response.total_overall_due = float(overall_due)
        records_with_totals.append(sale_response)

    return SalesReportResponseModel(summary=summary, records=records_with_totals)

@app.get("/api/stock-transactions", response_model=List[StockTransactionResponse])
async def get_stock_transactions(db: Session = Depends(get_db)):
    return db.query(StockTransaction).all()

@app.get("/api/sales/{sale_id}/items", response_model=List[SaleItemResponse])
async def get_sale_items(sale_id: str, db: Session = Depends(get_db)):
    return db.query(SaleItem).filter(SaleItem.sale_id == sale_id).all()

# POST endpoints for creating records
@app.post("/api/categories", response_model=CategoryResponse)
async def create_category(category: CategoryCreate, db: Session = Depends(get_db)):
    db_category = Category(
        id=str(uuid.uuid4()),
        **category.dict()
    )
    db.add(db_category)
    db.commit()
    db.refresh(db_category)
    return db_category

@app.post("/api/subcategories", response_model=SubcategoryResponse)
async def create_subcategory(subcategory: SubcategoryCreate, db: Session = Depends(get_db)):
    db_subcategory = Subcategory(
        id=str(uuid.uuid4()),
        **subcategory.dict()
    )
    db.add(db_subcategory)
    db.commit()
    db.refresh(db_subcategory)
    return db_subcategory

@app.put("/api/subcategories/{subcategory_id}", response_model=SubcategoryResponse)
async def update_subcategory(subcategory_id: str, subcategory: SubcategoryCreate, db: Session = Depends(get_db)):
    db_subcategory = db.query(Subcategory).filter(Subcategory.id == subcategory_id).first()
    if not db_subcategory:
        raise HTTPException(status_code=404, detail="Subcategory not found")
    
    for key, value in subcategory.dict().items():
        setattr(db_subcategory, key, value)
    
    db.commit()
    db.refresh(db_subcategory)
    return db_subcategory

@app.delete("/api/subcategories/{subcategory_id}")
async def delete_subcategory(subcategory_id: str, db: Session = Depends(get_db)):
    db_subcategory = db.query(Subcategory).filter(Subcategory.id == subcategory_id).first()
    if not db_subcategory:
        raise HTTPException(status_code=404, detail="Subcategory not found")
    
    db.delete(db_subcategory)
    db.commit()
    return {"message": "Subcategory deleted successfully"}

@app.post("/api/countries", response_model=CountryResponse)
async def create_country(country: CountryCreate, db: Session = Depends(get_db)):
    db_country = Country(
        id=str(uuid.uuid4()),
        **country.dict()
    )
    db.add(db_country)
    db.commit()
    db.refresh(db_country)
    return db_country

@app.put("/api/countries/{country_id}", response_model=CountryResponse)
async def update_country(country_id: str, country: CountryCreate, db: Session = Depends(get_db)):
    db_country = db.query(Country).filter(Country.id == country_id).first()
    if not db_country:
        raise HTTPException(status_code=404, detail="Country not found")
    
    for key, value in country.dict().items():
        setattr(db_country, key, value)
    
    db.commit()
    db.refresh(db_country)
    return db_country

@app.delete("/api/countries/{country_id}")
async def delete_country(country_id: str, db: Session = Depends(get_db)):
    db_country = db.query(Country).filter(Country.id == country_id).first()
    if not db_country:
        raise HTTPException(status_code=404, detail="Country not found")
    
    db.delete(db_country)
    db.commit()
    return {"message": "Country deleted successfully"}

@app.post("/api/suppliers", response_model=SupplierResponse)
async def create_supplier(supplier: SupplierCreate, db: Session = Depends(get_db)):
    db_supplier = Supplier(
        id=str(uuid.uuid4()),
        **supplier.dict()
    )
    db.add(db_supplier)
    db.commit()
    db.refresh(db_supplier)
    return db_supplier

@app.post("/api/customers", response_model=CustomerResponse)
async def create_customer(customer: CustomerCreate, db: Session = Depends(get_db)):
    # Check for duplicate customers by name, phone, or email
    duplicate_checks = []
    
    # Check by name (case-insensitive)
    if customer.name:
        existing_by_name = db.query(Customer).filter(
            func.lower(Customer.name) == func.lower(customer.name)
        ).first()
        if existing_by_name:
            duplicate_checks.append(f"Customer with name '{customer.name}' already exists")
    
    # Check by phone (if provided)
    if customer.phone:
        existing_by_phone = db.query(Customer).filter(
            Customer.phone == customer.phone
        ).first()
        if existing_by_phone:
            duplicate_checks.append(f"Customer with phone '{customer.phone}' already exists")
    
    # Check by email (if provided)
    if customer.email:
        existing_by_email = db.query(Customer).filter(
            func.lower(Customer.email) == func.lower(customer.email)
        ).first()
        if existing_by_email:
            duplicate_checks.append(f"Customer with email '{customer.email}' already exists")
    
    if duplicate_checks:
        raise HTTPException(
            status_code=400,
            detail="Duplicate customer found: " + " | ".join(duplicate_checks)
        )
    
    db_customer = Customer(
        id=str(uuid.uuid4()),
        **customer.dict()
    )
    db.add(db_customer)
    db.commit()
    db.refresh(db_customer)
    return db_customer

@app.post("/api/companies", response_model=CompanyResponse)
async def create_company(company: CompanyCreate, db: Session = Depends(get_db)):
    db_company = Company(
        id=str(uuid.uuid4()),
        **company.dict()
    )
    db.add(db_company)
    db.commit()
    db.refresh(db_company)
    return db_company

@app.put("/api/companies/{company_id}", response_model=CompanyResponse)
async def update_company(company_id: str, company: CompanyCreate, db: Session = Depends(get_db)):
    db_company = db.query(Company).filter(Company.id == company_id).first()
    if not db_company:
        raise HTTPException(status_code=404, detail="Company not found")
    
    for key, value in company.dict().items():
        setattr(db_company, key, value)
    
    db.commit()
    db.refresh(db_company)
    return db_company

@app.delete("/api/companies/{company_id}")
async def delete_company(company_id: str, db: Session = Depends(get_db)):
    db_company = db.query(Company).filter(Company.id == company_id).first()
    if not db_company:
        raise HTTPException(status_code=404, detail="Company not found")
    
    db.delete(db_company)
    db.commit()
    return {"message": "Company deleted successfully"}

@app.post("/api/products", response_model=ProductResponse)
async def create_product(product: ProductCreate, credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)):
    # Get current user
    current_user = get_current_user(credentials, db)
    user_name = current_user.full_name if current_user else "System"
    
    # Check if SKU already exists
    existing_product = db.query(Product).filter(Product.sku == product.sku).first()
    if existing_product:
        raise HTTPException(status_code=400, detail="Product with this SKU already exists")
    
    # Map unit_price to mrp_price if provided
    product_dict = product.dict()
    if product_dict.get('unit_price') and not product_dict.get('mrp_price'):
        product_dict['mrp_price'] = product_dict.pop('unit_price')
    elif product_dict.get('mrp_price'):
        product_dict.pop('unit_price', None)
    
    # If store_id is not provided, set to Sarkar Pharmacy as default
    # Only if store_id column exists in the database
    if not product_dict.get('store_id'):
        try:
            sarkar_store_id = get_sarkar_pharmacy_store_id(db)
            if sarkar_store_id:
                product_dict['store_id'] = sarkar_store_id
        except Exception:
            # Column doesn't exist yet, skip setting store_id
            pass
    
    db_product = Product(
        id=generate_numeric_id(db, "products"),
        entry_by=user_name,
        entry_at=datetime.utcnow(),
        **product_dict
    )
    db.add(db_product)
    db.commit()
    db.refresh(db_product)
    return db_product

# UPDATE and DELETE endpoints
@app.put("/api/categories/{category_id}", response_model=CategoryResponse)
async def update_category(category_id: str, category: CategoryCreate, db: Session = Depends(get_db)):
    db_category = db.query(Category).filter(Category.id == category_id).first()
    if not db_category:
        raise HTTPException(status_code=404, detail="Category not found")
    
    for key, value in category.dict().items():
        setattr(db_category, key, value)
    
    db.commit()
    db.refresh(db_category)
    return db_category

@app.delete("/api/categories/{category_id}")
async def delete_category(category_id: str, db: Session = Depends(get_db)):
    db_category = db.query(Category).filter(Category.id == category_id).first()
    if not db_category:
        raise HTTPException(status_code=404, detail="Category not found")
    
    db.delete(db_category)
    db.commit()
    return {"message": "Category deleted successfully"}

@app.put("/api/suppliers/{supplier_id}", response_model=SupplierResponse)
async def update_supplier(supplier_id: str, supplier: SupplierCreate, db: Session = Depends(get_db)):
    db_supplier = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not db_supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    
    for key, value in supplier.dict().items():
        setattr(db_supplier, key, value)
    
    db.commit()
    db.refresh(db_supplier)
    return db_supplier

@app.delete("/api/suppliers/{supplier_id}")
async def delete_supplier(supplier_id: str, db: Session = Depends(get_db)):
    db_supplier = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not db_supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    
    db.delete(db_supplier)
    db.commit()
    return {"message": "Supplier deleted successfully"}

@app.put("/api/customers/{customer_id}", response_model=CustomerResponse)
async def update_customer(customer_id: str, customer: CustomerCreate, db: Session = Depends(get_db)):
    db_customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not db_customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    
    for key, value in customer.dict().items():
        setattr(db_customer, key, value)
    
    db.commit()
    db.refresh(db_customer)
    return db_customer

@app.delete("/api/customers/{customer_id}")
async def delete_customer(customer_id: str, db: Session = Depends(get_db)):
    db_customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not db_customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    
    db.delete(db_customer)
    db.commit()
    return {"message": "Customer deleted successfully"}

@app.put("/api/products/{product_id}", response_model=ProductResponse)
async def update_product(product_id: str, product: ProductCreate, credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)):
    # Get current user
    current_user = get_current_user(credentials, db)
    user_name = current_user.full_name if current_user else "System"
    
    db_product = db.query(Product).filter(Product.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")
    
    # Check if SKU is being changed and if it already exists
    if product.sku != db_product.sku:
        existing_product = db.query(Product).filter(Product.sku == product.sku).first()
        if existing_product:
            raise HTTPException(status_code=400, detail="Product with this SKU already exists")
    
    product_dict = product.dict()
    # Map unit_price to mrp_price if provided
    if product_dict.get('unit_price') and not product_dict.get('mrp_price'):
        product_dict['mrp_price'] = product_dict.pop('unit_price')
    elif product_dict.get('mrp_price'):
        product_dict.pop('unit_price', None)
    
    for key, value in product_dict.items():
        setattr(db_product, key, value)
    
    # Update audit fields
    db_product.update_by = user_name
    db_product.update_at = datetime.utcnow()
    
    db.commit()
    db.refresh(db_product)
    return db_product

@app.delete("/api/products/{product_id}")
async def delete_product(product_id: str, db: Session = Depends(get_db)):
    """
    Delete a pharmacy item and all its related records (cascade delete).
    This will delete:
    - Stock transactions
    - Sale items
    - Any other related records
    """
    db_product = db.query(Product).filter(Product.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Pharmacy item not found")
    
    try:
        # Count related records for feedback
        stock_transactions_count = db.query(StockTransaction).filter(StockTransaction.product_id == product_id).count()
        sale_items_count = db.query(SaleItem).filter(SaleItem.product_id == product_id).count()
        
        # Convert product ID to integer for elc tables (if needed)
        # Note: elc_receive_details and elc_issue_details use item_pk_no as Integer
        # We'll try to match by converting product ID or by checking if item_name matches
        # For now, we'll delete stock_transactions and sale_items which definitely reference product_id
        
        # 1. Delete all stock transactions for this product
        db.query(StockTransaction).filter(StockTransaction.product_id == product_id).delete()
        
        # 2. Delete all sale items for this product
        db.query(SaleItem).filter(SaleItem.product_id == product_id).delete()
        
        # 3. Delete the product itself
        db.delete(db_product)
        
        # Commit all deletions
        db.commit()
        
        deleted_count = stock_transactions_count + sale_items_count
        message = f"Pharmacy item deleted successfully"
        if deleted_count > 0:
            message += f". Also deleted {deleted_count} related record(s): {stock_transactions_count} stock transaction(s) and {sale_items_count} sale item(s)."
        
        return {
            "message": message,
            "deleted_related": {
                "stock_transactions": stock_transactions_count,
                "sale_items": sale_items_count
            }
        }
        
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        
        # Check if it's a foreign key constraint error (shouldn't happen now, but just in case)
        if "foreign key" in error_msg.lower() or "foreignkeyviolation" in error_msg.lower():
            raise HTTPException(
                status_code=400,
                detail=f"Error deleting pharmacy item: {error_msg}. Some related records may still exist."
            )
        
        raise HTTPException(status_code=500, detail=f"Error deleting pharmacy item: {str(e)}")

@app.get("/api/dashboard/stats")
async def get_dashboard_stats(db: Session = Depends(get_db)):
    total_products = db.query(Product).count()
    total_sales = db.query(Sale).count()
    total_customers = db.query(Customer).count()
    low_stock_products = db.query(Product).filter(Product.stock_quantity <= Product.min_stock_level).count()
    
    return {
        "totalProducts": total_products,
        "totalSales": total_sales,
        "totalCustomers": total_customers,
        "lowStockProducts": low_stock_products
    }

@app.post("/api/stock-transactions", response_model=StockTransactionResponse)
async def create_stock_transaction(transaction: StockTransactionCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        # Get user ID for created_by ForeignKey constraint
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        # Create transaction data
        transaction_data = transaction.dict()
        transaction_data['created_by'] = user_id  # Must be profile ID due to foreign key constraint
        
        # Create the stock transaction
        db_transaction = StockTransaction(
            id=str(uuid.uuid4()),
            **transaction_data
        )
        db.add(db_transaction)
        
        # Update product stock quantity
        product = db.query(Product).filter(Product.id == transaction.product_id).first()
        if not product:
            raise HTTPException(status_code=404, detail="Product not found")
        
        # Determine if this is stock in or out
        is_stock_in = transaction.transaction_type in ['purchase', 'sales_return', 'opening_stock', 'transfer_in', 'stock_adjustment_in', 'misc_receive']
        quantity_change = transaction.quantity if is_stock_in else -transaction.quantity
        
        # Update stock quantity
        new_quantity = product.stock_quantity + quantity_change
        if new_quantity < 0:
            raise HTTPException(status_code=400, detail="Insufficient stock quantity")
        
        product.stock_quantity = new_quantity
        
        db.commit()
        db.refresh(db_transaction)
        return db_transaction
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating stock transaction: {error_msg}"
        )

@app.delete("/api/stock-transactions/{transaction_id}")
async def delete_stock_transaction(transaction_id: str, db: Session = Depends(get_db)):
    transaction = db.query(StockTransaction).filter(StockTransaction.id == transaction_id).first()
    if not transaction:
        raise HTTPException(status_code=404, detail="Stock transaction not found")
    
    # Reverse the stock change
    product = db.query(Product).filter(Product.id == transaction.product_id).first()
    if product:
        is_stock_in = transaction.transaction_type in ['purchase', 'sales_return', 'opening_stock', 'transfer_in', 'stock_adjustment_in', 'misc_receive']
        quantity_change = transaction.quantity if is_stock_in else -transaction.quantity
        product.stock_quantity -= quantity_change
    
    db.delete(transaction)
    db.commit()
    return {"message": "Stock transaction deleted successfully"}

@app.post("/api/sales", response_model=SaleResponse)
async def create_sale(sale: SaleCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        sale_data = sale.dict()
        sale_number = generate_sale_number(db)

        customer_id = resolve_sale_customer_id(db, sale_data)
        if customer_id:
            sale_data["customer_id"] = customer_id

        net_amount = sale_data.get("net_amount", 0) or 0
        amount_paid = sale_data.pop("amount_paid", None)
        amount_due = sale_data.pop("amount_due", None)

        if amount_paid is None:
            amount_paid = net_amount
        amount_paid = max(min(amount_paid, net_amount), 0)

        if amount_due is None:
            amount_due = max(net_amount - amount_paid, 0)
        else:
            amount_due = max(amount_due, 0)

        sale_data["amount_paid"] = amount_paid
        sale_data["amount_due"] = amount_due
        sale_data["sale_number"] = sale_number

        # Get current user info - created_by must be user ID (foreign key constraint)
        if not current_user:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        user_name = current_user.full_name
        user_id = current_user.id
        if not user_id:
            raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
        
        # Use user ID for created_by (foreign key constraint), name for entry_by
        sale_data["created_by"] = user_id
        sale_data["entry_by"] = user_name
        sale_data["entry_at"] = datetime.utcnow()

        db_sale = Sale(
            id=str(uuid.uuid4()),
            **sale_data
        )
        db.add(db_sale)
        db.flush()

        # Accounts integration: Create account transaction for paid amount
        if amount_paid > 0:
            try:
                create_account_transaction(
                    db=db,
                    description=f"Sale {sale_number} - Payment received",
                    transaction_type="SALE_RECEIPT",
                    amount=amount_paid,
                    reference_id=db_sale.id,
                    reference_type="sale",
                    customer_id=customer_id,
                    created_by=sale_data.get("created_by")
                )
            except Exception as e:
                # Log but don't fail the sale if account transaction fails
                print(f"Warning: Failed to create account transaction for sale {sale_number}: {str(e)}")
                import traceback
                traceback.print_exc()

        if customer_id:
            try:
                record_customer_transaction(
                    db,
                    customer_id=customer_id,
                    transaction_type="sale",
                    amount=net_amount,
                    reference_id=sale_number,
                    description=f"Sale {sale_number}",
                    sale_id=db_sale.id
                )
                if amount_paid > 0:
                    record_customer_transaction(
                        db,
                        customer_id=customer_id,
                        transaction_type="payment",
                        amount=-amount_paid,
                        reference_id=sale_number,
                        description="Payment received at sale",
                        sale_id=db_sale.id
                    )
            except Exception as e:
                # Log but don't fail the sale if customer transaction fails
                print(f"Warning: Failed to record customer transaction for sale {sale_number}: {str(e)}")
                import traceback
                traceback.print_exc()

        db.commit()
        db.refresh(db_sale)
        return db_sale
    except IntegrityError as e:
        db.rollback()
        print(f"Database integrity error creating sale: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint violation: {str(e)}"
        )
    except Exception as e:
        db.rollback()
        print(f"Error creating sale: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Internal server error: {str(e)}"
        )

@app.post("/api/sales/items", response_model=SaleItemResponse)
async def create_sale_item(item: SaleItemCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_item = SaleItem(
            id=str(uuid.uuid4()),
            **item.dict()
        )
        db.add(db_item)
        
        # Update product stock quantity
        product = db.query(Product).filter(Product.id == item.product_id).first()
        if not product:
            raise HTTPException(status_code=404, detail="Product not found")
        
        # Get sale to check store_id
        sale = db.query(Sale).filter(Sale.id == item.sale_id).first()
        store_id = sale.store_id if sale else None
        
        # Check store-specific stock
        store_stock = get_store_stock_quantity(db, item.product_id, store_id)
        if store_stock < item.quantity:
            store_name = get_store_name(db, store_id)
            raise HTTPException(
                status_code=400, 
                detail=f"Stock is not available for this store. Product '{product.name}' has only {store_stock} units available in {store_name}, but {item.quantity} units are required."
            )
        
        # Update global stock (for backward compatibility)
        product.stock_quantity -= item.quantity
        
        # Create stock transaction to track the sale - MUST have user ID for FK constraint
        if not current_user:
            raise HTTPException(status_code=401, detail="User authentication required")
        user_id = current_user.id
        if not user_id:
            raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
        
        try:
            stock_transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="sale",
                quantity=-item.quantity,  # Negative for stock out - this reduces store stock
                unit_price=item.unit_price,
                reference_id=sale.id if sale else None,
                notes=f"Sale {sale.sale_number if sale and hasattr(sale, 'sale_number') else sale.id if sale else 'N/A'}",
                store_id=store_id,  # Store ID is critical for store-specific stock tracking
                created_by=user_id  # Use current user ID directly
            )
            db.add(stock_transaction)
        except Exception as e:
            # Log error but don't fail the sale item creation
            print(f"Warning: Could not create stock transaction for sale item: {e}")
            import traceback
            traceback.print_exc()
        
        db.commit()
        db.refresh(db_item)
        return db_item
    except HTTPException:
        raise
    except IntegrityError as e:
        db.rollback()
        print(f"Database integrity error creating sale item: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint violation: {str(e)}"
        )
    except Exception as e:
        db.rollback()
        print(f"Error creating sale item: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Internal server error: {str(e)}"
        )

# Purchase Order API Endpoints
@app.get("/api/purchase-orders/next-po-number")
async def get_next_po_number(db: Session = Depends(get_db)):
    """Get the next PO number that will be assigned (without creating an order)"""
    po_number = generate_po_number(db)
    return {"po_number": po_number}

@app.post("/api/purchase-orders", response_model=PurchaseOrderResponse)
async def create_purchase_order(order: PurchaseOrderCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        # Generate PO number
        po_number = generate_po_number(db)
        
        # Validate items exist
        if not getattr(order, "items", None) or len(order.items) == 0:
            raise HTTPException(status_code=400, detail="At least one item is required to create a purchase order")
        
        # Calculate total amount
        total_amount = sum(item.total_price for item in order.items)
        
        # Handle payment amounts
        amount_paid = order.amount_paid if order.amount_paid is not None else total_amount
        amount_paid = max(min(amount_paid, total_amount), 0)  # Clamp between 0 and total_amount
        amount_due = order.amount_due if order.amount_due is not None else max(total_amount - amount_paid, 0)
        amount_due = max(amount_due, 0)  # Ensure non-negative
        
        # Create purchase order
        user_name = current_user.full_name if current_user else "System"
        user_id_value = current_user.id if current_user and hasattr(current_user, "id") else None
        db_order = PurchaseOrder(
            id=str(uuid.uuid4()),
            po_number=po_number,
            chalan_no=order.chalan_no,
            chalan_date=datetime.combine(order.chalan_date, time.min) if order.chalan_date else None,
            supplier_id=order.supplier_id,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            amount_paid=amount_paid,
            amount_due=amount_due,
            payment_method=order.payment_method,
            store_id=order.store_id,
            # Prefer storing user ID to satisfy FK constraints if the DB enforces it
            created_by=user_id_value or user_name,
            entry_by=user_id_value or user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()  # Flush to get the order ID
        
        # Create purchase order items
        for item in order.items:
            db_item = PurchaseOrderItem(
                id=str(uuid.uuid4()),
                purchase_order_id=db_order.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price
            )
            db.add(db_item)
        
        # Record account transaction if payment was made
        if amount_paid > 0:
            try:
                supplier = db.query(Supplier).filter(Supplier.id == order.supplier_id).first()
                create_account_transaction(
                    db=db,
                    description=f"Purchase payment: {po_number}" + (f" - {order.notes}" if order.notes else ""),
                    transaction_type="PURCHASE_PAYMENT",
                    amount=-abs(amount_paid),  # Negative because it's cash out
                    reference_id=db_order.id,
                    reference_type="purchase_order",
                    supplier_id=order.supplier_id,
                    created_by=user_id_value if current_user else None
                )
            except Exception as e:
                # Log but don't fail the purchase order if account transaction fails
                print(f"Warning: Failed to create account transaction for purchase order {po_number}: {str(e)}")
                import traceback
                traceback.print_exc()
        
        db.commit()
        db.refresh(db_order)
        
        # Load supplier name for response
        supplier = db.query(Supplier).filter(Supplier.id == db_order.supplier_id).first()
        
        # Load items with product names
        items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(PurchaseOrderItemResponse(
                id=item.id,
                purchase_order_id=item.purchase_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return PurchaseOrderResponse(
            id=db_order.id,
            po_number=db_order.po_number,
            grn_number=db_order.po_number,
            supplier_id=db_order.supplier_id,
            supplier_name=supplier.name if supplier else None,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            amount_paid=db_order.amount_paid or 0,
            amount_due=db_order.amount_due or 0,
            payment_method=db_order.payment_method,
            store_id=db_order.store_id,
            chalan_no=db_order.chalan_no,
            chalan_date=db_order.chalan_date,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except HTTPException:
        raise
    except IntegrityError as e:
        db.rollback()
        print(f"Database integrity error creating purchase order: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint violation: {str(e)}"
        )
    except Exception as e:
        db.rollback()
        print(f"Error creating purchase order: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Internal server error: {str(e)}"
        )

@app.get("/api/purchase-orders", response_model=List[PurchaseOrderResponse])
async def get_purchase_orders(db: Session = Depends(get_db)):
    orders = db.query(PurchaseOrder).order_by(PurchaseOrder.created_at.desc()).all()

    supplier_dues = db.query(
        PurchaseOrder.supplier_id,
        func.sum(func.coalesce(PurchaseOrder.amount_due, 0)).label("total_due")
    ).group_by(PurchaseOrder.supplier_id).all()
    supplier_total_due_map = {
        supplier_id: float(total_due or 0) for supplier_id, total_due in supplier_dues
    }

    result = []
    for order in orders:
        supplier = db.query(Supplier).filter(Supplier.id == order.supplier_id).first()
        items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(PurchaseOrderItemResponse(
                id=item.id,
                purchase_order_id=item.purchase_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(PurchaseOrderResponse(
            id=order.id,
            po_number=order.po_number,
            grn_number=order.po_number,
            supplier_id=order.supplier_id,
            supplier_name=supplier.name if supplier else None,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            amount_paid=order.amount_paid or 0,
            amount_due=order.amount_due or 0,
            payment_method=order.payment_method,
            store_id=order.store_id,
            chalan_no=order.chalan_no,
            chalan_date=order.chalan_date,
            created_by=order.created_by,
            entry_by=order.entry_by,
            entry_at=order.entry_at,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses,
            total_overall_due=supplier_total_due_map.get(order.supplier_id, order.amount_due or 0)
        ))
    return result

@app.get("/api/purchase-orders/{order_id}", response_model=PurchaseOrderResponse)
async def get_purchase_order(order_id: str, db: Session = Depends(get_db)):
    order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    
    supplier_total_overall_due = db.query(
        func.sum(func.coalesce(PurchaseOrder.amount_due, 0))
    ).filter(PurchaseOrder.supplier_id == order.supplier_id).scalar() or 0

    supplier = db.query(Supplier).filter(Supplier.id == order.supplier_id).first()
    items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(PurchaseOrderItemResponse(
            id=item.id,
            purchase_order_id=item.purchase_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return PurchaseOrderResponse(
        id=order.id,
        po_number=order.po_number,
        grn_number=order.po_number,
        supplier_id=order.supplier_id,
        supplier_name=supplier.name if supplier else None,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        amount_paid=order.amount_paid or 0,
        amount_due=order.amount_due or 0,
        payment_method=order.payment_method,
        store_id=order.store_id,
        chalan_no=order.chalan_no,
        chalan_date=order.chalan_date,
        created_by=order.created_by,
        entry_by=order.entry_by,
        entry_at=order.entry_at,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses,
        total_overall_due=float(supplier_total_overall_due)
    )

@app.put("/api/purchase-orders/{order_id}", response_model=PurchaseOrderResponse)
async def update_purchase_order(order_id: str, order_update: PurchaseOrderUpdate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    db_order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot update approved purchase order")
    
    # Update fields
    if order_update.supplier_id:
        db_order.supplier_id = order_update.supplier_id
    if order_update.notes is not None:
        db_order.notes = order_update.notes
    if order_update.store_id is not None:
        db_order.store_id = order_update.store_id
    if order_update.chalan_no is not None:
        db_order.chalan_no = order_update.chalan_no
    if order_update.chalan_date is not None:
        db_order.chalan_date = datetime.combine(order_update.chalan_date, time.min)
    if order_update.amount_paid is not None:
        db_order.amount_paid = max(min(order_update.amount_paid, db_order.total_amount), 0)
    if order_update.amount_due is not None:
        db_order.amount_due = max(order_update.amount_due, 0)
    if order_update.payment_method is not None:
        db_order.payment_method = order_update.payment_method
    
    # Update items if provided
    if order_update.items:
        # Delete existing items
        db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == order_id).delete()
        
        # Add new items
        total_amount = 0
        for item in order_update.items:
            db_item = PurchaseOrderItem(
                id=str(uuid.uuid4()),
                purchase_order_id=order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price
            )
            db.add(db_item)
            total_amount += item.total_price
        
        db_order.total_amount = total_amount
    
    # Update audit fields
    user_name = current_user.full_name if current_user else "System"
    db_order.update_by = user_name
    db_order.update_at = datetime.utcnow()
    db_order.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_order)
    
    # Return updated order with supplier and items
    supplier = db.query(Supplier).filter(Supplier.id == db_order.supplier_id).first()
    items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == db_order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(PurchaseOrderItemResponse(
            id=item.id,
            purchase_order_id=item.purchase_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return PurchaseOrderResponse(
        id=db_order.id,
        po_number=db_order.po_number,
        grn_number=db_order.po_number,
        supplier_id=db_order.supplier_id,
        supplier_name=supplier.name if supplier else None,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        amount_paid=db_order.amount_paid or 0,
        amount_due=db_order.amount_due or 0,
        payment_method=db_order.payment_method,
        store_id=db_order.store_id,
        chalan_no=db_order.chalan_no,
        chalan_date=db_order.chalan_date,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

@app.post("/api/purchase-orders/{order_id}/approve", response_model=PurchaseOrderResponse)
async def approve_purchase_order(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Purchase order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Purchase order already approved")
        
        # Get all items
        items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.purchase_order_id == order_id).all()
        if not items:
            raise HTTPException(status_code=400, detail="Purchase order has no items")
        
        # Get user info for FK constraints (MUST be defined before loop)
        if not current_user:
            raise HTTPException(status_code=401, detail="User authentication required")
        user_name = current_user.full_name
        user_id_value = current_user.id
        if not user_id_value:
            raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
        
        # Update stock for each item
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            # Update product stock
            product.stock_quantity += item.quantity
            
            # Create stock transaction - USE USER ID for FK constraint and store_id for store-specific tracking
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="purchase",
                quantity=item.quantity,  # Positive for stock in
                unit_price=item.unit_price,
                reference_id=db_order.po_number,
                notes=f"Purchase order {db_order.po_number}",
                store_id=db_order.store_id,  # Store ID is critical for store-specific stock tracking
                created_by=user_id_value  # Must be user ID for foreign key constraint
            )
            db.add(transaction)
        
        # Update purchase order status
        db_order.status = "approved"
        # Use user ID if available (for FK constraint), otherwise fall back to user name
        db_order.approved_by = user_id_value or user_name
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        # Accounts integration: Create account transaction only if no payment was made during creation
        # If amount_paid is 0, assume full payment on approval (cash on delivery)
        # If amount_paid > 0, payment was already recorded during creation, so don't create another transaction
        # The remaining due amount (if any) will be paid later through the supplier payment endpoint
        if (db_order.amount_paid or 0) == 0:
            # No payment was made during creation, record full amount on approval (assume cash on delivery)
            try:
                create_account_transaction(
                    db=db,
                    description=f"Purchase order {db_order.po_number} - Payment",
                    transaction_type="PURCHASE_PAYMENT",
                    amount=-db_order.total_amount,  # Negative for cash out
                    reference_id=db_order.id,
                    reference_type="purchase_order",
                    supplier_id=db_order.supplier_id,
                    created_by=user_id_value if current_user else None
                )
            except Exception as e:
                print(f"Warning: Failed to create account transaction: {e}")
                # Continue with approval even if account transaction fails
            # Mark as fully paid
            db_order.amount_paid = db_order.total_amount
            db_order.amount_due = 0
        # If amount_paid > 0, payment was already recorded during creation, so no transaction needed on approval
        # The remaining due amount (if any) stays as due and can be paid later
        
        db.commit()
        db.refresh(db_order)
        
        # Return updated order
        supplier = db.query(Supplier).filter(Supplier.id == db_order.supplier_id).first()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(PurchaseOrderItemResponse(
                id=item.id,
                purchase_order_id=item.purchase_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return PurchaseOrderResponse(
            id=db_order.id,
            po_number=db_order.po_number,
            supplier_id=db_order.supplier_id,
            supplier_name=supplier.name if supplier else None,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            amount_paid=db_order.amount_paid or 0,
            amount_due=db_order.amount_due or 0,
            payment_method=db_order.payment_method,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"Error approving purchase order: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to approve purchase order: {str(e)}")

# Sales Return API Endpoints
@app.get("/api/sales-returns/next-sr-number")
async def get_next_sr_number(db: Session = Depends(get_db)):
    """Get the next Sales Return number that will be assigned"""
    sr_number = generate_sr_number(db)
    return {"sr_number": sr_number}

@app.post("/api/sales-returns", response_model=SalesReturnResponse)
async def create_sales_return(order: SalesReturnCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        # Validate items
        if not order.items or len(order.items) == 0:
            raise HTTPException(status_code=400, detail="At least one item is required to create a sales return")
        
        sr_number = generate_sr_number(db)
        total_amount = sum(item.total_price for item in order.items)
        
        # Get user info for FK constraints
        user_name = current_user.full_name if current_user else "System"
        user_id_value = current_user.id if current_user and hasattr(current_user, "id") else None
        
        # Get store_id from sale if sale_id is provided
        store_id = None
        if order.sale_id:
            sale = db.query(Sale).filter(Sale.id == order.sale_id).first()
            if sale and hasattr(sale, 'store_id'):
                store_id = sale.store_id
        
        db_order = SalesReturnOrder(
            id=str(uuid.uuid4()),
            sr_number=sr_number,
            customer_id=order.customer_id,
            customer_name=order.customer_name,
            sale_id=order.sale_id,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=store_id,  # Set store_id from sale if available
            # Use user ID if available (for FK constraint), otherwise fall back to user name
            created_by=user_id_value or user_name,
            entry_by=user_id_value or user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            # Validate product exists
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            db_item = SalesReturnItem(
                id=str(uuid.uuid4()),
                sales_return_order_id=db_order.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(SalesReturnItem).filter(SalesReturnItem.sales_return_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(SalesReturnItemResponse(
                id=item.id,
                sales_return_order_id=item.sales_return_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return SalesReturnResponse(
            id=db_order.id,
            sr_number=db_order.sr_number,
            customer_id=db_order.customer_id,
            customer_name=db_order.customer_name,
            sale_id=db_order.sale_id,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"Error creating sales return: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to create sales return: {str(e)}")

@app.get("/api/sales-returns", response_model=List[SalesReturnResponse])
async def get_sales_returns(db: Session = Depends(get_db)):
    orders = db.query(SalesReturnOrder).order_by(SalesReturnOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(SalesReturnItem).filter(SalesReturnItem.sales_return_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(SalesReturnItemResponse(
                id=item.id,
                sales_return_order_id=item.sales_return_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(SalesReturnResponse(
            id=order.id,
            sr_number=order.sr_number,
            customer_id=order.customer_id,
            customer_name=order.customer_name,
            sale_id=order.sale_id,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/sales-returns/{order_id}", response_model=SalesReturnResponse)
async def get_sales_return(order_id: str, db: Session = Depends(get_db)):
    order = db.query(SalesReturnOrder).filter(SalesReturnOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Sales return order not found")
    
    items = db.query(SalesReturnItem).filter(SalesReturnItem.sales_return_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(SalesReturnItemResponse(
            id=item.id,
            sales_return_order_id=item.sales_return_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            reason=item.reason,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return SalesReturnResponse(
        id=order.id,
        sr_number=order.sr_number,
        customer_id=order.customer_id,
        customer_name=order.customer_name,
        sale_id=order.sale_id,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.put("/api/sales-returns/{order_id}", response_model=SalesReturnResponse)
async def update_sales_return(order_id: str, order_update: SalesReturnUpdate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    db_order = db.query(SalesReturnOrder).filter(SalesReturnOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Sales return order not found")
    
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot update approved sales return order")
    
    if order_update.customer_id:
        db_order.customer_id = order_update.customer_id
    if order_update.customer_name:
        db_order.customer_name = order_update.customer_name
    if order_update.sale_id:
        db_order.sale_id = order_update.sale_id
    if order_update.notes is not None:
        db_order.notes = order_update.notes
    
    if order_update.items:
        db.query(SalesReturnItem).filter(SalesReturnItem.sales_return_order_id == order_id).delete()
        total_amount = 0
        for item in order_update.items:
            db_item = SalesReturnItem(
                id=str(uuid.uuid4()),
                sales_return_order_id=order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason
            )
            db.add(db_item)
            total_amount += item.total_price
        db_order.total_amount = total_amount
    
    # Update audit fields
    user_name = current_user.full_name if current_user else "System"
    db_order.update_by = user_name
    db_order.update_at = datetime.utcnow()
    db_order.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_order)
    
    items = db.query(SalesReturnItem).filter(SalesReturnItem.sales_return_order_id == db_order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(SalesReturnItemResponse(
            id=item.id,
            sales_return_order_id=item.sales_return_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            reason=item.reason,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return SalesReturnResponse(
        id=db_order.id,
        sr_number=db_order.sr_number,
        customer_id=db_order.customer_id,
        customer_name=db_order.customer_name,
        sale_id=db_order.sale_id,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

@app.post("/api/sales-returns/{order_id}/approve", response_model=SalesReturnResponse)
async def approve_sales_return(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(SalesReturnOrder).filter(SalesReturnOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Sales return order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Sales return order already approved")
        
        items = db.query(SalesReturnItem).filter(SalesReturnItem.sales_return_order_id == order_id).all()
        if not items:
            raise HTTPException(status_code=400, detail="Sales return order has no items")
        
        # Get user info for FK constraints (must be defined before loop)
        if not current_user:
            raise HTTPException(status_code=401, detail="User authentication required")
        user_name = current_user.full_name
        user_id_value = current_user.id
        if not user_id_value:
            raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            product.stock_quantity += item.quantity
            
            # Create stock transaction - USE USER ID for FK constraint and store_id for store-specific tracking
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="sales_return",
                quantity=item.quantity,  # Positive for stock in (returning items)
                unit_price=item.unit_price,
                reference_id=db_order.sr_number,
                notes=f"Sales return {db_order.sr_number}",
                store_id=db_order.store_id,  # Store ID is critical for store-specific stock tracking
                created_by=user_id_value  # Must be user ID for foreign key constraint
            )
            db.add(transaction)
        
        # Update sales return order status
        db_order.status = "approved"
        # Use user ID if available (for FK constraint), otherwise fall back to user name
        db_order.approved_by = user_id_value or user_name
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(SalesReturnItemResponse(
                id=item.id,
                sales_return_order_id=item.sales_return_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return SalesReturnResponse(
            id=db_order.id,
            sr_number=db_order.sr_number,
            customer_id=db_order.customer_id,
            customer_name=db_order.customer_name,
            sale_id=db_order.sale_id,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"Error approving sales return: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to approve sales return: {str(e)}")

def build_supplier_return_response(order: SupplierReturnOrder, db: Session) -> SupplierReturnResponse:
    items = db.query(SupplierReturnItem).filter(SupplierReturnItem.supplier_return_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(SupplierReturnItemResponse(
            id=item.id,
            supplier_return_order_id=item.supplier_return_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            reason=item.reason,
            notes=item.notes,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))

    supplier = db.query(Supplier).filter(Supplier.id == order.supplier_id).first()

    return SupplierReturnResponse(
        id=order.id,
        return_number=order.return_number,
        supplier_id=order.supplier_id,
        supplier_name=supplier.name if supplier else None,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        store_id=order.store_id,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.get("/api/supplier-returns/next-number")
async def get_next_supplier_return_number(db: Session = Depends(get_db)):
    return {"return_number": generate_supplier_return_number(db)}

@app.post("/api/supplier-returns", response_model=SupplierReturnResponse)
async def create_supplier_return(
    order: SupplierReturnCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    try:
        if not order.items:
            raise HTTPException(status_code=400, detail="At least one item is required")

        return_number = generate_supplier_return_number(db)
        total_amount = sum(item.quantity * item.unit_price for item in order.items)

        user_name = current_user.full_name if current_user else "System"
        # created_by must be a valid profile ID (ForeignKey constraint)
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = SupplierReturnOrder(
            id=str(uuid.uuid4()),
            return_number=return_number,
            supplier_id=order.supplier_id,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,  # Must be profile ID due to foreign key constraint
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()

        for item in order.items:
            if item.quantity <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")

            db_item = SupplierReturnItem(
                id=str(uuid.uuid4()),
                supplier_return_order_id=db_order.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.quantity * item.unit_price,
                reason=item.reason,
                notes=item.notes
            )
            db.add(db_item)

        db.commit()
        db.refresh(db_order)
        return build_supplier_return_response(db_order, db)
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating supplier return: {error_msg}"
        )

@app.get("/api/supplier-returns", response_model=List[SupplierReturnResponse])
async def get_supplier_returns(db: Session = Depends(get_db)):
    orders = db.query(SupplierReturnOrder).order_by(SupplierReturnOrder.created_at.desc()).all()
    return [build_supplier_return_response(order, db) for order in orders]

@app.get("/api/supplier-returns/{order_id}", response_model=SupplierReturnResponse)
async def get_supplier_return(order_id: str, db: Session = Depends(get_db)):
    order = db.query(SupplierReturnOrder).filter(SupplierReturnOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Supplier return order not found")
    return build_supplier_return_response(order, db)

@app.put("/api/supplier-returns/{order_id}", response_model=SupplierReturnResponse)
async def update_supplier_return(
    order_id: str,
    order: SupplierReturnUpdate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    db_order = db.query(SupplierReturnOrder).filter(SupplierReturnOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Supplier return order not found")
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot modify an approved supplier return")

    if order.supplier_id:
        db_order.supplier_id = order.supplier_id
    if order.store_id is not None:
        db_order.store_id = order.store_id
    if order.notes is not None:
        db_order.notes = order.notes

    if order.items is not None:
        db.query(SupplierReturnItem).filter(SupplierReturnItem.supplier_return_order_id == db_order.id).delete()
        for item in order.items:
            if item.quantity <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            db_item = SupplierReturnItem(
                id=str(uuid.uuid4()),
                supplier_return_order_id=db_order.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.quantity * item.unit_price,
                reason=item.reason,
                notes=item.notes
            )
            db.add(db_item)
        db_order.total_amount = sum(item.quantity * item.unit_price for item in order.items)

    # Update audit fields
    user_name = current_user.full_name if current_user else "System"
    db_order.update_by = user_name
    db_order.update_at = datetime.utcnow()
    db_order.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_order)
    return build_supplier_return_response(db_order, db)

@app.post("/api/supplier-returns/{order_id}/approve", response_model=SupplierReturnResponse)
async def approve_supplier_return(
    order_id: str,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    try:
        db_order = db.query(SupplierReturnOrder).filter(SupplierReturnOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Supplier return order not found")

        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Supplier return order already approved")

        items = db.query(SupplierReturnItem).filter(SupplierReturnItem.supplier_return_order_id == order_id).all()
        if not items:
            raise HTTPException(status_code=400, detail="No items found for supplier return")

        user_name = current_user.full_name if current_user else "System"
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")

        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            # Check store-specific stock
            store_stock = get_store_stock_quantity(db, item.product_id, db_order.store_id)
            if store_stock < item.quantity:
                store_name = get_store_name(db, db_order.store_id)
                raise HTTPException(
                    status_code=400, 
                    detail=f"Stock is not available for this store. Product '{product.name}' has only {store_stock} units available in {store_name}, but {item.quantity} units are required."
                )
            
            # Update global stock (for backward compatibility)
            product.stock_quantity -= item.quantity
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="supplier_return",
                quantity=-item.quantity,  # Negative for stock out
                unit_price=item.unit_price,
                reference_id=db_order.return_number,
                notes=f"Supplier return {db_order.return_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        
        db_order.status = "approved"
        db_order.approved_by = user_id  # Must be profile ID due to foreign key constraint
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        return build_supplier_return_response(db_order, db)
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving supplier return: {error_msg}"
        )

# Opening Stock API Endpoints
@app.get("/api/opening-stocks/next-os-number")
async def get_next_os_number(db: Session = Depends(get_db)):
    """Get the next Opening Stock number that will be assigned"""
    os_number = generate_os_number(db)
    return {"os_number": os_number}

@app.post("/api/opening-stocks", response_model=OpeningStockResponse)
async def create_opening_stock(order: OpeningStockCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    if not order.items or len(order.items) == 0:
        raise HTTPException(status_code=400, detail="At least one item is required")
    
    try:
        os_number = generate_os_number(db)
        total_amount = sum(item.total_price for item in order.items)
        
        user_id = current_user.id if current_user else None
        user_name = current_user.full_name if current_user else "System"
        db_order = OpeningStockOrder(
            id=str(uuid.uuid4()),
            os_number=os_number,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,  # Use user ID for foreign key constraint
            entry_by=user_name,  # Keep name for entry_by
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            # Validate product exists
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                db.rollback()
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            db_item = OpeningStockItem(
                id=str(uuid.uuid4()),
                opening_stock_order_id=db_order.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to create opening stock: {str(e)}")
    
    items = db.query(OpeningStockItem).filter(OpeningStockItem.opening_stock_order_id == db_order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(OpeningStockItemResponse(
            id=item.id,
            opening_stock_order_id=item.opening_stock_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return OpeningStockResponse(
        id=db_order.id,
        os_number=db_order.os_number,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

def build_customer_account_summary(account: CustomerAccount, customer: Optional[Customer]) -> CustomerAccountSummaryResponse:
    return CustomerAccountSummaryResponse(
        customer_id=account.customer_id,
        customer_name=customer.name if customer else None,
        customer_phone=customer.phone if customer else None,
        customer_email=customer.email if customer else None,
        balance=account.balance or 0,
        total_sales=account.total_sales or 0,
        total_payments=account.total_payments or 0,
        last_transaction_at=account.last_transaction_at
    )

@app.get("/api/opening-stocks", response_model=List[OpeningStockResponse])
async def get_opening_stocks(db: Session = Depends(get_db)):
    orders = db.query(OpeningStockOrder).order_by(OpeningStockOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(OpeningStockItem).filter(OpeningStockItem.opening_stock_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(OpeningStockItemResponse(
                id=item.id,
                opening_stock_order_id=item.opening_stock_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(OpeningStockResponse(
            id=order.id,
            os_number=order.os_number,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/opening-stocks/{order_id}", response_model=OpeningStockResponse)
async def get_opening_stock(order_id: str, db: Session = Depends(get_db)):
    order = db.query(OpeningStockOrder).filter(OpeningStockOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Opening stock order not found")
    
    items = db.query(OpeningStockItem).filter(OpeningStockItem.opening_stock_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(OpeningStockItemResponse(
            id=item.id,
            opening_stock_order_id=item.opening_stock_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return OpeningStockResponse(
        id=order.id,
        os_number=order.os_number,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.put("/api/opening-stocks/{order_id}", response_model=OpeningStockResponse)
async def update_opening_stock(order_id: str, order_update: OpeningStockUpdate, db: Session = Depends(get_db)):
    db_order = db.query(OpeningStockOrder).filter(OpeningStockOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Opening stock order not found")
    
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot update approved opening stock order")
    
    if order_update.notes is not None:
        db_order.notes = order_update.notes
    
    if order_update.items:
        db.query(OpeningStockItem).filter(OpeningStockItem.opening_stock_order_id == order_id).delete()
        total_amount = 0
        for item in order_update.items:
            db_item = OpeningStockItem(
                id=str(uuid.uuid4()),
                opening_stock_order_id=order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price
            )
            db.add(db_item)
            total_amount += item.total_price
        db_order.total_amount = total_amount
    
    db_order.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_order)
    
    items = db.query(OpeningStockItem).filter(OpeningStockItem.opening_stock_order_id == db_order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(OpeningStockItemResponse(
            id=item.id,
            opening_stock_order_id=item.opening_stock_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return OpeningStockResponse(
        id=db_order.id,
        os_number=db_order.os_number,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

@app.post("/api/opening-stocks/{order_id}/approve", response_model=OpeningStockResponse)
async def approve_opening_stock(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    db_order = db.query(OpeningStockOrder).filter(OpeningStockOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Opening stock order not found")
    
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Opening stock order already approved")
    
    items = db.query(OpeningStockItem).filter(OpeningStockItem.opening_stock_order_id == order_id).all()
    
    user_name = current_user.full_name if current_user else "System"
    # created_by must be a valid profile ID (ForeignKey constraint)
    user_id = current_user.id if current_user else None
    if not user_id:
        raise HTTPException(status_code=401, detail="User authentication required")
    
    try:
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            # Update product's store_id to match the opening stock store
            if db_order.store_id:
                product.store_id = db_order.store_id
            
            # Update global stock quantity (for backward compatibility)
            product.stock_quantity += item.quantity
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="opening_stock",
                quantity=item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.os_number,
                notes=f"Opening stock {db_order.os_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        db_order.status = "approved"
        db_order.approved_by = user_id  # Must be profile ID due to foreign key constraint
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving opening stock: {error_msg}"
        )
    
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(OpeningStockItemResponse(
            id=item.id,
            opening_stock_order_id=item.opening_stock_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return OpeningStockResponse(
        id=db_order.id,
        os_number=db_order.os_number,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

# Transfer In API Endpoints
@app.get("/api/transfer-ins/next-ti-number")
async def get_next_ti_number(db: Session = Depends(get_db)):
    """Get the next Transfer In number that will be assigned"""
    ti_number = generate_ti_number(db)
    return {"ti_number": ti_number}

@app.post("/api/transfer-ins", response_model=TransferInResponse)
async def create_transfer_in(order: TransferInCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        ti_number = generate_ti_number(db)
        # Calculate total_amount from items (quantity * unit_price)
        total_amount = sum(int(item.quantity) * float(item.unit_price) for item in order.items if item.quantity and item.unit_price)
        
        user_name = current_user.full_name if current_user else "System"
        # created_by must be a valid profile ID (ForeignKey constraint)
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = TransferInOrder(
            id=str(uuid.uuid4()),
            ti_number=ti_number,
            from_store=order.from_store,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,  # Must be profile ID due to foreign key constraint
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            # Ensure quantity is an integer and calculate total_price
            quantity = int(item.quantity) if item.quantity else 0
            unit_price = float(item.unit_price) if item.unit_price else 0.0
            total_price = quantity * unit_price
            
            if quantity <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
            
            db_item = TransferInItem(
                id=str(uuid.uuid4()),
                transfer_in_order_id=db_order.id,
                product_id=item.product_id,
                quantity=quantity,
                unit_price=unit_price,
                total_price=total_price
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(TransferInItem).filter(TransferInItem.transfer_in_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(TransferInItemResponse(
                id=item.id,
                transfer_in_order_id=item.transfer_in_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return TransferInResponse(
            id=db_order.id,
            ti_number=db_order.ti_number,
            from_store=db_order.from_store,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating transfer in: {error_msg}"
        )

@app.get("/api/transfer-ins", response_model=List[TransferInResponse])
async def get_transfer_ins(db: Session = Depends(get_db)):
    orders = db.query(TransferInOrder).order_by(TransferInOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(TransferInItem).filter(TransferInItem.transfer_in_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(TransferInItemResponse(
                id=item.id,
                transfer_in_order_id=item.transfer_in_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(TransferInResponse(
            id=order.id,
            ti_number=order.ti_number,
            from_store=order.from_store,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/transfer-ins/{order_id}", response_model=TransferInResponse)
async def get_transfer_in(order_id: str, db: Session = Depends(get_db)):
    order = db.query(TransferInOrder).filter(TransferInOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Transfer In order not found")
    
    items = db.query(TransferInItem).filter(TransferInItem.transfer_in_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(TransferInItemResponse(
            id=item.id,
            transfer_in_order_id=item.transfer_in_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return TransferInResponse(
        id=order.id,
        ti_number=order.ti_number,
        from_store=order.from_store,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.put("/api/transfer-ins/{order_id}", response_model=TransferInResponse)
async def update_transfer_in(order_id: str, order_update: TransferInUpdate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    db_order = db.query(TransferInOrder).filter(TransferInOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Transfer In order not found")
    
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot update approved transfer in order")
    
    if order_update.from_store:
        db_order.from_store = order_update.from_store
    if order_update.notes is not None:
        db_order.notes = order_update.notes
    
    if order_update.items:
        db.query(TransferInItem).filter(TransferInItem.transfer_in_order_id == order_id).delete()
        total_amount = 0
        for item in order_update.items:
            db_item = TransferInItem(
                id=str(uuid.uuid4()),
                transfer_in_order_id=order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price
            )
            db.add(db_item)
            total_amount += item.total_price
        db_order.total_amount = total_amount
    
    # Update audit fields
    user_name = current_user.full_name if current_user else "System"
    db_order.update_by = user_name
    db_order.update_at = datetime.utcnow()
    db_order.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_order)
    
    items = db.query(TransferInItem).filter(TransferInItem.transfer_in_order_id == db_order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(TransferInItemResponse(
            id=item.id,
            transfer_in_order_id=item.transfer_in_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return TransferInResponse(
        id=db_order.id,
        ti_number=db_order.ti_number,
        from_store=db_order.from_store,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

@app.post("/api/transfer-ins/{order_id}/approve", response_model=TransferInResponse)
async def approve_transfer_in(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(TransferInOrder).filter(TransferInOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Transfer In order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Transfer In order already approved")
        
        items = db.query(TransferInItem).filter(TransferInItem.transfer_in_order_id == order_id).all()
        
        user_name = current_user.full_name if current_user else "System"
        # created_by must be a valid profile ID (ForeignKey constraint)
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            product.stock_quantity += item.quantity
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="transfer_in",
                quantity=item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.ti_number,
                notes=f"Transfer In from {db_order.from_store} - {db_order.ti_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        db_order.status = "approved"
        db_order.approved_by = user_id  # Must be profile ID due to foreign key constraint
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(TransferInItemResponse(
                id=item.id,
                transfer_in_order_id=item.transfer_in_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return TransferInResponse(
            id=db_order.id,
            ti_number=db_order.ti_number,
            from_store=db_order.from_store,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving transfer in: {error_msg}"
        )

# Stock Adjustment API Endpoints
@app.get("/api/stock-adjustments/next-sa-number")
async def get_next_sa_number(db: Session = Depends(get_db)):
    """Get the next Stock Adjustment number that will be assigned"""
    sa_number = generate_sa_number(db)
    return {"sa_number": sa_number}

@app.post("/api/stock-adjustments", response_model=StockAdjustmentResponse)
async def create_stock_adjustment(order: StockAdjustmentCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        sa_number = generate_sa_number(db)
        total_amount = sum(item.total_price for item in order.items)
        
        user_name = current_user.full_name if current_user else "System"
        # created_by must be a valid profile ID (ForeignKey constraint)
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = StockAdjustmentOrder(
            id=str(uuid.uuid4()),
            sa_number=sa_number,
            adjustment_type=order.adjustment_type,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,  # Must be profile ID due to foreign key constraint
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            db_item = StockAdjustmentItem(
                id=str(uuid.uuid4()),
                stock_adjustment_order_id=db_order.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(StockAdjustmentItem).filter(StockAdjustmentItem.stock_adjustment_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(StockAdjustmentItemResponse(
                id=item.id,
                stock_adjustment_order_id=item.stock_adjustment_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return StockAdjustmentResponse(
            id=db_order.id,
            sa_number=db_order.sa_number,
            adjustment_type=db_order.adjustment_type,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating stock adjustment: {error_msg}"
        )

@app.get("/api/stock-adjustments", response_model=List[StockAdjustmentResponse])
async def get_stock_adjustments(db: Session = Depends(get_db)):
    orders = db.query(StockAdjustmentOrder).order_by(StockAdjustmentOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(StockAdjustmentItem).filter(StockAdjustmentItem.stock_adjustment_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(StockAdjustmentItemResponse(
                id=item.id,
                stock_adjustment_order_id=item.stock_adjustment_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(StockAdjustmentResponse(
            id=order.id,
            sa_number=order.sa_number,
            adjustment_type=order.adjustment_type,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/stock-adjustments/{order_id}", response_model=StockAdjustmentResponse)
async def get_stock_adjustment(order_id: str, db: Session = Depends(get_db)):
    order = db.query(StockAdjustmentOrder).filter(StockAdjustmentOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Stock Adjustment order not found")
    
    items = db.query(StockAdjustmentItem).filter(StockAdjustmentItem.stock_adjustment_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(StockAdjustmentItemResponse(
            id=item.id,
            stock_adjustment_order_id=item.stock_adjustment_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            reason=item.reason,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return StockAdjustmentResponse(
        id=order.id,
        sa_number=order.sa_number,
        adjustment_type=order.adjustment_type,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.put("/api/stock-adjustments/{order_id}", response_model=StockAdjustmentResponse)
async def update_stock_adjustment(order_id: str, order_update: StockAdjustmentUpdate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    db_order = db.query(StockAdjustmentOrder).filter(StockAdjustmentOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Stock Adjustment order not found")
    
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot update approved stock adjustment order")
    
    if order_update.adjustment_type:
        db_order.adjustment_type = order_update.adjustment_type
    if order_update.notes is not None:
        db_order.notes = order_update.notes
    
    if order_update.items:
        db.query(StockAdjustmentItem).filter(StockAdjustmentItem.stock_adjustment_order_id == order_id).delete()
        total_amount = 0
        for item in order_update.items:
            db_item = StockAdjustmentItem(
                id=str(uuid.uuid4()),
                stock_adjustment_order_id=order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason
            )
            db.add(db_item)
            total_amount += item.total_price
        db_order.total_amount = total_amount
    
    # Update audit fields
    user_name = current_user.full_name if current_user else "System"
    db_order.update_by = user_name
    db_order.update_at = datetime.utcnow()
    db_order.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_order)
    
    items = db.query(StockAdjustmentItem).filter(StockAdjustmentItem.stock_adjustment_order_id == db_order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(StockAdjustmentItemResponse(
            id=item.id,
            stock_adjustment_order_id=item.stock_adjustment_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            reason=item.reason,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return StockAdjustmentResponse(
        id=db_order.id,
        sa_number=db_order.sa_number,
        adjustment_type=db_order.adjustment_type,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

@app.post("/api/stock-adjustments/{order_id}/approve", response_model=StockAdjustmentResponse)
async def approve_stock_adjustment(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(StockAdjustmentOrder).filter(StockAdjustmentOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Stock Adjustment order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Stock Adjustment order already approved")
        
        items = db.query(StockAdjustmentItem).filter(StockAdjustmentItem.stock_adjustment_order_id == order_id).all()
        
        user_name = current_user.full_name if current_user else "System"
        # created_by must be a valid profile ID (ForeignKey constraint)
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            if db_order.adjustment_type == "increase":
                product.stock_quantity += item.quantity
            elif db_order.adjustment_type == "decrease":
                product.stock_quantity -= item.quantity
                if product.stock_quantity < 0:
                    product.stock_quantity = 0
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="stock_adjustment",
                quantity=item.quantity if db_order.adjustment_type == "increase" else -item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.sa_number,
                notes=f"Stock Adjustment ({db_order.adjustment_type}) - {db_order.sa_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        db_order.status = "approved"
        db_order.approved_by = user_id  # Must be profile ID due to foreign key constraint
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(StockAdjustmentItemResponse(
                id=item.id,
                stock_adjustment_order_id=item.stock_adjustment_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return StockAdjustmentResponse(
            id=db_order.id,
            sa_number=db_order.sa_number,
            adjustment_type=db_order.adjustment_type,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving stock adjustment: {error_msg}"
        )

# Misc Receive API Endpoints
@app.get("/api/misc-receives/next-mr-number")
async def get_next_mr_number(db: Session = Depends(get_db)):
    """Get the next Misc Receive number that will be assigned"""
    mr_number = generate_mr_number(db)
    return {"mr_number": mr_number}

@app.post("/api/misc-receives", response_model=MiscReceiveResponse)
async def create_misc_receive(order: MiscReceiveCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        mr_number = generate_mr_number(db)
        total_amount = sum(item.total_price for item in order.items)
        
        user_name = current_user.full_name if current_user else "System"
        # created_by must be a valid profile ID (ForeignKey constraint)
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = MiscReceiveOrder(
            id=str(uuid.uuid4()),
            mr_number=mr_number,
            source=order.source,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,  # Must be profile ID due to foreign key constraint
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            db_item = MiscReceiveItem(
                id=str(uuid.uuid4()),
                misc_receive_order_id=db_order.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(MiscReceiveItem).filter(MiscReceiveItem.misc_receive_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(MiscReceiveItemResponse(
                id=item.id,
                misc_receive_order_id=item.misc_receive_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return MiscReceiveResponse(
            id=db_order.id,
            mr_number=db_order.mr_number,
            source=db_order.source,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating misc receive: {error_msg}"
        )

@app.get("/api/misc-receives", response_model=List[MiscReceiveResponse])
async def get_misc_receives(db: Session = Depends(get_db)):
    orders = db.query(MiscReceiveOrder).order_by(MiscReceiveOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(MiscReceiveItem).filter(MiscReceiveItem.misc_receive_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(MiscReceiveItemResponse(
                id=item.id,
                misc_receive_order_id=item.misc_receive_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(MiscReceiveResponse(
            id=order.id,
            mr_number=order.mr_number,
            source=order.source,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/misc-receives/{order_id}", response_model=MiscReceiveResponse)
async def get_misc_receive(order_id: str, db: Session = Depends(get_db)):
    order = db.query(MiscReceiveOrder).filter(MiscReceiveOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Misc Receive order not found")
    
    items = db.query(MiscReceiveItem).filter(MiscReceiveItem.misc_receive_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(MiscReceiveItemResponse(
            id=item.id,
            misc_receive_order_id=item.misc_receive_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return MiscReceiveResponse(
        id=order.id,
        mr_number=order.mr_number,
        source=order.source,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.put("/api/misc-receives/{order_id}", response_model=MiscReceiveResponse)
async def update_misc_receive(order_id: str, order_update: MiscReceiveUpdate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    db_order = db.query(MiscReceiveOrder).filter(MiscReceiveOrder.id == order_id).first()
    if not db_order:
        raise HTTPException(status_code=404, detail="Misc Receive order not found")
    
    if db_order.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot update approved misc receive order")
    
    if order_update.source:
        db_order.source = order_update.source
    if order_update.notes is not None:
        db_order.notes = order_update.notes
    
    if order_update.items:
        db.query(MiscReceiveItem).filter(MiscReceiveItem.misc_receive_order_id == order_id).delete()
        total_amount = 0
        for item in order_update.items:
            db_item = MiscReceiveItem(
                id=str(uuid.uuid4()),
                misc_receive_order_id=order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price
            )
            db.add(db_item)
            total_amount += item.total_price
        db_order.total_amount = total_amount
    
    # Update audit fields
    user_name = current_user.full_name if current_user else "System"
    db_order.update_by = user_name
    db_order.update_at = datetime.utcnow()
    db_order.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_order)
    
    items = db.query(MiscReceiveItem).filter(MiscReceiveItem.misc_receive_order_id == db_order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(MiscReceiveItemResponse(
            id=item.id,
            misc_receive_order_id=item.misc_receive_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return MiscReceiveResponse(
        id=db_order.id,
        mr_number=db_order.mr_number,
        source=db_order.source,
        status=db_order.status,
        notes=db_order.notes,
        total_amount=db_order.total_amount,
        created_by=db_order.created_by,
        created_at=db_order.created_at,
        updated_at=db_order.updated_at,
        approved_by=db_order.approved_by,
        approved_at=db_order.approved_at,
        items=item_responses
    )

@app.post("/api/misc-receives/{order_id}/approve", response_model=MiscReceiveResponse)
async def approve_misc_receive(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(MiscReceiveOrder).filter(MiscReceiveOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Misc Receive order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Misc Receive order already approved")
        
        items = db.query(MiscReceiveItem).filter(MiscReceiveItem.misc_receive_order_id == order_id).all()
        
        user_name = current_user.full_name if current_user else "System"
        # created_by must be a valid profile ID (ForeignKey constraint)
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            product.stock_quantity += item.quantity
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="misc_receive",
                quantity=item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.mr_number,
                notes=f"Misc Receive {db_order.mr_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        db_order.status = "approved"
        db_order.approved_by = user_id  # Must be profile ID due to foreign key constraint
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(MiscReceiveItemResponse(
                id=item.id,
                misc_receive_order_id=item.misc_receive_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return MiscReceiveResponse(
            id=db_order.id,
            mr_number=db_order.mr_number,
            source=db_order.source,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving misc receive: {error_msg}"
        )

# Transfer Out API Endpoints
@app.get("/api/transfer-outs/next-to-number")
async def get_next_to_number(db: Session = Depends(get_db)):
    """Get the next Transfer Out number that will be assigned"""
    to_number = generate_to_number(db)
    return {"to_number": to_number}

@app.post("/api/transfer-outs", response_model=TransferOutResponse)
async def create_transfer_out(order: TransferOutCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        to_number = generate_to_number(db)
        total_amount = sum(int(item.quantity) * float(item.unit_price) for item in order.items if item.quantity and item.unit_price)
        
        user_name = current_user.full_name if current_user else "System"
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = TransferOutOrder(
            id=str(uuid.uuid4()),
            to_number=to_number,
            to_store=order.to_store,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            quantity = int(item.quantity) if item.quantity else 0
            unit_price = float(item.unit_price) if item.unit_price else 0.0
            total_price = quantity * unit_price
            
            if quantity <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
            
            db_item = TransferOutItem(
                id=str(uuid.uuid4()),
                transfer_out_order_id=db_order.id,
                product_id=item.product_id,
                quantity=quantity,
                unit_price=unit_price,
                total_price=total_price
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(TransferOutItem).filter(TransferOutItem.transfer_out_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(TransferOutItemResponse(
                id=item.id,
                transfer_out_order_id=item.transfer_out_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return TransferOutResponse(
            id=db_order.id,
            to_number=db_order.to_number,
            to_store=db_order.to_store,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating transfer out: {error_msg}"
        )

@app.get("/api/transfer-outs", response_model=List[TransferOutResponse])
async def get_transfer_outs(db: Session = Depends(get_db)):
    orders = db.query(TransferOutOrder).order_by(TransferOutOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(TransferOutItem).filter(TransferOutItem.transfer_out_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(TransferOutItemResponse(
                id=item.id,
                transfer_out_order_id=item.transfer_out_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(TransferOutResponse(
            id=order.id,
            to_number=order.to_number,
            to_store=order.to_store,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/transfer-outs/{order_id}", response_model=TransferOutResponse)
async def get_transfer_out(order_id: str, db: Session = Depends(get_db)):
    order = db.query(TransferOutOrder).filter(TransferOutOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Transfer Out order not found")
    
    items = db.query(TransferOutItem).filter(TransferOutItem.transfer_out_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(TransferOutItemResponse(
            id=item.id,
            transfer_out_order_id=item.transfer_out_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return TransferOutResponse(
        id=order.id,
        to_number=order.to_number,
        to_store=order.to_store,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.post("/api/transfer-outs/{order_id}/approve", response_model=TransferOutResponse)
async def approve_transfer_out(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(TransferOutOrder).filter(TransferOutOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Transfer Out order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Transfer Out order already approved")
        
        items = db.query(TransferOutItem).filter(TransferOutItem.transfer_out_order_id == order_id).all()
        
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            # Check store-specific stock
            store_stock = get_store_stock_quantity(db, item.product_id, db_order.store_id)
            if store_stock < item.quantity:
                store_name = get_store_name(db, db_order.store_id)
                raise HTTPException(
                    status_code=400, 
                    detail=f"Stock is not available for this store. Product '{product.name}' has only {store_stock} units available in {store_name}, but {item.quantity} units are required."
                )
            
            # Update global stock (for backward compatibility)
            product.stock_quantity -= item.quantity
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="transfer_out",
                quantity=-item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.to_number,
                notes=f"Transfer Out to {db_order.to_store} - {db_order.to_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        
        db_order.status = "approved"
        db_order.approved_by = user_id
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(TransferOutItemResponse(
                id=item.id,
                transfer_out_order_id=item.transfer_out_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return TransferOutResponse(
            id=db_order.id,
            to_number=db_order.to_number,
            to_store=db_order.to_store,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving transfer out: {error_msg}"
        )

# Misc Issue API Endpoints
@app.get("/api/misc-issues/next-mi-number")
async def get_next_mi_number(db: Session = Depends(get_db)):
    """Get the next Misc Issue number that will be assigned"""
    mi_number = generate_mi_number(db)
    return {"mi_number": mi_number}

@app.post("/api/misc-issues", response_model=MiscIssueResponse)
async def create_misc_issue(order: MiscIssueCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        mi_number = generate_mi_number(db)
        total_amount = sum(int(item.quantity) * float(item.unit_price) for item in order.items if item.quantity and item.unit_price)
        
        user_name = current_user.full_name if current_user else "System"
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = MiscIssueOrder(
            id=str(uuid.uuid4()),
            mi_number=mi_number,
            issue_type=order.issue_type,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            quantity = int(item.quantity) if item.quantity else 0
            unit_price = float(item.unit_price) if item.unit_price else 0.0
            total_price = quantity * unit_price
            
            if quantity <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
            
            db_item = MiscIssueItem(
                id=str(uuid.uuid4()),
                misc_issue_order_id=db_order.id,
                product_id=item.product_id,
                quantity=quantity,
                unit_price=unit_price,
                total_price=total_price,
                issue_type=item.issue_type,
                notes=item.notes
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(MiscIssueItem).filter(MiscIssueItem.misc_issue_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(MiscIssueItemResponse(
                id=item.id,
                misc_issue_order_id=item.misc_issue_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                issue_type=item.issue_type,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return MiscIssueResponse(
            id=db_order.id,
            mi_number=db_order.mi_number,
            issue_type=db_order.issue_type,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating misc issue: {error_msg}"
        )

@app.get("/api/misc-issues", response_model=List[MiscIssueResponse])
async def get_misc_issues(db: Session = Depends(get_db)):
    orders = db.query(MiscIssueOrder).order_by(MiscIssueOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(MiscIssueItem).filter(MiscIssueItem.misc_issue_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(MiscIssueItemResponse(
                id=item.id,
                misc_issue_order_id=item.misc_issue_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                issue_type=item.issue_type,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(MiscIssueResponse(
            id=order.id,
            mi_number=order.mi_number,
            issue_type=order.issue_type,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/misc-issues/{order_id}", response_model=MiscIssueResponse)
async def get_misc_issue(order_id: str, db: Session = Depends(get_db)):
    order = db.query(MiscIssueOrder).filter(MiscIssueOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Misc Issue order not found")
    
    items = db.query(MiscIssueItem).filter(MiscIssueItem.misc_issue_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(MiscIssueItemResponse(
            id=item.id,
            misc_issue_order_id=item.misc_issue_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            issue_type=item.issue_type,
            notes=item.notes,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return MiscIssueResponse(
        id=order.id,
        mi_number=order.mi_number,
        issue_type=order.issue_type,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.post("/api/misc-issues/{order_id}/approve", response_model=MiscIssueResponse)
async def approve_misc_issue(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(MiscIssueOrder).filter(MiscIssueOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Misc Issue order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Misc Issue order already approved")
        
        items = db.query(MiscIssueItem).filter(MiscIssueItem.misc_issue_order_id == order_id).all()
        
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            # Check store-specific stock
            store_stock = get_store_stock_quantity(db, item.product_id, db_order.store_id)
            if store_stock < item.quantity:
                store_name = get_store_name(db, db_order.store_id)
                raise HTTPException(
                    status_code=400, 
                    detail=f"Stock is not available for this store. Product '{product.name}' has only {store_stock} units available in {store_name}, but {item.quantity} units are required."
                )
            
            # Update global stock (for backward compatibility)
            product.stock_quantity -= item.quantity
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="misc_issue",
                quantity=-item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.mi_number,
                notes=f"Misc Issue {db_order.mi_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        
        db_order.status = "approved"
        db_order.approved_by = user_id
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(MiscIssueItemResponse(
                id=item.id,
                misc_issue_order_id=item.misc_issue_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                issue_type=item.issue_type,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return MiscIssueResponse(
            id=db_order.id,
            mi_number=db_order.mi_number,
            issue_type=db_order.issue_type,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving misc issue: {error_msg}"
        )

# Production Out API Endpoints
@app.get("/api/production-outs/next-po-number")
async def get_next_production_out_number(db: Session = Depends(get_db)):
    """Get the next Production Out number that will be assigned"""
    po_number = generate_production_out_number(db)
    return {"po_number": po_number}

@app.post("/api/production-outs", response_model=ProductionOutResponse)
async def create_production_out(order: ProductionOutCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        po_number = generate_production_out_number(db)
        total_amount = sum(int(item.quantity) * float(item.unit_price) for item in order.items if item.quantity and item.unit_price)
        
        user_name = current_user.full_name if current_user else "System"
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = ProductionOutOrder(
            id=str(uuid.uuid4()),
            po_number=po_number,
            production_order=order.production_order,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            quantity = int(item.quantity) if item.quantity else 0
            unit_price = float(item.unit_price) if item.unit_price else 0.0
            total_price = quantity * unit_price
            
            if quantity <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
            
            db_item = ProductionOutItem(
                id=str(uuid.uuid4()),
                production_out_order_id=db_order.id,
                product_id=item.product_id,
                quantity=quantity,
                unit_price=unit_price,
                total_price=total_price,
                production_order=item.production_order,
                notes=item.notes
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(ProductionOutItem).filter(ProductionOutItem.production_out_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(ProductionOutItemResponse(
                id=item.id,
                production_out_order_id=item.production_out_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                production_order=item.production_order,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return ProductionOutResponse(
            id=db_order.id,
            po_number=db_order.po_number,
            production_order=db_order.production_order,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating production out: {error_msg}"
        )

@app.get("/api/production-outs", response_model=List[ProductionOutResponse])
async def get_production_outs(db: Session = Depends(get_db)):
    orders = db.query(ProductionOutOrder).order_by(ProductionOutOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(ProductionOutItem).filter(ProductionOutItem.production_out_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(ProductionOutItemResponse(
                id=item.id,
                production_out_order_id=item.production_out_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                production_order=item.production_order,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(ProductionOutResponse(
            id=order.id,
            po_number=order.po_number,
            production_order=order.production_order,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/production-outs/{order_id}", response_model=ProductionOutResponse)
async def get_production_out(order_id: str, db: Session = Depends(get_db)):
    order = db.query(ProductionOutOrder).filter(ProductionOutOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Production Out order not found")
    
    items = db.query(ProductionOutItem).filter(ProductionOutItem.production_out_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(ProductionOutItemResponse(
            id=item.id,
            production_out_order_id=item.production_out_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            production_order=item.production_order,
            notes=item.notes,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return ProductionOutResponse(
        id=order.id,
        po_number=order.po_number,
        production_order=order.production_order,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.post("/api/production-outs/{order_id}/approve", response_model=ProductionOutResponse)
async def approve_production_out(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(ProductionOutOrder).filter(ProductionOutOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Production Out order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Production Out order already approved")
        
        items = db.query(ProductionOutItem).filter(ProductionOutItem.production_out_order_id == order_id).all()
        
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            # Check store-specific stock
            store_stock = get_store_stock_quantity(db, item.product_id, db_order.store_id)
            if store_stock < item.quantity:
                store_name = get_store_name(db, db_order.store_id)
                raise HTTPException(
                    status_code=400, 
                    detail=f"Stock is not available for this store. Product '{product.name}' has only {store_stock} units available in {store_name}, but {item.quantity} units are required."
                )
            
            # Update global stock (for backward compatibility)
            product.stock_quantity -= item.quantity
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="production_out",
                quantity=-item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.po_number,
                notes=f"Production Out {db_order.po_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        
        db_order.status = "approved"
        db_order.approved_by = user_id
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(ProductionOutItemResponse(
                id=item.id,
                production_out_order_id=item.production_out_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                production_order=item.production_order,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return ProductionOutResponse(
            id=db_order.id,
            po_number=db_order.po_number,
            production_order=db_order.production_order,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving production out: {error_msg}"
        )

# Purchase Return API Endpoints
@app.get("/api/purchase-returns/next-pr-number")
async def get_next_pr_number(db: Session = Depends(get_db)):
    """Get the next Purchase Return number that will be assigned"""
    pr_number = generate_pr_number(db)
    return {"pr_number": pr_number}

@app.post("/api/purchase-returns", response_model=PurchaseReturnResponse)
async def create_purchase_return(order: PurchaseReturnCreate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        pr_number = generate_pr_number(db)
        total_amount = sum(int(item.quantity) * float(item.unit_price) for item in order.items if item.quantity and item.unit_price)
        
        user_name = current_user.full_name if current_user else "System"
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        db_order = PurchaseReturnOrder(
            id=str(uuid.uuid4()),
            pr_number=pr_number,
            supplier_id=order.supplier_id,
            status="pending",
            notes=order.notes,
            total_amount=total_amount,
            store_id=order.store_id,
            created_by=user_id,
            entry_by=user_name,
            entry_at=datetime.utcnow()
        )
        db.add(db_order)
        db.flush()
        
        for item in order.items:
            quantity = int(item.quantity) if item.quantity else 0
            unit_price = float(item.unit_price) if item.unit_price else 0.0
            total_price = quantity * unit_price
            
            if quantity <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than zero")
            
            db_item = PurchaseReturnItem(
                id=str(uuid.uuid4()),
                purchase_return_order_id=db_order.id,
                product_id=item.product_id,
                quantity=quantity,
                unit_price=unit_price,
                total_price=total_price,
                reason=item.reason,
                notes=item.notes
            )
            db.add(db_item)
        
        db.commit()
        db.refresh(db_order)
        
        items = db.query(PurchaseReturnItem).filter(PurchaseReturnItem.purchase_return_order_id == db_order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(PurchaseReturnItemResponse(
                id=item.id,
                purchase_return_order_id=item.purchase_return_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return PurchaseReturnResponse(
            id=db_order.id,
            pr_number=db_order.pr_number,
            supplier_id=db_order.supplier_id,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error creating purchase return: {error_msg}"
        )

@app.get("/api/purchase-returns", response_model=List[PurchaseReturnResponse])
async def get_purchase_returns(db: Session = Depends(get_db)):
    orders = db.query(PurchaseReturnOrder).order_by(PurchaseReturnOrder.created_at.desc()).all()
    result = []
    for order in orders:
        items = db.query(PurchaseReturnItem).filter(PurchaseReturnItem.purchase_return_order_id == order.id).all()
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(PurchaseReturnItemResponse(
                id=item.id,
                purchase_return_order_id=item.purchase_return_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        result.append(PurchaseReturnResponse(
            id=order.id,
            pr_number=order.pr_number,
            supplier_id=order.supplier_id,
            status=order.status,
            notes=order.notes,
            total_amount=order.total_amount,
            created_by=order.created_by,
            created_at=order.created_at,
            updated_at=order.updated_at,
            approved_by=order.approved_by,
            approved_at=order.approved_at,
            items=item_responses
        ))
    return result

@app.get("/api/purchase-returns/{order_id}", response_model=PurchaseReturnResponse)
async def get_purchase_return(order_id: str, db: Session = Depends(get_db)):
    order = db.query(PurchaseReturnOrder).filter(PurchaseReturnOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Purchase Return order not found")
    
    items = db.query(PurchaseReturnItem).filter(PurchaseReturnItem.purchase_return_order_id == order.id).all()
    item_responses = []
    for item in items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        item_responses.append(PurchaseReturnItemResponse(
            id=item.id,
            purchase_return_order_id=item.purchase_return_order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
            total_price=item.total_price,
            reason=item.reason,
            notes=item.notes,
            created_at=item.created_at,
            product_name=product.name if product else None,
            product_sku=product.sku if product else None
        ))
    
    return PurchaseReturnResponse(
        id=order.id,
        pr_number=order.pr_number,
        supplier_id=order.supplier_id,
        status=order.status,
        notes=order.notes,
        total_amount=order.total_amount,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        approved_by=order.approved_by,
        approved_at=order.approved_at,
        items=item_responses
    )

@app.post("/api/purchase-returns/{order_id}/approve", response_model=PurchaseReturnResponse)
async def approve_purchase_return(order_id: str, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    try:
        db_order = db.query(PurchaseReturnOrder).filter(PurchaseReturnOrder.id == order_id).first()
        if not db_order:
            raise HTTPException(status_code=404, detail="Purchase Return order not found")
        
        if db_order.status == "approved":
            raise HTTPException(status_code=400, detail="Purchase Return order already approved")
        
        items = db.query(PurchaseReturnItem).filter(PurchaseReturnItem.purchase_return_order_id == order_id).all()
        
        user_id = current_user.id if current_user else None
        if not user_id:
            raise HTTPException(status_code=401, detail="User authentication required")
        
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=404, detail=f"Product {item.product_id} not found")
            
            # Check store-specific stock
            store_stock = get_store_stock_quantity(db, item.product_id, db_order.store_id)
            if store_stock < item.quantity:
                store_name = get_store_name(db, db_order.store_id)
                raise HTTPException(
                    status_code=400, 
                    detail=f"Stock is not available for this store. Product '{product.name}' has only {store_stock} units available in {store_name}, but {item.quantity} units are required."
                )
            
            # Update global stock (for backward compatibility)
            product.stock_quantity -= item.quantity
            
            transaction = StockTransaction(
                id=str(uuid.uuid4()),
                product_id=item.product_id,
                transaction_type="purchase_return",
                quantity=-item.quantity,
                unit_price=item.unit_price,
                reference_id=db_order.pr_number,
                notes=f"Purchase Return {db_order.pr_number}",
                store_id=db_order.store_id,
                created_by=user_id
            )
            db.add(transaction)
        
        db_order.status = "approved"
        db_order.approved_by = user_id
        db_order.approved_at = datetime.utcnow()
        db_order.updated_at = datetime.utcnow()
        
        db.commit()
        db.refresh(db_order)
        
        item_responses = []
        for item in items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            item_responses.append(PurchaseReturnItemResponse(
                id=item.id,
                purchase_return_order_id=item.purchase_return_order_id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                total_price=item.total_price,
                reason=item.reason,
                notes=item.notes,
                created_at=item.created_at,
                product_name=product.name if product else None,
                product_sku=product.sku if product else None
            ))
        
        return PurchaseReturnResponse(
            id=db_order.id,
            pr_number=db_order.pr_number,
            supplier_id=db_order.supplier_id,
            status=db_order.status,
            notes=db_order.notes,
            total_amount=db_order.total_amount,
            created_by=db_order.created_by,
            created_at=db_order.created_at,
            updated_at=db_order.updated_at,
            approved_by=db_order.approved_by,
            approved_at=db_order.approved_at,
            items=item_responses
        )
    except IntegrityError as e:
        db.rollback()
        error_msg = str(e.orig) if hasattr(e, 'orig') else str(e)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint error: {error_msg}. Please check that all foreign key references are valid."
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        error_msg = str(e)
        raise HTTPException(
            status_code=500,
            detail=f"Error approving purchase return: {error_msg}"
        )

@app.get("/api/accounts/customers", response_model=List[CustomerAccountSummaryResponse])
async def get_customer_accounts(db: Session = Depends(get_db)):
    accounts = (
        db.query(CustomerAccount, Customer)
        .outerjoin(Customer, CustomerAccount.customer_id == Customer.id)
        .order_by(CustomerAccount.balance.desc())
        .all()
    )
    return [build_customer_account_summary(account, customer) for account, customer in accounts]

@app.get("/api/accounts/customers/{customer_id}/ledger", response_model=CustomerLedgerResponse)
async def get_customer_ledger(customer_id: str, db: Session = Depends(get_db)):
    account = db.query(CustomerAccount).filter(CustomerAccount.customer_id == customer_id).first()
    if not account:
        raise HTTPException(status_code=404, detail="Customer account not found")

    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    transactions = (
        db.query(CustomerAccountTransaction)
        .filter(CustomerAccountTransaction.customer_id == customer_id)
        .order_by(CustomerAccountTransaction.created_at.desc())
        .all()
    )

    transaction_responses = [
        CustomerAccountTransactionResponse(
            id=transaction.id,
            customer_id=transaction.customer_id,
            sale_id=transaction.sale_id,
            transaction_type=transaction.transaction_type,
            amount=transaction.amount,
            balance_after=transaction.balance_after,
            reference_id=transaction.reference_id,
            description=transaction.description,
            created_at=transaction.created_at
        )
        for transaction in transactions
    ]

    return CustomerLedgerResponse(
        customer=build_customer_account_summary(account, customer),
        transactions=transaction_responses
    )

@app.post("/api/accounts/customer-payments", response_model=CustomerAccountTransactionResponse)
async def record_customer_payment(
    payment: CustomerPaymentCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    if payment.amount <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be greater than zero")

    ensure_customer_account(db, payment.customer_id)
    transaction = record_customer_transaction(
        db,
        customer_id=payment.customer_id,
        transaction_type="payment",
        amount=-abs(payment.amount),
        reference_id=payment.reference_id,
        description=payment.notes or f"Payment recorded by {current_user.full_name if current_user else 'system'}",
        sale_id=payment.sale_id
    )

    if transaction is None:
        raise HTTPException(status_code=500, detail="Unable to record payment transaction")

    db.commit()
    db.refresh(transaction)
    return transaction

@app.post("/api/accounts/supplier-payments", response_model=AccountTransactionResponse)
async def record_supplier_payment(
    payment: SupplierPaymentCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Record a supplier payment and update purchase order if linked"""
    if payment.amount <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be greater than zero")
    
    supplier = db.query(Supplier).filter(Supplier.id == payment.supplier_id).first()
    if not supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    
    # If linked to a purchase order, update it
    purchase_order = None
    if payment.purchase_order_id and payment.purchase_order_id.strip():
        purchase_order = db.query(PurchaseOrder).filter(PurchaseOrder.id == payment.purchase_order_id.strip()).first()
        if not purchase_order:
            raise HTTPException(status_code=404, detail="Purchase order not found")
        if purchase_order.supplier_id != payment.supplier_id:
            raise HTTPException(status_code=400, detail="Purchase order does not belong to this supplier")
        
        # Apply payment to purchase order
        due_amount = purchase_order.amount_due or 0
        amount_to_apply = min(payment.amount, due_amount)
        
        purchase_order.amount_paid = (purchase_order.amount_paid or 0) + amount_to_apply
        purchase_order.amount_due = max(0, (purchase_order.amount_due or 0) - amount_to_apply)
    
    # Record account transaction (negative amount for supplier payment - cash going out)
    transaction = create_account_transaction(
        db=db,
        description=payment.notes or f"Payment to {supplier.name}",
        transaction_type="PURCHASE_PAYMENT",
        amount=-abs(payment.amount),  # Negative because it's cash out
        reference_id=payment.purchase_order_id or payment.reference_id,
        reference_type="purchase_order" if payment.purchase_order_id else "supplier_payment",
        supplier_id=payment.supplier_id,
        created_by=current_user.id if current_user else None
    )
    
    db.commit()
    db.refresh(transaction)
    
    return AccountTransactionResponse(
        id=transaction.id,
        date=transaction.date,
        description=transaction.description,
        transaction_type=transaction.transaction_type,
        amount=transaction.amount,
        balance_after=transaction.balance_after,
        reference_id=transaction.reference_id,
        reference_type=transaction.reference_type,
        supplier_id=transaction.supplier_id,
        created_at=transaction.created_at
    )

@app.get("/api/accounts/suppliers", response_model=List[SupplierAccountSummaryResponse])
async def get_supplier_accounts(db: Session = Depends(get_db)):
    """Get supplier account summaries (calculated from purchase orders and payments)"""
    suppliers = db.query(Supplier).all()
    summaries = []
    
    for supplier in suppliers:
        # Get all purchase orders for this supplier
        purchase_orders = db.query(PurchaseOrder).filter(
            PurchaseOrder.supplier_id == supplier.id,
            PurchaseOrder.record_status == "active"
        ).all()
        
        # Calculate totals
        total_purchases = sum(po.total_amount or 0 for po in purchase_orders)
        total_due = sum(po.amount_due or 0 for po in purchase_orders)
        
        # Get total payments from account transactions
        payments = db.query(AccountTransaction).filter(
            AccountTransaction.supplier_id == supplier.id,
            AccountTransaction.transaction_type == "PURCHASE_PAYMENT"
        ).all()
        total_payments = sum(abs(t.amount) for t in payments if t.amount < 0)
        
        # Get last transaction date
        last_transaction = db.query(AccountTransaction).filter(
            AccountTransaction.supplier_id == supplier.id
        ).order_by(AccountTransaction.created_at.desc()).first()
        
        last_transaction_at = None
        if last_transaction:
            last_transaction_at = last_transaction.created_at
        elif purchase_orders:
            # Use latest purchase order date if no transactions
            latest_po = max(purchase_orders, key=lambda po: po.created_at)
            last_transaction_at = latest_po.created_at
        
        summaries.append(SupplierAccountSummaryResponse(
            supplier_id=supplier.id,
            supplier_name=supplier.name,
            supplier_phone=supplier.phone,
            supplier_email=supplier.email,
            balance=total_due,  # Positive balance = we owe them
            total_purchases=total_purchases,
            total_payments=total_payments,
            last_transaction_at=last_transaction_at
        ))
    
    # Sort by balance (highest due first)
    summaries.sort(key=lambda s: s.balance, reverse=True)
    return summaries

@app.get("/api/accounts/suppliers/{supplier_id}/ledger", response_model=List[AccountTransactionResponse])
async def get_supplier_ledger(supplier_id: str, db: Session = Depends(get_db)):
    """Get supplier ledger (all transactions for a supplier)"""
    supplier = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    
    # Get all purchase orders
    purchase_orders = db.query(PurchaseOrder).filter(
        PurchaseOrder.supplier_id == supplier_id,
        PurchaseOrder.record_status == "active"
    ).order_by(PurchaseOrder.created_at.desc()).all()
    
    # Get all account transactions
    transactions = db.query(AccountTransaction).filter(
        AccountTransaction.supplier_id == supplier_id
    ).order_by(AccountTransaction.created_at.desc()).all()
    
    # Build transaction list combining purchase orders and payments
    ledger_entries = []
    
    # Add purchase order entries
    for po in purchase_orders:
        if po.total_amount > 0:
            ledger_entries.append(AccountTransactionResponse(
                id=f"po_{po.id}",
                date=po.created_at,
                description=f"Purchase Order: {po.po_number}",
                transaction_type="PURCHASE",
                amount=po.total_amount,  # Positive = we owe
                balance_after=0,  # Will calculate if needed
                reference_id=po.id,
                reference_type="purchase_order",
                supplier_id=supplier_id,
                created_at=po.created_at
            ))
    
    # Add payment transactions
    for transaction in transactions:
        ledger_entries.append(AccountTransactionResponse(
            id=transaction.id,
            date=transaction.date,
            description=transaction.description,
            transaction_type=transaction.transaction_type,
            amount=transaction.amount,
            balance_after=transaction.balance_after,
            reference_id=transaction.reference_id,
            reference_type=transaction.reference_type,
            supplier_id=supplier_id,
            created_at=transaction.created_at
        ))
    
    # Sort by date (newest first)
    ledger_entries.sort(key=lambda e: e.created_at, reverse=True)
    return ledger_entries

# Comprehensive Accounts Module Endpoints
@app.post("/api/accounts/initial-capital", response_model=InitialCapitalResponse)
async def set_initial_capital(
    capital: InitialCapitalCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Set or update initial capital (only one record should exist, update if exists)"""
    existing = db.query(InitialCapital).order_by(InitialCapital.created_at.desc()).first()
    
    if existing:
        existing.amount = capital.amount
        existing.description = capital.description
        existing.set_by = current_user.id
        existing.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(existing)
        return existing
    else:
        initial_capital = InitialCapital(
            id=str(uuid.uuid4()),
            amount=capital.amount,
            description=capital.description,
            set_by=current_user.id,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        db.add(initial_capital)
        
        # Create initial transaction - created_by must be user ID (foreign key constraint)
        if not current_user:
            raise HTTPException(status_code=401, detail="User authentication required")
        user_id = current_user.id
        if not user_id:
            raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
        
        create_account_transaction(
            db=db,
            description=capital.description or f"Initial capital set by {current_user.full_name}",
            transaction_type="CAPITAL_IN",
            amount=capital.amount,
            created_by=user_id  # Use user ID for foreign key constraint
        )
        
        db.commit()
        db.refresh(initial_capital)
        return initial_capital

@app.get("/api/accounts/initial-capital", response_model=InitialCapitalResponse)
async def get_initial_capital(db: Session = Depends(get_db)):
    """Get current initial capital setting"""
    capital = db.query(InitialCapital).order_by(InitialCapital.created_at.desc()).first()
    if not capital:
        raise HTTPException(status_code=404, detail="Initial capital not set")
    return capital

@app.get("/api/accounts/summary", response_model=AccountsSummaryResponse)
async def get_accounts_summary(
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """Get accounts summary for a period (or all-time if no dates provided)"""
    start_dt, end_dt = parse_date_range(from_date, to_date)
    
    # Get initial capital
    initial_capital = db.query(InitialCapital).order_by(InitialCapital.created_at.desc()).first()
    initial_cap = initial_capital.amount if initial_capital else 0.0
    
    # Build query for transactions
    transaction_query = db.query(AccountTransaction)
    if start_dt:
        transaction_query = transaction_query.filter(AccountTransaction.date >= start_dt)
    if end_dt:
        transaction_query = transaction_query.filter(AccountTransaction.date <= end_dt)
    
    transactions = transaction_query.all()
    
    # Calculate totals
    total_income = sum(t.amount for t in transactions if t.amount > 0)
    total_expenses = abs(sum(t.amount for t in transactions if t.amount < 0))
    
    # Get sales and purchases in period
    sale_query = db.query(Sale)
    purchase_query = db.query(PurchaseOrder)
    if start_dt:
        sale_query = sale_query.filter(Sale.created_at >= start_dt)
        purchase_query = purchase_query.filter(PurchaseOrder.created_at >= start_dt)
    if end_dt:
        sale_query = sale_query.filter(Sale.created_at <= end_dt)
        purchase_query = purchase_query.filter(PurchaseOrder.created_at <= end_dt)
    
    sales = sale_query.all()
    purchases = purchase_query.all()
    
    total_sales = sum(s.net_amount or 0 for s in sales)
    total_purchases = sum(p.total_amount or 0 for p in purchases)
    total_customer_payments = sum(
        t.amount for t in transactions 
        if t.transaction_type == "CUSTOMER_PAYMENT" and t.amount > 0
    )
    
    # Accounts receivable (customer dues)
    total_accounts_receivable = sum(s.amount_due or 0 for s in db.query(Sale).filter(Sale.amount_due > 0).all())
    
    # Accounts payable (supplier credits - if we track this)
    total_accounts_payable = 0.0  # TODO: Implement if tracking supplier credits
    
    # Current balance
    current_balance = get_current_cash_balance(db)
    
    # Profit/Loss (simplified: sales revenue - purchases - expenses)
    profit_loss = total_sales - total_purchases - total_expenses
    
    return AccountsSummaryResponse(
        current_balance=current_balance,
        initial_capital=initial_cap,
        total_income=total_income,
        total_expenses=total_expenses,
        total_sales=total_sales,
        total_purchases=total_purchases,
        total_customer_payments=total_customer_payments,
        total_accounts_receivable=total_accounts_receivable,
        total_accounts_payable=total_accounts_payable,
        profit_loss=profit_loss,
        period_start=start_dt,
        period_end=end_dt
    )

@app.get("/api/accounts/transactions", response_model=List[AccountTransactionResponse])
async def get_account_transactions(
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    transaction_type: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db)
):
    """Get account transactions (ledger view) with optional filters"""
    start_dt, end_dt = parse_date_range(from_date, to_date)
    
    query = db.query(AccountTransaction)
    
    if start_dt:
        query = query.filter(AccountTransaction.date >= start_dt)
    if end_dt:
        query = query.filter(AccountTransaction.date <= end_dt)
    if transaction_type:
        query = query.filter(AccountTransaction.transaction_type == transaction_type)
    
    transactions = query.order_by(AccountTransaction.date.desc(), AccountTransaction.created_at.desc()).offset(offset).limit(limit).all()
    return transactions

@app.post("/api/accounts/payments", response_model=PaymentResponse)
async def record_payment(
    payment: PaymentCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Record a customer payment with automatic invoice allocation"""
    if payment.amount <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be greater than zero")
    
    customer = db.query(Customer).filter(Customer.id == payment.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    
    # Create payment record - created_by must be user ID (foreign key constraint)
    if not current_user:
        raise HTTPException(status_code=401, detail="User authentication required")
    user_id = current_user.id
    if not user_id:
        raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
    
    db_payment = Payment(
        id=str(uuid.uuid4()),
        customer_id=payment.customer_id,
        amount=payment.amount,
        payment_date=payment.payment_date or datetime.utcnow(),
        payment_method=payment.payment_method,
        description=payment.description,
        reference_number=payment.reference_number,
        created_by=user_id,  # Use user ID for foreign key constraint
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow()
    )
    db.add(db_payment)
    db.flush()
    
    # Allocate payment to invoices
    allocations = allocate_payment_to_invoices(
        db=db,
        payment_id=db_payment.id,
        customer_id=payment.customer_id,
        payment_amount=payment.amount,
        invoice_ids=payment.invoice_ids
    )
    
    # Create account transaction (cash in) - created_by must be user ID (foreign key constraint)
    create_account_transaction(
        db=db,
        description=payment.description or f"Payment received from {customer.name}",
        transaction_type="CUSTOMER_PAYMENT",
        amount=payment.amount,
        reference_id=db_payment.id,
        reference_type="payment",
        customer_id=payment.customer_id,
        created_by=user_id,  # Use user ID for foreign key constraint
        transaction_date=payment.payment_date
    )
    
    # Update customer account
    record_customer_transaction(
        db=db,
        customer_id=payment.customer_id,
        transaction_type="payment",
        amount=-payment.amount,
        reference_id=db_payment.id,
        description=f"Payment of {payment.amount}",
        sale_id=None
    )
    
    db.commit()
    db.refresh(db_payment)
    
    # Build response with allocations
    allocation_data = [
        {
            "invoice_id": alloc.sale_id,
            "amount_applied": alloc.amount_applied
        }
        for alloc in allocations
    ]
    
    return PaymentResponse(
        id=db_payment.id,
        customer_id=db_payment.customer_id,
        amount=db_payment.amount,
        payment_date=db_payment.payment_date,
        payment_method=db_payment.payment_method,
        description=db_payment.description,
        reference_number=db_payment.reference_number,
        created_by=db_payment.created_by,
        created_at=db_payment.created_at,
        updated_at=db_payment.updated_at,
        allocations=allocation_data
    )

@app.post("/api/accounts/expenses", response_model=ExpenseResponse)
async def record_expense(
    expense: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Record an expense (cash outflow)"""
    if expense.amount <= 0:
        raise HTTPException(status_code=400, detail="Expense amount must be greater than zero")
    
    # Create account transaction (cash out) - created_by must be user ID (foreign key constraint)
    if not current_user:
        raise HTTPException(status_code=401, detail="User authentication required")
    user_id = current_user.id
    if not user_id:
        raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
    
    transaction = create_account_transaction(
        db=db,
        description=expense.description,
        transaction_type="EXPENSE",
        amount=-expense.amount,  # Negative for cash out
        reference_type="expense",
        created_by=user_id,  # Use user ID for foreign key constraint
        transaction_date=expense.date
    )
    
    db.commit()
    db.refresh(transaction)
    
    return ExpenseResponse(
        id=transaction.id,
        amount=expense.amount,
        description=expense.description,
        category=expense.category,
        date=expense.date or transaction.date,
        created_by=current_user.full_name if current_user else "System",
        created_at=transaction.created_at
    )

@app.post("/api/accounts/cash-adjustments", response_model=AccountTransactionResponse)
async def record_cash_adjustment(
    adjustment: CashAdjustmentCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Record cash deposit (capital_in) or withdrawal (capital_out)"""
    if adjustment.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero")
    
    # created_by must be user ID (foreign key constraint)
    if not current_user:
        raise HTTPException(status_code=401, detail="User authentication required")
    user_id = current_user.id
    if not user_id:
        raise HTTPException(status_code=401, detail="User ID not found. Please log in again.")
    
    transaction_type = "CAPITAL_IN" if adjustment.adjustment_type == "deposit" else "CAPITAL_OUT"
    amount = adjustment.amount if adjustment.adjustment_type == "deposit" else -adjustment.amount
    
    transaction = create_account_transaction(
        db=db,
        description=adjustment.description,
        transaction_type=transaction_type,
        amount=amount,
        reference_type="adjustment",
        created_by=user_id,  # Use user ID for foreign key constraint
        transaction_date=adjustment.date
    )
    
    db.commit()
    db.refresh(transaction)
    return transaction

@app.get("/api/accounts/profit-loss", response_model=ProfitLossResponse)
async def get_profit_loss(
    from_date: str,
    to_date: str,
    db: Session = Depends(get_db)
):
    """Calculate profit/loss for a period"""
    start_dt, end_dt = parse_date_range(from_date, to_date)
    
    if not start_dt or not end_dt:
        raise HTTPException(status_code=400, detail="Both from_date and to_date are required")
    
    # Get sales in period
    sales = db.query(Sale).filter(
        Sale.created_at >= start_dt,
        Sale.created_at <= end_dt
    ).all()
    
    total_revenue = sum(s.net_amount or 0 for s in sales)
    
    # Calculate cost of goods sold
    cost_of_goods_sold = 0.0
    for sale in sales:
        sale_items = db.query(SaleItem).filter(SaleItem.sale_id == sale.id).all()
        for item in sale_items:
            product = db.query(Product).filter(Product.id == item.product_id).first()
            if product:
                cost_of_goods_sold += (product.cost_price or 0) * item.quantity
    
    gross_profit = total_revenue - cost_of_goods_sold
    
    # Get expenses in period
    expenses = db.query(AccountTransaction).filter(
        AccountTransaction.transaction_type == "EXPENSE",
        AccountTransaction.date >= start_dt,
        AccountTransaction.date <= end_dt
    ).all()
    
    total_expenses = abs(sum(e.amount for e in expenses))
    net_profit = gross_profit - total_expenses
    
    # Opening and closing balances
    opening_balance = get_last_transaction_balance(db) if start_dt else 0.0
    # Recalculate for opening balance at start of period
    opening_transactions = db.query(AccountTransaction).filter(
        AccountTransaction.date < start_dt
    ).all()
    initial_capital = db.query(InitialCapital).order_by(InitialCapital.created_at.desc()).first()
    opening_balance = (initial_capital.amount if initial_capital else 0.0) + sum(t.amount for t in opening_transactions)
    
    closing_balance = opening_balance + sum(t.amount for t in db.query(AccountTransaction).filter(
        AccountTransaction.date >= start_dt,
        AccountTransaction.date <= end_dt
    ).all())
    
    return ProfitLossResponse(
        period_start=start_dt,
        period_end=end_dt,
        total_revenue=total_revenue,
        cost_of_goods_sold=cost_of_goods_sold,
        gross_profit=gross_profit,
        total_expenses=total_expenses,
        net_profit=net_profit,
        opening_balance=opening_balance,
        closing_balance=closing_balance
    )

@app.get("/api/accounts/customer-dues", response_model=List[CustomerDueResponse])
async def get_customer_dues(db: Session = Depends(get_db)):
    """Get list of customers with outstanding dues"""
    # Get all customers with unpaid invoices
    customers_with_dues = db.query(
        Customer.id,
        Customer.name,
        Customer.phone,
        func.sum(Sale.amount_due).label('total_due'),
        func.count(Sale.id).label('invoice_count'),
        func.max(Sale.created_at).label('last_sale_date')
    ).join(
        Sale, Customer.id == Sale.customer_id
    ).filter(
        Sale.amount_due > 0
    ).group_by(
        Customer.id, Customer.name, Customer.phone
    ).all()
    
    # Get last payment dates
    result = []
    for cust_id, name, phone, total_due, invoice_count, last_sale_date in customers_with_dues:
        last_payment = db.query(Payment).filter(
            Payment.customer_id == cust_id
        ).order_by(Payment.payment_date.desc()).first()
        
        result.append(CustomerDueResponse(
            customer_id=cust_id,
            customer_name=name,
            customer_phone=phone,
            total_due=float(total_due),
            invoice_count=int(invoice_count),
            last_payment_date=last_payment.payment_date if last_payment else None,
            last_sale_date=last_sale_date
        ))
    
    return sorted(result, key=lambda x: x.total_due, reverse=True)

# Create database tables
@app.on_event("startup")
async def startup_event():
    Base.metadata.create_all(bind=engine)
    # Add audit columns first before other functions try to query them
    ensure_audit_columns()
    ensure_profiles_table_updates()
    ensure_uom_table_exists()
    ensure_sales_table_updates()
    ensure_purchase_order_table_updates()
    
    # Ensure products have store_id (set to Sarkar Pharmacy if missing)
    try:
        with SessionLocal() as db:
            ensure_products_have_store_id(db)
    except Exception as e:
        print(f"Warning: Could not ensure products have store_id: {e}")
    
    # Migrate existing UUID-based user IDs to numeric IDs
    try:
        with SessionLocal() as db:
            migrate_user_ids_to_numeric(db)
    except Exception as e:
        print(f"Warning: Could not migrate user IDs to numeric: {e}")
    
    print("Volt Dealer Suite FastAPI server started")
    print("Database tables created")
    print("API Base URL: http://localhost:8000/api")

# New Stock Management API Endpoints

@app.post("/api/elc-receive-master", response_model=ElcReceiveMasterResponse)
async def create_elc_receive_master(receive: ElcReceiveMasterCreate, db: Session = Depends(get_db)):
    # Generate chalan number
    chalan_no = generate_chalan_number(receive.receive_type, db)
    
    db_receive = ElcReceiveMaster(
        chalan_no=chalan_no,
        category=receive.category,
        supplier_name=receive.supplier_name,
        product_model_number=receive.product_model_number,
        receive_type=receive.receive_type,
        au_entry_by=receive.au_entry_by
    )
    
    db.add(db_receive)
    db.commit()
    db.refresh(db_receive)
    
    return db_receive

@app.post("/api/elc-receive-details", response_model=ElcReceiveDetailsResponse)
async def create_elc_receive_details(detail: ElcReceiveDetailsCreate, db: Session = Depends(get_db)):
    db_detail = ElcReceiveDetails(
        receive_pk_no=detail.receive_pk_no,
        chalan_no=detail.chalan_no,
        item_barcode=detail.item_barcode,
        item_pk_no=detail.item_pk_no,
        item_name=detail.item_name,
        receive_quantity=detail.receive_quantity,
        unit_price=detail.unit_price,
        adj_reason=detail.adj_reason,
        adj_type=detail.adj_type,
        remarks=detail.remarks,
        au_entry_by=detail.au_entry_by
    )
    
    db.add(db_detail)
    db.commit()
    db.refresh(db_detail)
    
    return db_detail

@app.post("/api/elc-issue-master", response_model=ElcIssueMasterResponse)
async def create_elc_issue_master(issue: ElcIssueMasterCreate, db: Session = Depends(get_db)):
    # Generate chalan number
    chalan_no = generate_chalan_number(issue.issue_type, db)
    
    db_issue = ElcIssueMaster(
        chalan_no=chalan_no,
        category=issue.category,
        supplier_name=issue.supplier_name,
        product_model_number=issue.product_model_number,
        issue_type=issue.issue_type,
        au_entry_by=issue.au_entry_by
    )
    
    db.add(db_issue)
    db.commit()
    db.refresh(db_issue)
    
    return db_issue

@app.post("/api/elc-issue-details", response_model=ElcIssueDetailsResponse)
async def create_elc_issue_details(detail: ElcIssueDetailsCreate, db: Session = Depends(get_db)):
    db_detail = ElcIssueDetails(
        issue_pk_no=detail.issue_pk_no,
        chalan_no=detail.chalan_no,
        item_barcode=detail.item_barcode,
        item_pk_no=detail.item_pk_no,
        item_name=detail.item_name,
        issue_quantity=detail.issue_quantity,
        unit_price=detail.unit_price,
        adj_reason=detail.adj_reason,
        adj_type=detail.adj_type,
        remarks=detail.remarks,
        au_entry_by=detail.au_entry_by
    )
    
    db.add(db_detail)
    db.commit()
    db.refresh(db_detail)
    
    return db_detail

@app.get("/api/elc-receive-master", response_model=List[ElcReceiveMasterResponse])
async def get_elc_receive_master(db: Session = Depends(get_db)):
    return db.query(ElcReceiveMaster).all()

@app.get("/api/elc-receive-details", response_model=List[ElcReceiveDetailsResponse])
async def get_elc_receive_details(db: Session = Depends(get_db)):
    return db.query(ElcReceiveDetails).all()

@app.get("/api/elc-issue-master", response_model=List[ElcIssueMasterResponse])
async def get_elc_issue_master(db: Session = Depends(get_db)):
    return db.query(ElcIssueMaster).all()

@app.get("/api/elc-issue-details", response_model=List[ElcIssueDetailsResponse])
async def get_elc_issue_details(db: Session = Depends(get_db)):
    return db.query(ElcIssueDetails).all()

# Comprehensive Stock Management Endpoint
@app.post("/api/stock-management/opening-stock")
async def create_opening_stock(items: List[ElcReceiveDetailsCreate], db: Session = Depends(get_db)):
    """
    Create opening stock with master and details records
    """
    try:
        # Generate chalan number first
        chalan_no = generate_chalan_number("OP", db)
        
        # Create master receive record
        db_master = ElcReceiveMaster(
            chalan_no=chalan_no,
            category=None,
            supplier_name=None,
            product_model_number=None,
            receive_type="OP",
            au_entry_by=1
        )
        
        db.add(db_master)
        db.commit()
        db.refresh(db_master)
        
        # Create detail records
        detail_records = []
        for item in items:
            db_detail = ElcReceiveDetails(
                receive_pk_no=db_master.receive_pk_no,
                chalan_no=chalan_no,
                item_pk_no=item.item_pk_no,
                item_name=item.item_name,
                receive_quantity=item.receive_quantity,
                unit_price=item.unit_price,
                au_entry_by=1
            )
            db.add(db_detail)
            detail_records.append(db_detail)
        
        db.commit()
        
        return {
            "message": "Opening stock created successfully",
            "chalan_no": chalan_no,
            "master_id": db_master.receive_pk_no,
            "details_count": len(detail_records)
        }
        
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error creating opening stock: {str(e)}")

@app.post("/api/stock-management/adjustment")
async def create_stock_adjustment(
    adjustment_type: str,  # "write_on" or "write_off"
    items: List[ElcReceiveDetailsCreate], 
    db: Session = Depends(get_db)
):
    """
    Create stock adjustment with write on/off logic
    """
    try:
        if adjustment_type == "write_on":
            # Generate chalan number first
            chalan_no = generate_chalan_number("ADJ", db)
            
            # Create master receive record for write on
            db_master = ElcReceiveMaster(
                chalan_no=chalan_no,
                receive_type="ADJ",
                au_entry_by=1
            )
            db.add(db_master)
            db.commit()
            db.refresh(db_master)
            
            # Create receive details
            for item in items:
                db_detail = ElcReceiveDetails(
                    receive_pk_no=db_master.receive_pk_no,
                    chalan_no=chalan_no,
                    item_pk_no=item.item_pk_no,
                    item_name=item.item_name,
                    receive_quantity=item.receive_quantity,
                    unit_price=item.unit_price,
                    adj_type="write_on",
                    adj_reason=item.adj_reason,
                    au_entry_by=1
                )
                db.add(db_detail)
            
            db.commit()
            
            return {
                "message": "Stock adjustment (write on) created successfully",
                "chalan_no": chalan_no,
                "type": "write_on"
            }
            
        elif adjustment_type == "write_off":
            # Generate chalan number first
            chalan_no = generate_chalan_number("ADJ", db)
            
            # Create issue master record for write off
            db_master = ElcIssueMaster(
                chalan_no=chalan_no,
                issue_type="ADJ",
                au_entry_by=1
            )
            db.add(db_master)
            db.commit()
            db.refresh(db_master)
            
            # Create issue details
            for item in items:
                db_detail = ElcIssueDetails(
                    issue_pk_no=db_master.issue_pk_no,
                    chalan_no=chalan_no,
                    item_pk_no=item.item_pk_no,
                    item_name=item.item_name,
                    issue_quantity=item.receive_quantity,
                    unit_price=item.unit_price,
                    adj_type="write_off",
                    adj_reason=item.adj_reason,
                    au_entry_by=1
                )
                db.add(db_detail)
            
            db.commit()
            
            return {
                "message": "Stock adjustment (write off) created successfully",
                "chalan_no": chalan_no,
                "type": "write_off"
            }
        
        else:
            raise HTTPException(status_code=400, detail="Invalid adjustment type. Use 'write_on' or 'write_off'")
            
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error creating stock adjustment: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
