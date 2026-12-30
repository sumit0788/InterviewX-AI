# InterviewX AI — Autonomous Adversarial AI Interview Platform

InterviewX AI is an autonomous, multi-agent AI technical interview platform designed for Staff, Principal, and Executive engineering talent. It combines forensic CV truth-mapping, real-time avatar voice interrogation, live engineering crisis simulations, and transparent environmental telemetry.

---

## Key Features & Platform Capabilities

### 1. 15 Core Production Pages
- **Landing Page (`/`)**: High-conversion cyber-aesthetic landing page highlighting adversarial loops and multi-agent deliberation.
- **Candidate Dashboard (`/dashboard`)**: Analytics dashboard with percentile rankings, competency radars, truth indices, and session histories.
- **Resume Upload & Forensic Analysis (`/resume-analysis`)**: Client & server PDF upload with automated claim extraction, technology radar, and user resume vault.
- **Calibration Engine (`/setup/*`)**: 4-stage configuration:
  - Role Selection (`/setup/role`): 10 specialized engineering tracks.
  - Experience Calibration (`/setup/experience`): Entry, Mid, Senior, Staff, Principal, Executive.
  - Target Compensation Package (`/setup/package`): $120k to $1.2M+ total compensation tiers.
  - Duration Allocation (`/setup/duration`): 20, 30, 40, 50, and 60 minutes with strict mathematical sum equality.
  - Configuration Summary (`/setup/summary`): Review blueprints and generate tailored Gemini interview plans.
- **AI Video Interview Room (`/interview/room`)**:
  - Realistic AI Avatar with lip-synchronized speech and human-like facial visemes.
  - Real-time two-way voice conversation (Web Speech API + Web Audio frequency analyzer).
  - Explicit camera and microphone permission authorization modal.
  - Authoritative backend session synchronization with turn-locking to prevent competing AI dialogues.
  - Instant interruption handling (`speechSynthesis.cancel()` + `/api/interview/session/interrupt`).
  - Seamless connection recovery via session ID.
- **Engineering Crisis Simulator (`/interview/crisis-simulation`)**:
  - 9 controlled simulated production incidents (Database Overload, API Latency Spike, Redis Outage, Duplicate Orders, Frontend Deploy Crash, Android Fatal Crash, iOS Memory Leak, AI Hallucination, Kubernetes Pod Failure).
  - Interactive terminal shell, real-time telemetry gauges (CPU, P99 Latency, Error Rate), investigation tools, and 5-dimension rubric scoring.
- **Multi-Agent Panel Assessment (`/assessment/panel`)**:
  - Deliberation by **Tech Lead**, **Software Architect**, and **Hiring Manager**.
  - Side-by-side analysis of genuine engineering disagreements and multi-perspective variance.
- **Resume Truth Map™ (`/assessment/truth-map`)**:
  - Objective 3-tier classification: `Demonstrated`, `Partially demonstrated`, `Not yet demonstrated`.
  - Evidence-linked probes and missing concept tracking.
  - Strict ethical non-accusatory guarantee: **zero candidates classified as dishonest**.
- **Executive Assessment Report (`/assessment/report`)**:
  - Comprehensive dossier combining composite scores, competency radars, coding evaluation, crisis triage performance, panel feedback, environmental audit log, and 4-week roadmap.
- **Interview Replay (`/assessment/replay`)**:
  - Synchronized transcript timestamps, dual-stream simulated video playback, scrubber seeking, and evidence-linked feedback bookmarks.
- **Personalized Skill Bridge Roadmap (`/roadmap`)**:
  - 4-week phased learning curriculum bridging identified technical and architectural gaps.

---

## Architecture

```
                               ┌────────────────────────────────────────┐
                               │           Next.js 16 (Vercel)          │
                               │    Tailwind CSS + shadcn + Motion      │
                               └───────────────────┬────────────────────┘
                                                   │
                  ┌────────────────────────────────┼────────────────────────────────┐
                  ▼                                ▼                                ▼
     ┌────────────────────────┐       ┌────────────────────────┐       ┌────────────────────────┐
     │ Render: Express Server │       │ Render: FastAPI AI Svc │       │   Supabase Platform    │
     │  Sessions & Telemetry  │       │  Gemini & Truth Map    │       │ PostgreSQL + RLS + S3  │
     └────────────────────────┘       └────────────────────────┘       └────────────────────────┘
```

---

## Quickstart & Local Setup

### 1. Prerequisites
- Node.js v24
- npm or pnpm

### 2. Environment Configuration
Copy the template and fill in your keys:
```bash
cp .env.example .env.local
```
Add your `GEMINI_API_KEY` from Google AI Studio and Supabase credentials.

The voice interview engine calls Gemini from the server. Apply
`supabase/migrations/20261126000000_interview_engine_sessions.sql` and set
`SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`) to enable durable,
refresh-safe session storage in production. Local development can use in-memory
sessions when the server-only key is not configured; those sessions do not
survive a server restart. The browser and SSR auth clients use
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`).

### 3. Installation & Run
```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Or build and run production server
npm run build
npm run start
```
The application will be live at `http://localhost:3000`.

---

## Language and Structure

The project is plain JavaScript: `.jsx` for pages and components, `.js` for everything else. The `@/` import alias is set in `jsconfig.json`.

| Folder | What is in it |
|---|---|
| `src/app` | Pages and API routes |
| `src/components` | React components |
| `src/lib` | Logic: interviews, aptitude, coding practice, reports |
| `content` | Sources of the question banks. `npm run build:aptitude-bank` and `npm run build:coding-bank` turn them into `src/lib/*/bank` |
| `tests` | Automated tests. `tests/live` holds checks that need a running server |
| `server` | Optional Express and FastAPI services |

### Where three.js is used
- The interviewer in the interview room (`src/components/avatar`).
- 3D models of solids in the "Cubes and Dice" and "Mensuration: Volume" topics (`src/components/aptitude/solid-scene.js`). A model gives the answer away, so it is offered only after a question is answered, and never during a timed test. `src/lib/aptitude/solids.js` reads the sizes from the question, and `tests/solids.test.mjs` checks every model against the answer key.

---

## Checks

```bash
npm test          # automated tests, no keys needed
npm run lint      # also finds misspelled names
npm run build
```

Live checks need `npm run dev` in another terminal. All except the crisis check call paid services with your keys:

```bash
node tests/live/crisis-simulator.mjs
node tests/live/gemini-integration.mjs
node tests/live/model-selection.mjs
node tests/live/gemini-live-prototype.mjs
node tests/live/stage2-interview-engine.mjs
node tests/live/tavus-api.mjs
```

---

## Production Deployment

Refer to [`DEPLOYMENT.md`](file:///e:/InterviewX%20AI/DEPLOYMENT.md) for full step-by-step instructions:
- **Frontend**: One-click deployment to Vercel with `vercel.json`.
- **Backend Services**: Deploy Express and FastAPI services to Render with `render.yaml`.
- **Database & Storage**: Deploy PostgreSQL tables and storage buckets to Supabase using `supabase/migrations/`.
