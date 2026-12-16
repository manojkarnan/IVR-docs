from fastapi import APIRouter
from app.api.v1.routes import auth, clients, follow_ups, statuses, dashboard, notifications, admin, petty_cash, section_access

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(auth.router)
api_router.include_router(clients.router)
api_router.include_router(follow_ups.router)
api_router.include_router(statuses.router)
api_router.include_router(dashboard.router)
api_router.include_router(notifications.router)
api_router.include_router(admin.router)
api_router.include_router(petty_cash.router)
api_router.include_router(section_access.router)
