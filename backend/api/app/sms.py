"""Philippine mobile phone normalization and pluggable SMS OTP delivery."""

import logging
import re

import httpx
from fastapi import HTTPException, status

from app.config import settings

logger = logging.getLogger(__name__)

_PH_E164_RE = re.compile(r"^\+639\d{9}$")


def normalize_ph_phone(raw: str) -> str:
    """Normalize a Philippine mobile number to strict E.164 (+639XXXXXXXXX)."""
    digits = re.sub(r"[\s\-()]+", "", (raw or "").strip())
    if digits.startswith("+63"):
        normalized = digits
    elif digits.startswith("63") and len(digits) == 12:
        normalized = f"+{digits}"
    elif digits.startswith("09") and len(digits) == 11:
        normalized = f"+63{digits[1:]}"
    elif digits.startswith("9") and len(digits) == 10:
        normalized = f"+63{digits}"
    else:
        normalized = digits
    if not _PH_E164_RE.fullmatch(normalized):
        raise ValueError("Enter a valid Philippine mobile number, such as 0917 123 4567 or +639171234567.")
    return normalized


def mask_phone(phone_e164: str) -> str:
    """Return a privacy-safe masked phone string (+63917••••567)."""
    if len(phone_e164) < 8:
        return "••••"
    return f"{phone_e164[:6]}••••{phone_e164[-3:]}"


def mask_email(email: str) -> str:
    """Return a privacy-safe masked email string (gr••••@example.com)."""
    if "@" not in email:
        return "••••"
    local, domain = email.split("@", 1)
    prefix = local[:2] if len(local) >= 2 else local[:1]
    return f"{prefix}{'•' * max(2, len(local) - len(prefix))}@{domain}"


async def send_sms_otp(phone_e164: str, code: str) -> None:
    """Dispatch a 6-digit SMS OTP through the configured SMS provider.

    Never logs OTP codes or API secrets. Raises HTTP 503 when SMS delivery is
    disabled, unconfigured, or unreachable.
    """
    provider = settings.sms_provider.strip().lower()
    message = f"SproutSync verification code: {code}. Valid for 10 minutes. Do not share this code."

    if provider == "textbee":
        api_key = settings.textbee_api_key.strip()
        if not api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="TextBee SMS delivery is not configured. Set TEXTBEE_API_KEY on the server.",
            )
        device_id = settings.textbee_device_id.strip()
        endpoint = (
            f"https://api.textbee.dev/api/v1/gateway/devices/{device_id}/send-sms"
            if device_id
            else "https://api.textbee.dev/api/v1/gateway/send-sms"
        )
        payload: dict[str, object] = {"recipients": [phone_e164], "message": message}
        if settings.textbee_sim_slot is not None:
            payload["simSubscriptionId"] = settings.textbee_sim_slot
        try:
            async with httpx.AsyncClient(timeout=12) as client:
                response = await client.post(
                    endpoint,
                    headers={"x-api-key": api_key, "Content-Type": "application/json"},
                    json=payload,
                )
            if not response.is_success:
                logger.warning("TextBee SMS gateway returned status %s", response.status_code)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="SMS gateway could not deliver your code right now. Ensure the TextBee gateway phone is online and try again.",
                )
            return
        except HTTPException:
            raise
        except httpx.HTTPError as err:
            logger.warning("TextBee SMS gateway request failed (%s)", type(err).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to reach the TextBee SMS gateway right now. Please try again shortly.",
            ) from err

    if provider == "iprogsms":
        token = settings.iprogsms_api_token.strip()
        if not token:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="iProgSMS delivery is not configured. Set IPROGSMS_API_TOKEN on the server.",
            )
        try:
            async with httpx.AsyncClient(timeout=12) as client:
                response = await client.post(
                    "https://sms.iprogtech.com/api/v1/sms_messages",
                    json={"api_token": token, "phone_number": phone_e164, "message": message},
                )
            if not response.is_success:
                logger.warning("iProgSMS gateway returned status %s", response.status_code)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="SMS gateway could not deliver your code right now. Please try again shortly.",
                )
            return
        except HTTPException:
            raise
        except httpx.HTTPError as err:
            logger.warning("iProgSMS request failed (%s)", type(err).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to reach the SMS gateway right now. Please try again shortly.",
            ) from err

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="SMS verification delivery is not configured on this server. Set SMS_PROVIDER=textbee and TEXTBEE_API_KEY.",
    )
