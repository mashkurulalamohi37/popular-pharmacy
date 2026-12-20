.PHONY: install test run migrate clean

install:
	pip install -r requirements.txt

test:
	pytest

test-cov:
	pytest --cov=app --cov-report=html

run:
	python run.py

migrate:
	alembic upgrade head

init-db:
	python scripts/init_db.py

create-admin:
	python scripts/create_admin.py --email admin@mediflow.com --password admin123

clean:
	find . -type d -name __pycache__ -exec rm -r {} +
	find . -type f -name "*.pyc" -delete
	find . -type f -name "*.pyo" -delete
	find . -type d -name "*.egg-info" -exec rm -r {} +
	find . -type d -name ".pytest_cache" -exec rm -r {} +
	find . -type d -name "htmlcov" -exec rm -r {} +

