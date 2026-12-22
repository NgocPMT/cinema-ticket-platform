#!/bin/bash
set -euo pipefail

export AWS_ACCESS_KEY_ID=test
export AWS_SECRET_ACCESS_KEY=test
export AWS_DEFAULT_REGION=us-east-1
ENDPOINT="http://localhost:4566"

aws_local() {
  aws --endpoint-url="$ENDPOINT" --region "$AWS_DEFAULT_REGION" "$@"
}

ensure_bucket() {
  local bucket="$1"
  if aws_local s3api head-bucket --bucket "$bucket" >/dev/null 2>&1; then
    echo "S3 bucket '$bucket' already exists."
  else
    aws_local s3 mb "s3://$bucket"
  fi
}

echo "Initializing LocalStack resources..."

ensure_bucket qr-codes
ensure_bucket posters

# Allow browser presigned PUT/GET requests during local dev
aws_local s3api put-bucket-cors --bucket posters --cors-configuration '{
  "CORSRules": [
    {
      "AllowedHeaders": ["*"],
      "AllowedMethods": ["GET", "PUT", "HEAD"],
      "AllowedOrigins": ["*"],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 3000
    }
  ]
}'

aws_local sqs create-queue \
  --queue-name booking-dlq.fifo \
  --attributes "FifoQueue=true,ContentBasedDeduplication=false" >/dev/null

DLQ_URL="$(aws_local sqs get-queue-url --queue-name booking-dlq.fifo --query QueueUrl --output text)"
DLQ_ARN="$(aws_local sqs get-queue-attributes --queue-url "$DLQ_URL" --attribute-names QueueArn --query Attributes.QueueArn --output text)"

aws_local sqs create-queue --cli-input-json "$(cat <<EOF
{
  "QueueName": "booking-queue.fifo",
  "Attributes": {
    "FifoQueue": "true",
    "ContentBasedDeduplication": "false",
    "RedrivePolicy": "{\"deadLetterTargetArn\":\"${DLQ_ARN}\",\"maxReceiveCount\":\"3\"}"
  }
}
EOF
)" >/dev/null

if aws_local dynamodb describe-table --table-name seat-state >/dev/null 2>&1; then
  echo "DynamoDB table 'seat-state' already exists."
else
  aws_local dynamodb create-table --table-name seat-state \
    --attribute-definitions \
      AttributeName=showtime_id,AttributeType=S \
      AttributeName=seat_id,AttributeType=S \
    --key-schema \
      AttributeName=showtime_id,KeyType=HASH \
      AttributeName=seat_id,KeyType=RANGE \
    --billing-mode PAY_PER_REQUEST >/dev/null
fi

echo "LocalStack initialization complete."

