import os
import sys

from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

# USE_PROD_DB=1 no .env: roda local, mas com o banco e o Storage de PRODUCAO (os PROD_* do .env).
if os.environ.get("USE_PROD_DB", "").lower() in ("1", "true"):
    if not os.environ.get("PROD_DATABASE_URL"):
        raise RuntimeError("USE_PROD_DB=1, mas PROD_DATABASE_URL esta vazio no .env")
    for key in ("DATABASE_URL", "SUPABASE_URL", "SUPABASE_SERVICE_KEY", "SUPABASE_BUCKET"):
        if os.environ.get(f"PROD_{key}"):
            os.environ[key] = os.environ[f"PROD_{key}"]
    url = os.environ["DATABASE_URL"]
    if url.startswith(("postgres://", "postgresql://")):
        os.environ["DATABASE_URL"] = "postgresql+psycopg://" + url.split("://", 1)[1]
    print("\n*** ATENCAO: USE_PROD_DB=1 - usando o banco de PRODUCAO ***\n", file=sys.stderr)

from app import create_app  # noqa: E402

app = create_app()

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        debug=os.environ.get("FLASK_DEBUG") == "1",
        threaded=True,
    )