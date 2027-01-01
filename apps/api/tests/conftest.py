from __future__ import annotations

import os

# Prevent pytest runs from hitting live Upstash Redis or tripping shared-IP rate limits
os.environ["UPSTASH_REDIS_REST_URL"] = ""
os.environ["UPSTASH_REDIS_REST_TOKEN"] = ""
