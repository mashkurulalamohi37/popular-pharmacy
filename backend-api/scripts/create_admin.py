"""
Create admin user script
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models.user import User, Profile, UserRole

def create_admin(email: str, password: str, display_name: str = "Admin"):
    """Create an admin user"""
    db = SessionLocal()
    try:
        # Check if user exists
        existing_user = db.query(User).filter(User.email == email).first()
        if existing_user:
            print(f"User with email {email} already exists!")
            return
        
        # Create user
        hashed_password = get_password_hash(password)
        user = User(
            email=email,
            encrypted_password=hashed_password,
            is_active=True
        )
        db.add(user)
        db.flush()
        
        # Create profile
        profile = Profile(
            user_id=user.id,
            display_name=display_name
        )
        db.add(profile)
        
        # Create admin role
        role = UserRole(
            user_id=user.id,
            role="admin"
        )
        db.add(role)
        
        db.commit()
        print(f"Admin user created successfully!")
        print(f"Email: {email}")
        print(f"Display Name: {display_name}")
    except Exception as e:
        db.rollback()
        print(f"Error creating admin user: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Create admin user")
    parser.add_argument("--email", required=True, help="Admin email")
    parser.add_argument("--password", required=True, help="Admin password")
    parser.add_argument("--name", default="Admin", help="Display name")
    args = parser.parse_args()
    
    create_admin(args.email, args.password, args.name)

