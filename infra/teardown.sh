#!/usr/bin/env bash
# Teardown script to remove Munim Cloud Run service and Artifact Registry repo cleanly.
set -euo pipefail

PROJECT_ID="${1:-${GOOGLE_CLOUD_PROJECT:-}}"
REGION="${GCP_REGION:-asia-south1}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "Usage: $0 <GCP_PROJECT_ID>" >&2
  exit 1
fi

# Delete Cloud Run service.
gcloud run services delete munim \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --quiet || true

# Delete Artifact Registry container repository.
gcloud artifacts repositories delete munim \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --quiet || true

# Delete Secret Manager secret.
gcloud secrets delete GEMINI_API_KEY \
  --project="${PROJECT_ID}" \
  --quiet || true

echo "Teardown finished for ${PROJECT_ID} (${REGION})."
