import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from app.database.session import Base


class Operator(Base):
    __tablename__ = "operators"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    full_name = Column(String(160), nullable=False)
    email = Column(String(180), unique=True, nullable=False, index=True)
    password_hash = Column(Text, nullable=False)
    role = Column(String(40), nullable=False, default="Read-only Operator")
    department = Column(String(120), nullable=False, default="Analytical Division")
    status = Column(String(20), nullable=False, default="Active")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Case(Base):
    __tablename__ = "cases"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    case_ref = Column(String(32), unique=True, nullable=False, index=True)
    title = Column(String(180), nullable=False)
    description = Column(Text, nullable=False)
    status = Column(String(32), nullable=False, default="Open")
    priority = Column(String(24), nullable=False, default="Medium")
    assigned_operator_id = Column(UUID(as_uuid=True), ForeignKey("operators.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Entity(Base):
    __tablename__ = "entities"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(180), nullable=False)
    entity_type = Column(String(40), nullable=False)
    case_id = Column(UUID(as_uuid=True), ForeignKey("cases.id"), nullable=True)
    summary = Column(Text, nullable=False, default="")
    risk_tier = Column(String(24), nullable=False, default="Routine")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Relationship(Base):
    __tablename__ = "relationships"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_entity_id = Column(UUID(as_uuid=True), ForeignKey("entities.id"), nullable=False)
    target_entity_id = Column(UUID(as_uuid=True), ForeignKey("entities.id"), nullable=False)
    relation_type = Column(String(80), nullable=False)
    description = Column(Text, nullable=False)
    confidence = Column(String(24), nullable=False, default="Corroborated")
    weight = Column(Float, nullable=False, default=1.0)
    case_id = Column(UUID(as_uuid=True), ForeignKey("cases.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Evidence(Base):
    __tablename__ = "evidence"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    case_id = Column(UUID(as_uuid=True), ForeignKey("cases.id"), nullable=True)
    title = Column(String(180), nullable=False)
    description = Column(Text, nullable=False)
    file_name = Column(String(180), nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    integrity_status = Column(String(24), nullable=False, default="Verified")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    operator_email = Column(String(180), nullable=False)
    operator_role = Column(String(40), nullable=False)
    action = Column(String(64), nullable=False)
    resource_type = Column(String(40), nullable=False)
    resource_id = Column(String(64), nullable=True)
    details = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
