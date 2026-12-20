"""
Prescriptions Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query, Body
from sqlalchemy.orm import Session, joinedload
from typing import Optional, List
from datetime import date
import uuid
import base64
import re
import io
from pydantic import BaseModel

try:
    import pytesseract
    from PIL import Image
    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.models.prescription import Prescription, PrescriptionItem
from app.schemas.prescription import PrescriptionCreate, PrescriptionResponse, PrescriptionItemResponse

router = APIRouter()

# OCR Request/Response Schemas
class OCRRequest(BaseModel):
    imageBase64: str

class ExtractedMedicine(BaseModel):
    name: str
    dosage: str
    frequency: str
    duration: str
    quantity: int
    confidence: float

class OCRResponse(BaseModel):
    success: bool
    patientName: Optional[str] = None
    doctorName: Optional[str] = None
    date: Optional[str] = None
    medicines: List[ExtractedMedicine] = []
    rawText: Optional[str] = None
    error: Optional[str] = None

def parse_prescription_text(text: str, ocr_confidence: float = 70.0) -> dict:
    """Parse prescription text and extract medicine information"""
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    
    patient_name = None
    doctor_name = None
    date_str = None
    medicines = []
    
    # Patterns for patient name
    patient_patterns = [
        re.compile(r'patient[:\s]+([A-Za-z\s\.]+)', re.IGNORECASE),
        re.compile(r'name[:\s]+([A-Za-z\s\.]+)', re.IGNORECASE),
        re.compile(r'patient\s*name[:\s]+([A-Za-z\s\.]+)', re.IGNORECASE),
        re.compile(r'^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)$'),
        re.compile(r'^([A-Z][a-z]+\s+[A-Z][a-z]+)$'),
    ]
    
    # Patterns for doctor name
    doctor_patterns = [
        re.compile(r'doctor[:\s]+([A-Za-z\s\.]+)', re.IGNORECASE),
        re.compile(r'dr[.\s]+([A-Za-z\s\.]+)', re.IGNORECASE),
        re.compile(r'physician[:\s]+([A-Za-z\s\.]+)', re.IGNORECASE),
        re.compile(r'prescribed\s+by[:\s]+([A-Za-z\s\.]+)', re.IGNORECASE),
        re.compile(r'^Dr\.?\s+([A-Za-z\s\.]+)', re.IGNORECASE),
    ]
    
    # Patterns for date
    date_patterns = [
        re.compile(r'(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})'),
        re.compile(r'(\d{1,2}[-\/]\d{1,2}[-\/]\d{4})'),
        re.compile(r'(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\s,]+(\d{1,2})[,\s]+(\d{4})', re.IGNORECASE),
        re.compile(r'date[:\s]+(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})', re.IGNORECASE),
    ]
    
    # Extract patient name, doctor name, and date
    for line in lines:
        if not patient_name:
            for pattern in patient_patterns:
                match = pattern.search(line)
                if match:
                    patient_name = re.sub(r'\s+', ' ', match.group(1).strip())[:50]
                    if len(patient_name) > 2:
                        break
        
        if not doctor_name:
            for pattern in doctor_patterns:
                match = pattern.search(line)
                if match:
                    doctor_name = re.sub(r'\s+', ' ', match.group(1).strip())[:50]
                    if len(doctor_name) > 2:
                        break
        
        if not date_str:
            for pattern in date_patterns:
                match = pattern.search(line)
                if match:
                    date_str = match.group(0).strip()[:20]
                    if len(date_str) > 4:
                        break
    
    # Medicine indicators
    medicine_indicators = [
        re.compile(r'\d+\s*(mg|ml|g|tab|tablet|capsule|cap|pcs|piece)', re.IGNORECASE),
        re.compile(r'\d+[-\s]+\d+[-\s]+\d+'),
        re.compile(r'(bd|tds|qid|od|bid|tid|once|twice|daily|after|before|meal|food)', re.IGNORECASE),
        re.compile(r'(tab|tablet|capsule|cap|syrup|injection|inj|drops|cream|ointment)', re.IGNORECASE),
    ]
    
    # Dosage patterns
    dosage_patterns = [
        re.compile(r'\d+\s*(mg|ml|g|mcg|iu)', re.IGNORECASE),
        re.compile(r'\d+\s*x\s*\d+\s*(mg|ml|g)', re.IGNORECASE),
    ]
    
    # Frequency patterns
    frequency_patterns = [
        re.compile(r'\d+[-\s]+\d+[-\s]+\d+'),
        re.compile(r'(bd|bid|twice|two times)', re.IGNORECASE),
        re.compile(r'(tds|tid|three times|thrice)', re.IGNORECASE),
        re.compile(r'(qid|four times)', re.IGNORECASE),
        re.compile(r'(od|once daily|once a day)', re.IGNORECASE),
        re.compile(r'(after|before)\s*(meal|food|breakfast|lunch|dinner)', re.IGNORECASE),
    ]
    
    # Duration patterns
    duration_patterns = [
        re.compile(r'\d+\s*(day|days|week|weeks|month|months|hour|hours)', re.IGNORECASE),
        re.compile(r'for\s+\d+\s*(day|days|week|weeks)', re.IGNORECASE),
    ]
    
    # Extract medicines
    for line in lines:
        if len(line) < 3:
            continue
        
        # Skip headers/metadata
        skip_patterns = [
            re.compile(r'^(patient|doctor|date|prescription|name|phone|address|age|gender)', re.IGNORECASE),
            re.compile(r'^[:\-]+$'),
        ]
        if any(p.match(line) for p in skip_patterns):
            continue
        
        has_medicine_indicator = any(pattern.search(line) for pattern in medicine_indicators)
        
        if has_medicine_indicator or len(line) > 8:
            words = line.split()
            
            medicine_name = ''
            dosage = ''
            frequency = ''
            duration = ''
            quantity = 0
            
            # Extract medicine name (capitalized words at start)
            name_words = []
            for word in words[:5]:
                if len(word) > 2 and (
                    (word[0].isupper() and word[0].isalpha() and word[1:].islower()) or
                    word.isupper() and len(word) <= 5
                ):
                    # Check if it's not a dosage/frequency indicator
                    if not any(p.search(word) for p in dosage_patterns) and \
                       not any(p.search(word) for p in frequency_patterns) and \
                       not any(p.search(word) for p in duration_patterns):
                        name_words.append(word)
                    else:
                        break
                elif name_words:
                    break
            medicine_name = ' '.join(name_words).strip()
            
            # Extract dosage
            for word in words:
                for pattern in dosage_patterns:
                    match = pattern.search(word)
                    if match:
                        dosage = match.group(0)
                        break
                if dosage:
                    break
            
            # Extract frequency
            for word in words:
                for pattern in frequency_patterns:
                    if pattern.search(word) or pattern.search(line):
                        match = pattern.search(line)
                        if match:
                            frequency = match.group(0)
                            break
                if frequency:
                    break
            
            # Extract duration
            for pattern in duration_patterns:
                match = pattern.search(line)
                if match:
                    duration = match.group(0)
                    break
            
            # Extract quantity
            qty_match = re.search(r'(?:qty|quantity|qty\.|nos|pcs)[:\s]*(\d+)', line, re.IGNORECASE) or \
                        re.search(r'\b(\d+)\s*(?:tab|tablet|capsule|cap|pcs|nos)\b', line, re.IGNORECASE)
            if qty_match:
                quantity = int(qty_match.group(1)) or 0
            elif frequency and duration:
                freq_match = re.search(r'(\d+)', frequency)
                dur_match = re.search(r'(\d+)', duration)
                if freq_match and dur_match:
                    quantity = (int(freq_match.group(1)) or 1) * (int(dur_match.group(1)) or 7)
            
            # Add medicine if we found something
            if medicine_name or dosage or frequency:
                medicines.append({
                    'name': medicine_name or line[:40].strip(),
                    'dosage': dosage,
                    'frequency': frequency,
                    'duration': duration,
                    'quantity': quantity,
                    'confidence': min(ocr_confidence / 100, 0.95) or 0.7,
                })
    
    # Clean medicines
    cleaned_medicines = []
    for m in medicines:
        if m['name'] and m['name'].strip():
            cleaned_medicines.append({
                'name': m['name'].strip()[:100],
                'dosage': m['dosage'].strip()[:50],
                'frequency': m['frequency'].strip()[:50],
                'duration': m['duration'].strip()[:50],
                'quantity': max(0, m['quantity']),
                'confidence': min(max(m['confidence'], 0.5), 0.95),
            })
    
    return {
        'patientName': patient_name,
        'doctorName': doctor_name,
        'date': date_str,
        'medicines': cleaned_medicines,
    }

@router.get("/", response_model=List[PrescriptionResponse])
async def get_prescriptions(
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status"),
    patient_id: Optional[uuid.UUID] = Query(None, description="Filter by patient ID"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get prescriptions"""
    query = db.query(Prescription)
    
    if status_filter:
        query = query.filter(Prescription.status == status_filter)
    
    if patient_id:
        query = query.filter(Prescription.patient_id == patient_id)
    
    prescriptions = query.order_by(Prescription.created_at.desc()).all()
    
    # Load items for each prescription
    result = []
    for prescription in prescriptions:
        items = db.query(PrescriptionItem).filter(
            PrescriptionItem.prescription_id == prescription.id
        ).all()
        
        prescription_dict = {
            "id": prescription.id,
            "prescription_number": prescription.prescription_number,
            "patient_id": prescription.patient_id,
            "doctor_name": prescription.doctor_name,
            "doctor_phone": prescription.doctor_phone,
            "prescription_date": prescription.prescription_date,
            "image_url": prescription.image_url,
            "ocr_raw_text": prescription.ocr_raw_text,
            "status": prescription.status,
            "location_id": prescription.location_id,
            "user_id": prescription.user_id,
            "created_at": prescription.created_at,
            "updated_at": prescription.updated_at,
            "items": [
                {
                    "id": item.id,
                    "prescription_id": item.prescription_id,
                    "medicine_id": item.medicine_id,
                    "medicine_name": item.medicine_name,
                    "dosage": item.dosage,
                    "frequency": item.frequency,
                    "duration": item.duration,
                    "prescribed_quantity": item.prescribed_quantity,
                    "delivered_quantity": item.delivered_quantity,
                    "pending_quantity": item.prescribed_quantity - item.delivered_quantity,
                    "status_flags": item.status_flags,
                    "refill_date": item.refill_date,
                    "notes": item.notes,
                    "created_at": item.created_at
                }
                for item in items
            ]
        }
        result.append(prescription_dict)
    
    return result

@router.post("/", response_model=PrescriptionResponse)
async def create_prescription(
    prescription_data: PrescriptionCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new prescription"""
    # Generate prescription number if not provided
    prescription_number = prescription_data.prescription_number
    if not prescription_number:
        from datetime import datetime
        prescription_number = f"PRES-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    
    new_prescription = Prescription(
        prescription_number=prescription_number,
        patient_id=prescription_data.patient_id,
        doctor_name=prescription_data.doctor_name,
        doctor_phone=prescription_data.doctor_phone,
        prescription_date=prescription_data.prescription_date,
        image_url=prescription_data.image_url,
        ocr_raw_text=prescription_data.ocr_raw_text,
        location_id=prescription_data.location_id,
        user_id=current_user.id,
        status="pending"
    )
    db.add(new_prescription)
    db.flush()
    
    # Create prescription items
    for item_data in prescription_data.items:
        item = PrescriptionItem(
            prescription_id=new_prescription.id,
            medicine_id=item_data.medicine_id,
            medicine_name=item_data.medicine_name,
            dosage=item_data.dosage,
            frequency=item_data.frequency,
            duration=item_data.duration,
            prescribed_quantity=item_data.prescribed_quantity,
            delivered_quantity=0,
            status_flags=item_data.status_flags or []
        )
        db.add(item)
    
    db.commit()
    db.refresh(new_prescription)
    
    # Load items for response
    items = db.query(PrescriptionItem).filter(
        PrescriptionItem.prescription_id == new_prescription.id
    ).all()
    
    return {
        "id": new_prescription.id,
        "prescription_number": new_prescription.prescription_number,
        "patient_id": new_prescription.patient_id,
        "doctor_name": new_prescription.doctor_name,
        "doctor_phone": new_prescription.doctor_phone,
        "prescription_date": new_prescription.prescription_date,
        "image_url": new_prescription.image_url,
        "ocr_raw_text": new_prescription.ocr_raw_text,
        "status": new_prescription.status,
        "location_id": new_prescription.location_id,
        "user_id": new_prescription.user_id,
        "created_at": new_prescription.created_at,
        "updated_at": new_prescription.updated_at,
        "items": [
            {
                "id": item.id,
                "prescription_id": item.prescription_id,
                "medicine_id": item.medicine_id,
                "medicine_name": item.medicine_name,
                "dosage": item.dosage,
                "frequency": item.frequency,
                "duration": item.duration,
                "prescribed_quantity": item.prescribed_quantity,
                "delivered_quantity": item.delivered_quantity,
                "pending_quantity": item.prescribed_quantity - item.delivered_quantity,
                "status_flags": item.status_flags,
                "refill_date": item.refill_date,
                "notes": item.notes,
                "created_at": item.created_at
            }
            for item in items
        ]
    }

@router.post("/ocr", response_model=OCRResponse)
async def process_ocr(
    request: OCRRequest = Body(...),
    current_user: User = Depends(get_current_active_user),
):
    """Process prescription image with OCR and extract medicine information"""
    if not OCR_AVAILABLE:
        return OCRResponse(
            success=False,
            error="OCR service not available. Please install pytesseract and Pillow.",
            medicines=[]
        )
    
    try:
        image_base64 = request.imageBase64
        
        if not image_base64:
            return OCRResponse(
                success=False,
                error="No image provided",
                medicines=[]
            )
        
        # Remove data URI prefix if present
        if image_base64.startswith('data:'):
            image_base64 = image_base64.split(',', 1)[1]
        
        # Decode base64 image
        try:
            image_data = base64.b64decode(image_base64)
            image = Image.open(io.BytesIO(image_data))
        except Exception as e:
            return OCRResponse(
                success=False,
                error=f"Failed to decode image: {str(e)}",
                medicines=[]
            )
        
        # Perform OCR with Tesseract
        try:
            # Configure Tesseract for better accuracy
            custom_config = r'--oem 3 --psm 6 -c tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;/-()[]{}%mgmltabscapsule'
            ocr_data = pytesseract.image_to_data(image, config=custom_config, output_type=pytesseract.Output.DICT)
            
            # Extract text and confidence
            text_parts = []
            confidences = []
            for i, word in enumerate(ocr_data['text']):
                if word.strip():
                    text_parts.append(word)
                    conf = float(ocr_data['conf'][i]) if ocr_data['conf'][i] != -1 else 0
                    confidences.append(conf)
            
            text = ' '.join(text_parts)
            avg_confidence = sum(confidences) / len(confidences) if confidences else 70.0
            
        except Exception as e:
            return OCRResponse(
                success=False,
                error=f"OCR processing failed: {str(e)}",
                medicines=[]
            )
        
        # Parse the extracted text
        parsed = parse_prescription_text(text, avg_confidence)
        
        # Build response
        return OCRResponse(
            success=True,
            patientName=parsed.get('patientName'),
            doctorName=parsed.get('doctorName'),
            date=parsed.get('date'),
            medicines=[
                ExtractedMedicine(**m) for m in parsed.get('medicines', [])
            ],
            rawText=text[:5000]  # Limit raw text length
        )
        
    except Exception as e:
        return OCRResponse(
            success=False,
            error=f"Failed to process prescription image: {str(e)}",
            medicines=[]
        )

@router.get("/{prescription_id}", response_model=PrescriptionResponse)
async def get_prescription(
    prescription_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get a prescription by ID"""
    prescription = db.query(Prescription).filter(
        Prescription.id == prescription_id
    ).first()
    
    if not prescription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prescription not found"
        )
    
    items = db.query(PrescriptionItem).filter(
        PrescriptionItem.prescription_id == prescription.id
    ).all()
    
    return {
        "id": prescription.id,
        "prescription_number": prescription.prescription_number,
        "patient_id": prescription.patient_id,
        "doctor_name": prescription.doctor_name,
        "doctor_phone": prescription.doctor_phone,
        "prescription_date": prescription.prescription_date,
        "image_url": prescription.image_url,
        "ocr_raw_text": prescription.ocr_raw_text,
        "status": prescription.status,
        "location_id": prescription.location_id,
        "user_id": prescription.user_id,
        "created_at": prescription.created_at,
        "updated_at": prescription.updated_at,
        "items": [
            {
                "id": item.id,
                "prescription_id": item.prescription_id,
                "medicine_id": item.medicine_id,
                "medicine_name": item.medicine_name,
                "dosage": item.dosage,
                "frequency": item.frequency,
                "duration": item.duration,
                "prescribed_quantity": item.prescribed_quantity,
                "delivered_quantity": item.delivered_quantity,
                "pending_quantity": item.prescribed_quantity - item.delivered_quantity,
                "status_flags": item.status_flags,
                "refill_date": item.refill_date,
                "notes": item.notes,
                "created_at": item.created_at
            }
            for item in items
        ]
    }

