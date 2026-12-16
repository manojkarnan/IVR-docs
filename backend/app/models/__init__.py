# Import all models here so Alembic autogenerate picks them up
from app.db.base import Base  # noqa: F401
from app.models.user import User  # noqa: F401
from app.models.status import Status  # noqa: F401
from app.models.client import Client  # noqa: F401
from app.models.follow_up import FollowUp  # noqa: F401
from app.models.activity import Activity  # noqa: F401
from app.models.status_history import StatusHistory  # noqa: F401
from app.models.notification import Notification  # noqa: F401
from app.models.whatsapp_log import WhatsAppLog  # noqa: F401
from app.models.branch import Branch, BranchSlug  # noqa: F401
from app.models.petty_cash import (  # noqa: F401
    PettyCashAccount,
    PettyCashTransaction,
    PettyCashImportBatch,
)
from app.models.section_access import (  # noqa: F401
    SectionCredential,
    SectionPinAttempt,
    SectionPinAuditLog,
)
