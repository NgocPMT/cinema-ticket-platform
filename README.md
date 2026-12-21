# Cinema Ticketing & Digital Pass Platform

A multi-tenant cinema ticketing and digital pass platform. It handles high-concurrency seat booking reliably, prevents double-selling and duplicate ticket scans, and issues QR passes automatically.

![Architecture Diagram](./docs/images/architecture.png)

## Roles & Key Features

### Manager

- **Self-service onboarding:** Sign up with cinema details (name, address, URL slug). The system creates a new `tenant` and attaches the `MANAGER` account to it in a single transaction in the primary database.
- **Movies & showtimes:** Create and edit movies, upload posters to object storage, and schedule showtimes per room within the cinema's own scope.
- **Fixed room templates:** Pick from three preset rectangular layouts (small 6×8, medium 8×10, large 8×12) for fast rendering without a custom seat-map builder.
- **Live seat monitor:** View available, sold, and checked-in seat counts for each showtime directly from the seat state store.
- **QR check-in:** Scan QR codes in the browser (or paste the code). The API verifies the HMAC signature, checks tenant ownership, and blocks duplicate scans with an atomic update in the seat state store (`SOLD` -> `CHECKED_IN`).

### Customer

- **Sign up & sign in:** Authentication is required to book seats and view issued passes in **My Tickets**.
- **Browse movies & showtimes:** Filter schedules by movie, cinema, and time window.
- **Visual seat picker:** View real-time seat status on the room grid.
- **Seat booking (1 seat/order, no payment):** Confirm a single seat directly per order with no payment gateway.
- **Digital pass delivery:** The UI updates live over SSE, sends a confirmation email with the QR code embedded directly, and keeps passes available anytime in **My Tickets** via expiring links from a private bucket.

## Booking Flow (Async + SSE)

1. The browser opens an **SSE** connection by `orderId` to the API server to wait for the result (if the order already reached a final state before connecting, the API sends it immediately and closes the stream).
2. The customer submits a booking -> the API validates the request, creates a `PROCESSING` order in the **primary database**, enqueues a request in the **booking queue** (ordered by `showtimeId#seatId`, deduplicated by `orderId`), and returns **`202 Accepted`** right away.
3. The **ticket worker** pulls each request from the booking queue and performs a conditional update on the **seat state store** (`AVAILABLE` -> `SOLD`). On retry after a transient failure, it checks whether the same `orderId` already holds the seat so it finishes issuing the pass instead of reporting sold out.
4. **If the booking succeeds:**
   - The ticket worker generates an HMAC-signed QR code image (`.png`) buffer.
   - Uploads the QR image to **private object storage** for **My Tickets**, served through presigned URLs.
   - Embeds that same image buffer as an **inline CID** in the HTML email and sends it through the **email service** (avoiding expired image links).
   - Calls an internal HMAC-signed callback (with a timestamp against replay) on the API server with `qrS3Key` to idempotently mark the order `ISSUED` and publish the event through **Redis Pub/Sub**, so whichever API replica holds the customer's **SSE** stream pushes the result to the browser.
5. **If the seat was already taken:** The ticket worker skips pass creation, calls the callback to mark the order `FAILED_SOLD_OUT`, and notifies the customer immediately over **SSE** (no polling).
6. **If a transient error happens (storage/email/network):** The booking queue retries the request and routes it to the **dead-letter queue** after max retries for inspection.

## Project Structure

- `apps/api`: NestJS API (Drizzle ORM + PostgreSQL), JWT auth, cinema management, booking queue producer, SSE over Redis Pub/Sub, and QR check-in.
- `apps/ticket-worker`: Async ticket worker (seat reservation, QR PNG, pass upload, email, callback) — runs both locally and as a serverless function.
- `apps/web`: React + Vite web app (MUI + Tailwind) for managers and customers.
- `packages/shared`: Shared Zod schemas, room templates, and HMAC signing/verification helpers.

## Local Development

The full **booking queue + ticket worker** flow runs and can be verified locally before deploying to AWS:

- **Docker Compose:** Runs PostgreSQL, Redis, LocalStack (queue, seat state store, object storage, email API), and Mailpit (inspect HTML emails with inline QR images).
- **Local worker:** A long-polling script reads from the local booking queue and calls the handler directly for fast debugging.
- **Packaged worker verification:** The bundled worker is tested on LocalStack/Lambda RIE wired to the booking queue before Terraform deployment.

## AWS Infrastructure

| Component               | Service              | Role                                                                                              |
| :---------------------- | :------------------- | :------------------------------------------------------------------------------------------------ |
| **Web app & posters**   | S3 + CloudFront      | Host and serve the frontend and movie posters                                                     |
| **Ticket pass storage** | S3 (private bucket)  | Store QR PNGs and serve them via presigned URLs in **My Tickets**                                 |
| **API server**          | EC2 + K3s            | Run multiple API replicas, receive HMAC-signed callbacks, manage SSE streams, and handle check-in |
| **SSE event sync**      | Redis (Pub/Sub)      | Broadcast order completion events across API replicas on K3s                                      |
| **Primary database**    | RDS (PostgreSQL)     | Store tenants, users, movies, rooms, showtimes, and orders                                        |
| **Seat state store**    | DynamoDB             | Atomic seat state updates (`AVAILABLE` -> `SOLD` -> `CHECKED_IN`) to block double-selling & reuse |
| **Booking queue**       | SQS FIFO (+ DLQ)     | Order competing requests per seat, deduplicate messages, and hold failed items for inspection     |
| **Ticket worker**       | Lambda (outside VPC) | Update seat state, generate QR PNGs, upload passes, send emails, and trigger SSE callbacks        |
| **Email service**       | SES                  | Send HTML confirmation emails with inline CID QR images                                           |
| **Infrastructure**      | Terraform            | Provision and manage all AWS resources (including EC2 K3s bootstrap) as code                      |

## Monitoring & Load Testing

- **OpenTelemetry:** End-to-end traces from API -> booking queue -> ticket worker -> seat state store / pass storage / email -> SSE callback.
- **Prometheus & Grafana:** Run on both local Docker Compose and K3s to track API latency, seat contention, queue / dead-letter queue depth, worker errors, and issued tickets.
- **k6:** Simulate concurrent users competing for a limited showtime and verify primary database / seat state store consistency to confirm zero double-sold seats.
