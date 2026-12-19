import logging
from typing import List, Optional, Tuple
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.logging_utils import log_structured_event
from app.models.activity import ActivityType
from app.models.client import Client, LeadSource, Priority
from app.models.status import Status
from app.models.status_history import StatusHistory
from app.repositories.activity_repo import activity_repo
from app.repositories.client_repo import client_repo
from app.schemas.client import ClientCreate, ClientUpdate, StatusUpdateRequest


class ClientService:
    def get_client_or_404(
        self,
        db: Session,
        client_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        role: Optional[str] = None,
    ) -> Client:
        client = client_repo.get_by_id(
            db, client_id, user_id, is_admin=is_admin, branch=branch, role=role
        )
        if not client:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        return client

    def get_status_or_404(self, db: Session, status_id: UUID) -> Status:
        s = db.query(Status).filter(Status.id == status_id).first()
        if not s:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Status not found")
        return s

    def create_client(
        self,
        db: Session,
        data: ClientCreate,
        user_id: UUID,
        branch: Optional[str] = None,
        is_admin: bool = False,
        role: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> Client:
        clean_ikey = idempotency_key.strip() if idempotency_key else None
        if clean_ikey:
            existing = client_repo.get_by_idempotency_key(db, user_id, clean_ikey)
            if existing:
                return existing

        if data.current_status_id:
            self.get_status_or_404(db, data.current_status_id)

        from app.models.activity import Activity
        from sqlalchemy.exc import IntegrityError

        client = client_repo.create(
            db,
            data,
            user_id,
            branch=branch,
            is_admin=is_admin,
            role=role,
            idempotency_key=clean_ikey,
            commit=False,
        )

        # Queue initial activity & status history in the same single transaction
        db.add(
            Activity(
                client_id=client.id,
                user_id=user_id,
                type=ActivityType.client_created,
                title="Client created",
                description=f"{client.name} was added to the system ({client.branch.capitalize()} Branch)",
            )
        )

        if data.current_status_id:
            db.add(
                StatusHistory(
                    client_id=client.id,
                    from_status_id=None,
                    to_status_id=data.current_status_id,
                    changed_by=user_id,
                    notes="Initial status",
                )
            )

        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Client already exists with this phone number or email address",
            )
        db.refresh(client)

        log_structured_event(
            logging.INFO,
            "client_created",
            method="POST",
            path="/api/v1/clients",
            status_code=201,
            user_id=str(user_id),
            entity_id=str(client.id),
            branch=client.branch,
        )
        return client

    def update_client(
        self,
        db: Session,
        client_id: UUID,
        data: ClientUpdate,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        role: Optional[str] = None,
    ) -> Client:
        client = self.get_client_or_404(
            db, client_id, user_id, is_admin=is_admin, branch=branch, role=role
        )

        if data.current_status_id and data.current_status_id != client.current_status_id:
            self.get_status_or_404(db, data.current_status_id)

        dump = data.model_dump(exclude_unset=True)
        changes = []
        for field, val in dump.items():
            old_val = getattr(client, field, None)
            if old_val != val:
                if field == "application_no":
                    changes.append(f"Application No updated to '{val}'" if val else "Application No removed")
                elif field == "reference_no":
                    changes.append(f"Reference No updated to '{val}'" if val else "Reference No removed")
                elif field == "eb_consumer_number":
                    changes.append(f"EB Consumer No updated to '{val}'" if val else "EB Consumer No removed")
                elif field == "pin_code":
                    changes.append(f"PIN Code updated to '{val}'" if val else "PIN Code removed")
                elif field in ["aadhaar_card", "pan_card", "bank_passbook", "passport_photo"]:
                    doc_title = field.replace("_", " ").title()
                    changes.append(f"{doc_title} document updated" if val else f"{doc_title} document deleted")
                elif field == "other_docs":
                    changes.append("Other Documents updated")
                elif field == "notes":
                    changes.append("Client Notes updated")
                elif field == "address":
                    changes.append("Address updated")
                elif field == "company_name":
                    changes.append("Company updated" if val else "Company name cleared")
                elif field == "name":
                    changes.append("Contact Name updated")
                elif field == "phone":
                    changes.append("Phone Number updated")
                elif field == "email":
                    changes.append("Email updated" if val else "Email cleared")
                elif field == "alternate_phone":
                    changes.append("Alternate Phone updated" if val else "Alternate Phone cleared")
                elif field == "designation":
                    changes.append(f"Designation updated to '{val}'" if val else "Designation cleared")
                elif field == "lead_source":
                    changes.append(f"Lead Source updated to '{val}'" if val else "Lead Source cleared")
                elif field == "is_lead":
                    changes.append("Lead converted to Client" if val is False else "Moved to Leads")
                elif field == "priority":
                    p_val = val.value if hasattr(val, "value") else str(val)
                    changes.append(f"Priority updated to '{p_val}'")
                elif field == "current_status_id":
                    if val:
                        new_st = self.get_status_or_404(db, val)
                        changes.append(f"Status changed to {new_st.name}")
                else:
                    label = field.replace("_", " ").title()
                    changes.append(f"{label} updated")

        updated = client_repo.update(db, client, data)

        if changes:
            if len(changes) == 1:
                title = changes[0]
                desc = None
            else:
                title = "Client details updated"
                desc = ", ".join(changes)
        else:
            title = "Client updated"
            desc = None

        activity_repo.log(
            db,
            client_id=client.id,
            activity_type=ActivityType.client_updated,
            title=title,
            description=desc,
            user_id=user_id,
        )
        db.commit()
        return updated

    def update_status(
        self,
        db: Session,
        client_id: UUID,
        data: StatusUpdateRequest,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        role: Optional[str] = None,
    ) -> Client:
        client = self.get_client_or_404(
            db, client_id, user_id, is_admin=is_admin, branch=branch, role=role
        )
        new_status = self.get_status_or_404(db, data.status_id)

        old_status_id = client.current_status_id
        old_status = client.current_status

        history = StatusHistory(
            client_id=client.id,
            from_status_id=old_status_id,
            to_status_id=data.status_id,
            changed_by=user_id,
            notes=data.notes,
        )
        db.add(history)

        client.current_status_id = data.status_id

        from_name = old_status.name if old_status else "None"
        activity_repo.log(
            db,
            client_id=client.id,
            activity_type=ActivityType.status_change,
            title=f"Status changed to {new_status.name}",
            description=f"Status changed from {from_name} to {new_status.name}",
            user_id=user_id,
            metadata={"from_status": from_name, "to_status": new_status.name, "notes": data.notes},
        )

        db.commit()
        db.refresh(client)
        return client

    def delete_client(
        self,
        db: Session,
        client_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        role: Optional[str] = None,
    ) -> None:
        client = self.get_client_or_404(
            db, client_id, user_id, is_admin=is_admin, branch=branch, role=role
        )
        client_repo.soft_delete(db, client)

    def list_clients(
        self,
        db: Session,
        user_id: UUID,
        search: Optional[str] = None,
        status_id: Optional[UUID] = None,
        priority: Optional[Priority] = None,
        lead_source: Optional[LeadSource] = None,
        is_lead: Optional[bool] = None,
        sort_by: str = "created_at",
        sort_dir: str = "desc",
        page: int = 1,
        page_size: int = 20,
        is_admin: bool = False,
        branch: Optional[str] = None,
        branch_filter: Optional[str] = None,
        role: Optional[str] = None,
    ) -> Tuple[List[Client], int]:
        return client_repo.get_list(
            db,
            user_id,
            search,
            status_id,
            priority,
            lead_source,
            is_lead=is_lead,
            sort_by=sort_by,
            sort_dir=sort_dir,
            page=page,
            page_size=page_size,
            is_admin=is_admin,
            branch=branch,
            branch_filter=branch_filter,
            role=role,
        )

    def get_status_history(
        self,
        db: Session,
        client_id: UUID,
        user_id: UUID,
        is_admin: bool = False,
        branch: Optional[str] = None,
        role: Optional[str] = None,
    ) -> List[StatusHistory]:
        self.get_client_or_404(db, client_id, user_id, is_admin=is_admin, branch=branch, role=role)
        return (
            db.query(StatusHistory)
            .options(
                joinedload(StatusHistory.from_status),
                joinedload(StatusHistory.to_status),
            )
            .filter(StatusHistory.client_id == client_id)
            .order_by(StatusHistory.created_at.desc())
            .all()
        )


client_service = ClientService()
