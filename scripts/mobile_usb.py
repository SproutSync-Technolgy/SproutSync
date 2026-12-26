"""Run the mobile and workflow APIs on a TLS loopback port for Android USB tests.

Only the public certificate goes into the APK. This server shares the normal
authentication and workflow dependencies, without starting the MQTT consumer.
"""
import base64
import ipaddress
from datetime import UTC, datetime, timedelta
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa

DIRECTORY = Path(__file__).resolve().parents[1] / ".tools" / "mobile-tls"
KEY = DIRECTORY / "local.key"
CERT = DIRECTORY / "local.pem"
ORIGIN = "https://127.0.0.1:8443"


def public_certificate():
    DIRECTORY.mkdir(mode=0o700, exist_ok=True)
    if not KEY.exists() and not CERT.exists():
        key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        subject = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "SproutSync USB")])
        now = datetime.now(UTC)
        cert = (
            x509.CertificateBuilder()
            .subject_name(subject)
            .issuer_name(subject)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1))
            .not_valid_after(now + timedelta(days=180))
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .sign(key, hashes.SHA256())
        )
        KEY.touch(mode=0o600, exist_ok=False)
        KEY.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
        CERT.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    if not KEY.is_file() or not CERT.is_file():
        raise RuntimeError("Incomplete mobile TLS pair. Restore the checkout's local key and certificate.")
    cert = x509.load_pem_x509_certificate(CERT.read_bytes())
    if cert.not_valid_after_utc <= datetime.now(UTC):
        raise RuntimeError("USB certificate expired. Rotate the local pair and rebuild the APK.")
    # Dart on Android imports PEM through SecurityContext. Only the public
    # certificate is transferred. Encoding it as base64 preserves newlines.
    return base64.b64encode(cert.public_bytes(serialization.Encoding.PEM)).decode("ascii")


if __name__ == "__main__":
    import uvicorn
    from app.mobile_api import router as mobile_router
    from app.workflows import router
    from fastapi import FastAPI

    public_certificate()
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.include_router(router)
    app.include_router(mobile_router)

    @app.get("/health")
    def health():
        return {"service": "sproutsync-usb", "status": "ok"}

    uvicorn.run(app, host="127.0.0.1", port=8443, ssl_certfile=str(CERT), ssl_keyfile=str(KEY),
                proxy_headers=False, access_log=False)
