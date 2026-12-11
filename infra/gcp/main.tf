terraform {
  required_version = ">= 1.6.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
}
# Uses an existing upmo-only project; never changes the active gcloud project.
variable "project_id" {
  type = string
  default = "upmo-system"
  validation {
    condition = startswith(var.project_id, "upmo-")
    error_message = "Only a dedicated upmo project is allowed."
  }
}
provider "google" {
  project = var.project_id
  region  = "asia-northeast1"
}
resource "google_project_service" "apis" {
  for_each = toset(["storage.googleapis.com", "run.googleapis.com", "cloudscheduler.googleapis.com", "secretmanager.googleapis.com", "artifactregistry.googleapis.com"])
  project = var.project_id
  service = each.value
  disable_on_destroy = false
}
resource "google_service_account" "backup" {
  account_id   = "upmo-backup"
  display_name = "upmo backup writer only"
}
resource "google_service_account" "scan" {
  account_id   = "upmo-scan"
  display_name = "upmo security scanner only"
}
resource "google_storage_bucket" "backup" {
  name                        = "${var.project_id}-backups"
  location                    = "ASIA-NORTHEAST1"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  lifecycle_rule {
    condition { age = 90 }
    action { type = "Delete" }
  }
  depends_on = [google_project_service.apis]
}
resource "google_storage_bucket" "reports" {
  name                        = "${var.project_id}-scan-reports"
  location                    = "ASIA-NORTHEAST1"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  lifecycle_rule {
    condition { age = 90 }
    action { type = "Delete" }
  }
  depends_on = [google_project_service.apis]
}
resource "google_storage_bucket_iam_member" "backup_writer" {
  bucket = google_storage_bucket.backup.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.backup.email}"
}
resource "google_storage_bucket_iam_member" "scan_writer" {
  bucket = google_storage_bucket.reports.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.scan.email}"
}
output "backup_bucket" { value = google_storage_bucket.backup.name }
output "report_bucket" { value = google_storage_bucket.reports.name }
