"""
Main API Router
"""
from fastapi import APIRouter
from app.api.v1 import (
    auth,
    sales,
    inventory,
    customers,
    purchasing,
    patients,
    prescriptions,
    stock,
    users,
    accounts,
    ecommerce,
    ecommerce_admin,
    reminders,
    requisitions,
    cash_points,
    supplier_discounts,
    inventory_audits,
    dashboard,
    pharmacy_reports,
    public_tenant,
    tenants,
    billing_and_saas
)

api_router = APIRouter()

# Include route modules
api_router.include_router(public_tenant.router, prefix="/public", tags=["public-tenant"])
api_router.include_router(tenants.router, prefix="/tenants", tags=["tenants"])
api_router.include_router(billing_and_saas.tenant_extra_router, prefix="/tenants", tags=["tenants-plans"])
api_router.include_router(billing_and_saas.billing_router, prefix="/billing", tags=["billing"])
api_router.include_router(billing_and_saas.saas_admin_router, prefix="/saas-admin", tags=["saas-admin"])
api_router.include_router(tenants.roles_router, prefix="/tenant-roles", tags=["tenant-roles"])
api_router.include_router(tenants.notifications_router, prefix="/tenant-notifications", tags=["tenant-notifications"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(sales.router, prefix="/sales", tags=["sales"])
api_router.include_router(inventory.router, prefix="/inventory", tags=["inventory"])
api_router.include_router(customers.router, prefix="/customers", tags=["customers"])
api_router.include_router(purchasing.router, prefix="/purchasing", tags=["purchasing"])
api_router.include_router(patients.router, prefix="/patients", tags=["patients"])
api_router.include_router(prescriptions.router, prefix="/prescriptions", tags=["prescriptions"])
api_router.include_router(stock.router, prefix="/stock", tags=["stock"])
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(accounts.router, prefix="/accounts", tags=["accounts"])
api_router.include_router(ecommerce.router, prefix="/ecommerce", tags=["ecommerce"])
api_router.include_router(ecommerce_admin.router, prefix="/admin/ecommerce", tags=["ecommerce-admin"])
api_router.include_router(reminders.router, prefix="/reminders", tags=["reminders"])
api_router.include_router(requisitions.router, prefix="/requisitions", tags=["requisitions"])

# eGHealth ERP Extensions
api_router.include_router(cash_points.router, prefix="/settings/cash-points", tags=["cash-points"])
api_router.include_router(cash_points.router, prefix="/cash-points", tags=["cash-points-alias"])
api_router.include_router(supplier_discounts.router, prefix="/settings/supplier-discounts", tags=["supplier-discounts"])
api_router.include_router(supplier_discounts.router, prefix="/supplier-discounts", tags=["supplier-discounts-alias"])
api_router.include_router(inventory_audits.router, prefix="/inventory/audits", tags=["inventory-audits"])
api_router.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])
api_router.include_router(pharmacy_reports.router, prefix="/pharmacy-reports", tags=["pharmacy-reports"])
