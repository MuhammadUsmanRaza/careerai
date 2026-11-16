"""CareerAI entry point.

Run the development server with:
    python app.py
or
    flask --app app run --debug
"""
import os

from app import create_app

application = create_app(os.getenv("FLASK_ENV", "development"))

if __name__ == "__main__":
    application.run(
        host=os.getenv("FLASK_RUN_HOST", "127.0.0.1"),
        port=int(os.getenv("FLASK_RUN_PORT", "5000")),
        debug=application.config.get("DEBUG", False),
    )
