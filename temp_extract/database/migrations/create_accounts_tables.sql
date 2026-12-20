-- Migration: Create Accounts Module Tables
-- Run this migration to add the accounts module tables to the database

-- Initial Capital Table
CREATE TABLE IF NOT EXISTS initial_capital (
    id VARCHAR PRIMARY KEY,
    amount FLOAT NOT NULL,
    description TEXT,
    set_by VARCHAR NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (set_by) REFERENCES profiles(id)
);

-- Account Transactions Table (General Ledger)
CREATE TABLE IF NOT EXISTS account_transactions (
    id VARCHAR PRIMARY KEY,
    date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    description TEXT NOT NULL,
    transaction_type VARCHAR NOT NULL,
    amount FLOAT NOT NULL,
    balance_after FLOAT NOT NULL,
    reference_id VARCHAR,
    reference_type VARCHAR,
    customer_id VARCHAR,
    supplier_id VARCHAR,
    created_by VARCHAR,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
    FOREIGN KEY (created_by) REFERENCES profiles(id)
);

-- Payments Table
CREATE TABLE IF NOT EXISTS payments (
    id VARCHAR PRIMARY KEY,
    customer_id VARCHAR NOT NULL,
    amount FLOAT NOT NULL,
    payment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    payment_method VARCHAR NOT NULL,
    description TEXT,
    reference_number VARCHAR,
    created_by VARCHAR,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    FOREIGN KEY (created_by) REFERENCES profiles(id)
);

-- Invoice Payment Allocations Table
CREATE TABLE IF NOT EXISTS invoice_payment_allocations (
    id VARCHAR PRIMARY KEY,
    payment_id VARCHAR NOT NULL,
    sale_id VARCHAR NOT NULL,
    amount_applied FLOAT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
    FOREIGN KEY (sale_id) REFERENCES sales(id)
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_account_transactions_date ON account_transactions(date);
CREATE INDEX IF NOT EXISTS idx_account_transactions_type ON account_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_account_transactions_customer ON account_transactions(customer_id);
CREATE INDEX IF NOT EXISTS idx_account_transactions_supplier ON account_transactions(supplier_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_allocations_payment ON invoice_payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_allocations_sale ON invoice_payment_allocations(sale_id);

