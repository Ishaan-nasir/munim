#!/usr/bin/env bash
# Idempotent GCP bootstrap script for Munim on Cloud Run + Cloud Firestore.
set -euo pipefail

PROJECT_ID="${1:-${GOOGLE_CLOUD_PROJECT:-}}"
REGION="${GCP_REGION:-asia-south1}"
SERVICE_NAME="munim"
SA_NAME="munim-run-sa"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
REPO_NAME="munim"
SECRET_NAME="GEMINI_API_KEY"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "Usage: $0 <GCP_PROJECT_ID>" >&2
  exit 1
fi

# 1. Target the requested GCP project and Cloud Run region.
gcloud config set project "${PROJECT_ID}" --quiet
gcloud config set run/region "${REGION}" --quiet

# 2. Enable required serverless, database, build, registry, and secret APIs.
gcloud services enable \
  firestore.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  --project="${PROJECT_ID}" --quiet

# 3. Ensure Cloud Firestore Native (default) database exists in asia-south1.
gcloud firestore databases create \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --type=firestore-native \
  --quiet 2>/dev/null || echo "Firestore (default) already exists."

# 4. Ensure Artifact Registry Docker repository exists for Cloud Run images.
gcloud artifacts repositories create "${REPO_NAME}" \
  --repository-format=docker \
  --location="${REGION}" \
  --project="${PROJECT_ID}" \
  --quiet 2>/dev/null || echo "Artifact Registry repo ${REPO_NAME} already exists."

# 5. Ensure Secret Manager secret exists (populate separately via stdin, never commit keys).
gcloud secrets create "${SECRET_NAME}" \
  --replication-policy=automatic \
  --project="${PROJECT_ID}" \
  --quiet 2>/dev/null || echo "Secret ${SECRET_NAME} already exists."

# 6. Create least-privilege runtime service account if IAM updates are permitted; else bind secret to default compute SA.
gcloud iam service-accounts create "${SA_NAME}" \
  --display-name="Munim Cloud Run SA" \
  --project="${PROJECT_ID}" \
  --quiet 2>/dev/null || true

if gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/datastore.user" \
  --quiet 2>/dev/null; then
  # Grant Secret Manager access only to our dedicated least-privilege runtime SA.
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="roles/secretmanager.secretAccessor" \
    --quiet
  echo "Bound least-privilege roles to ${SA_EMAIL}."
else
  # Hackathon sandbox projects disable project-level setIamPolicy; bind secret access at resource level to compute SA.
  PROJECT_NUM="$(gcloud projects describe "${PROJECT_ID}" --format="value(projectNumber)" --quiet)"
  COMPUTE_SA="${PROJECT_NUM}-compute@developer.gserviceaccount.com"
  gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
    --member="serviceAccount:${COMPUTE_SA}" \
    --role="roles/secretmanager.secretAccessor" \
    --project="${PROJECT_ID}" \
    --quiet
  echo "Project IAM restricted (sandbox mode); bound ${SECRET_NAME} accessor to ${COMPUTE_SA}."
fi

echo "Bootstrap complete for project ${PROJECT_ID} (${REGION})."
