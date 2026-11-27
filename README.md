# FAKT

### AI-Powered Electoral Misinformation Intelligence Platform

**Tagline:** Investigate. Verify. Know the Facts.

FAKT is an AI-powered platform designed to help citizens, journalists,
researchers, and election-monitoring organisations investigate
suspicious electoral information.

Users can submit text, images, videos, documents, or URLs. FAKT analyses
the submitted material, extracts verifiable claims, searches relevant
sources, compares the claims with available evidence, and produces an
explainable assessment with links to supporting material.

FAKT is being developed for the **AI4Elections Hackathon 2026**. Its
focus is responsible, evidence-led electoral information
verification---not political persuasion or automated accusations.

> **Important:** FAKT is an investigative aid, not an authority that can
> declare every claim true or false. Its assessments depend on the
> quality, relevance, and freshness of available evidence. When evidence
> is insufficient or conflicting, FAKT should say so.

------------------------------------------------------------------------

## Table of Contents

-   [The Problem](#the-problem)
-   [Our Solution](#our-solution)
-   [How FAKT Works](#how-fakt-works)
-   [Core Features](#core-features)
-   [Assessment Labels](#assessment-labels)
-   [Technology Stack](#technology-stack)
-   [System Architecture](#system-architecture)
-   [Planned Repository Structure](#planned-repository-structure)
-   [Getting Started](#getting-started)
-   [Environment Variables](#environment-variables)
-   [API Overview](#api-overview)
-   [Responsible AI, Safety, and
    Privacy](#responsible-ai-safety-and-privacy)
-   [Development Roadmap](#development-roadmap)
-   [Contributing](#contributing)
-   [Disclaimer](#disclaimer)

------------------------------------------------------------------------

## The Problem

During election periods, misleading information can spread quickly
through social media, messaging platforms, websites, and other channels.
Examples include:

-   False announcements about election dates or procedures.
-   Old photographs or videos shared as if they show current events.
-   Edited images and videos presented without context.
-   Impersonation of electoral institutions.
-   Misleading claims about candidates, polling locations, or election
    activities.
-   Unverified reports circulated before they can be independently
    checked.

People often lack the time, tools, or reliable sources needed to
investigate these claims. A simple AI-generated answer is not enough:
users need to understand **what was checked, which sources were
consulted, and why an assessment was reached**.

## Our Solution

FAKT brings claim analysis, source discovery, media inspection, and
evidence comparison into one investigation workflow.

Rather than relying on an AI model's unsupported opinion, FAKT aims to
connect each assessment to traceable evidence. It distinguishes between
evidence that supports a claim, evidence that contradicts it, and
situations where the available information is not enough to reach a
conclusion.

### Who FAKT is for

-   **Citizens** who want to check suspicious electoral messages before
    sharing them.
-   **Journalists and fact-checkers** who need help finding relevant
    material and organising evidence.
-   **Election observers and civil society organisations** that
    investigate public claims and reports.
-   **Researchers** studying electoral information and misinformation
    trends.

------------------------------------------------------------------------

## How FAKT Works

A typical investigation follows these stages:

1.  **Submit information**\
    A user submits text, an image, a video, a document, or a URL.

2.  **Process the submission**\
    FAKT identifies the input type, extracts readable text, and prepares
    media for analysis.

3.  **Extract factual claims**\
    The language-processing component identifies checkable claims, named
    entities, dates, locations, and relevant context.

4.  **Find relevant sources**\
    The retrieval component searches configured sources, prioritising
    authoritative and relevant material such as official electoral
    publications and credible reporting.

5.  **Analyse media where applicable**\
    Image and video processing can extract text, inspect metadata,
    identify visual content, and search for similar material in
    available reference collections.

6.  **Compare claims with evidence**\
    The evidence-analysis component assesses whether retrieved material
    supports, contradicts, or contextualises each claim. It also
    identifies gaps and conflicting evidence.

7.  **Generate an investigation report**\
    FAKT presents an assessment, a plain-language explanation, source
    links, relevant excerpts, timestamps where available, and
    limitations.

8.  **Allow human review**\
    Sensitive, uncertain, or high-impact cases can be referred for
    review. A reviewer can add context or correct an automated analysis.

``` text
                    USER SUBMISSION
                           |
                           v
                  INPUT PROCESSING
                           |
                           v
                    CLAIM EXTRACTION
                           |
                 +---------+---------+
                 |                   |
                 v                   v
          SOURCE RETRIEVAL      MEDIA ANALYSIS
                 |                   |
                 +---------+---------+
                           |
                           v
                  EVIDENCE COMPARISON
                           |
                           v
                  REPORT GENERATION
                           |
                           v
                 EXPLAINABLE RESULT
                           |
                           v
                   HUMAN REVIEW
                    (when needed)
```

------------------------------------------------------------------------

## Core Features

The features below describe the intended product scope. Features should
be marked as implemented in the application only after they have been
built and tested.

### 1. Multimodal Submission

Users can submit different kinds of electoral information:

-   Text copied from messages or social media posts.
-   Images and screenshots.
-   Videos.
-   Publicly accessible URLs.
-   PDF and other supported documents.

The application validates uploads, enforces file-size and type limits,
and processes files safely.

### 2. AI-Powered Claim Extraction

FAKT identifies the factual statements that can be investigated.

It aims to extract:

-   The main claim.
-   People and organisations mentioned.
-   Dates and locations.
-   Relevant events.
-   The type of claim.
-   Search queries that can help locate evidence.

Breaking a long message into individual claims helps avoid treating a
complicated post as one indivisible statement.

### 3. Intelligent Source Retrieval

FAKT searches configured sources for material relevant to the extracted
claims.

Potential source categories include:

-   Official electoral institution publications.
-   Government and public-sector announcements.
-   Electoral laws, regulations, and public documents.
-   Established news organisations.
-   Reputable fact-checking organisations.
-   Other relevant, attributable public sources.

Sources are assessed using factors such as authority, relevance,
publication date, and directness. A source's presence in search results
does not automatically make it reliable.

### 4. Evidence-Based Claim Analysis

FAKT compares each claim with retrieved evidence and identifies whether
the evidence:

-   Supports the claim.
-   Contradicts the claim.
-   Adds important context.
-   Is insufficient to establish the claim.

The report should explain the relationship between the evidence and the
claim. It should not produce a confident verdict when the evidence is
weak, outdated, unrelated, or conflicting.

### 5. Image Investigation

For image submissions, the planned pipeline can include:

-   Optical Character Recognition (OCR) to extract visible text.
-   Image metadata inspection where metadata is available.
-   Visual content analysis.
-   Perceptual-hash or embedding-based similarity search against
    available reference images.
-   Identification of possible editing or manipulation indicators.

These checks can help investigators find leads, but they cannot
independently prove that an image is authentic or manipulated.

### 6. Video Investigation

For supported video submissions, FAKT can:

-   Extract selected frames.
-   Transcribe available audio.
-   Extract visible text.
-   Analyse selected frames for relevant visual content.
-   Search for similar frames in available reference collections.
-   Compare the video's claims with retrieved public information.

Video analysis should report which frames and audio segments were
examined. It should not imply that every second of a video has been
verified if only selected frames were processed.

### 7. Evidence-Linked Investigation Reports

Each report is designed to include:

-   The submitted material.
-   Extracted claims.
-   Overall assessment.
-   Plain-language explanation.
-   Supporting and contradicting evidence.
-   Source names and links.
-   Publication dates, where available.
-   Relevant excerpts.
-   Confidence or evidence-strength indicators.
-   Limitations and unresolved questions.

Users should be able to open the original sources and inspect the
evidence themselves.

### 8. Investigation History

Authenticated users can view previous investigations, their processing
status, and generated reports. Access controls should ensure that
private submissions are not visible to other users.

### 9. Analytics Dashboard

A dashboard can summarise platform activity, including:

-   Number of investigations submitted.
-   Investigations by input type.
-   Assessment-label distribution.
-   Common claim categories.
-   Processing status.
-   Trends over time.

Dashboard statistics must be calculated from actual platform records.
They must not be presented as national election statistics or as proof
of the prevalence of misinformation.

### 10. Human Review

A reviewer workflow can allow authorised people to:

-   Inspect the original submission.
-   Review extracted claims.
-   Open the cited sources.
-   Correct extraction errors.
-   Add context or notes.
-   Record a review outcome.

Automated assessments and human-reviewed conclusions should be clearly
distinguished.

------------------------------------------------------------------------

## Assessment Labels

FAKT should use careful, evidence-based labels rather than forcing every
investigation into a true-or-false result.

  -----------------------------------------------------------------------
  Label                               Meaning
  ----------------------------------- -----------------------------------
  **Supported by Evidence**           The available reliable evidence
                                      supports the claim.

  **Contradicted by Evidence**        Relevant, reliable evidence
                                      conflicts with the claim.

  **Misleading / Missing Context**    The material may contain a factual
                                      element but omits or distorts
                                      important context.

  **Inconclusive**                    There is not enough reliable
                                      evidence to reach a responsible
                                      conclusion.

  **Under Review**                    The investigation needs additional
                                      checks or human review.
  -----------------------------------------------------------------------

An unusual image, a suspicious account, a missing official statement, or
disagreement between sources is not by itself proof that a claim is
false.

------------------------------------------------------------------------

## Technology Stack

The stack below is selected to balance AI capability, development speed,
maintainability, and ease of deployment during a hackathon.

  -----------------------------------------------------------------------
  Layer                   Technology              Purpose
  ----------------------- ----------------------- -----------------------
  Frontend                **Next.js +             Responsive web
                          TypeScript**            application and
                                                  dashboard

  UI                      **Tailwind CSS +        Consistent, accessible
                          shadcn/ui**             interface

  Backend API             **Python + FastAPI**    Investigation APIs and
                                                  application logic

  Data validation         **Pydantic**            Validated request and
                                                  response schemas

  Main database           **PostgreSQL**          Users, submissions,
                                                  claims, sources, and
                                                  reports

  Vector search           **pgvector**            Semantic retrieval of
                                                  evidence

  Background jobs         **Celery + Redis**      Asynchronous media and
                                                  investigation tasks

  File storage            **Supabase Storage**    Uploaded files and
                                                  processed media

  Authentication          **Supabase Auth**       User authentication and
                                                  session management

  LLM integration         **Provider-agnostic     Claim extraction,
                          model adapter**         structured analysis,
                                                  and report drafting

  Embeddings              **Sentence Transformers Semantic
                          or a hosted embedding   representations for
                          model**                 retrieval

  Web search              **A search API such as  Discovery of relevant
                          Tavily or Brave         public sources
                          Search**                

  OCR                     **PaddleOCR**           Text extraction from
                                                  images

  Image/video processing  **OpenCV + FFmpeg**     Image inspection and
                                                  video frame extraction

  Speech-to-text          **Whisper**             Transcription of
                                                  supported audio

  Image similarity        **Perceptual hashing +  Finding visually
                          CLIP embeddings**       similar reference
                                                  material

  Testing                 **Pytest + Playwright** Backend and end-to-end
                                                  tests

  Deployment              **Vercel + Render, with Hackathon-friendly
                          Supabase and Redis      deployment
                          hosting**               
  -----------------------------------------------------------------------

### Why this combination?

-   **Next.js and TypeScript** provide a productive foundation for a
    polished web application.
-   **FastAPI** works naturally with Python's AI, NLP, and
    computer-vision ecosystem.
-   **PostgreSQL with pgvector** keeps structured records and vector
    search in one database, reducing infrastructure complexity.
-   **Celery and Redis** allow longer investigations and
    media-processing jobs to run outside normal HTTP requests.
-   **Supabase** provides managed PostgreSQL, authentication, and file
    storage, reducing the amount of infrastructure the team must
    maintain.
-   **OpenCV, FFmpeg, PaddleOCR, and Whisper** cover practical
    media-processing needs without requiring a custom model for every
    task.

For the hackathon, start with text investigations and evidence
retrieval. Add image and video processing as separate capabilities once
the core workflow is reliable. Avoid trying to train a large model from
scratch within the competition timeline.

------------------------------------------------------------------------

## System Architecture

FAKT is organised into a frontend, an API backend, an asynchronous
processing layer, and data services.

### Frontend

The Next.js application provides:

-   Landing page.
-   User authentication.
-   Investigation submission form.
-   Investigation progress view.
-   Investigation report page.
-   Investigation history.
-   Analytics dashboard.
-   Reviewer interface.

### Backend

The FastAPI service handles:

-   Authentication and authorisation checks.
-   Submission validation.
-   Claim extraction.
-   Investigation orchestration.
-   Source retrieval.
-   Evidence analysis.
-   Report generation.
-   Database operations.

### Investigation pipeline

The pipeline is divided into specialised components:

1.  **Claim extraction component** --- converts submitted content into
    structured, checkable claims.
2.  **Source retrieval component** --- discovers and retrieves relevant
    public material.
3.  **Media analysis component** --- processes images, documents, and
    video where supported.
4.  **Evidence analysis component** --- compares claims with retrieved
    evidence.
5.  **Report component** --- creates a structured, source-linked
    investigation report.

These components can use LLMs where language understanding is needed,
but deterministic code should handle validation, permissions, file
processing, source metadata, and other tasks that do not require an LLM.

### Data layer

-   PostgreSQL stores application records.
-   pgvector stores and searches evidence embeddings.
-   Supabase Storage stores uploaded and processed files.
-   Redis manages background-job queues and short-lived task state.

### Important engineering principle

The system should store the original source URL, retrieval timestamp,
publication date when known, relevant excerpt, and source metadata for
every evidence item. This makes investigations easier to reproduce and
review.

------------------------------------------------------------------------

## Planned Repository Structure

``` text
fakt/
|
├── frontend/
│   ├── app/
│   │   ├── dashboard/
│   │   ├── investigate/
│   │   ├── reports/
│   │   ├── history/
│   │   └── review/
│   ├── components/
│   ├── hooks/
│   ├── lib/
│   ├── types/
│   └── public/
|
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   └── routes/
│   │   ├── core/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   │   ├── claim_extraction/
│   │   │   ├── source_retrieval/
│   │   │   ├── evidence_analysis/
│   │   │   ├── media_analysis/
│   │   │   └── report_generation/
│   │   ├── workers/
│   │   └── main.py
│   ├── tests/
│   └── requirements.txt
|
├── docs/
│   ├── architecture.md
│   └── api.md
|
├── .env.example
├── .gitignore
└── README.md
```

This is a proposed structure. It can be adjusted as implementation
develops.

------------------------------------------------------------------------

## Getting Started

### Prerequisites

Install the following before starting development:

-   Node.js (LTS version).
-   Python 3.11 or later.
-   Git.
-   Access to a PostgreSQL database with the pgvector extension.
-   A Redis instance.
-   Supabase project for authentication and file storage.
-   API credentials for the selected LLM and search providers.

### 1. Clone the repository

``` bash
git clone https://github.com/YOUR_USERNAME/fakt.git
cd fakt
```

### 2. Set up the backend

``` bash
cd backend

python -m venv venv
```

Activate the environment:

**Linux / macOS**

``` bash
source venv/bin/activate
```

**Windows**

``` bash
venv\Scripts\activate
```

Install dependencies:

``` bash
pip install -r requirements.txt
```

Start the FastAPI development server:

``` bash
uvicorn app.main:app --reload
```

The API will be available at:

``` text
http://localhost:8000
```

FastAPI interactive documentation:

``` text
http://localhost:8000/docs
```

### 3. Set up the frontend

Open another terminal:

``` bash
cd frontend
npm install
npm run dev
```

The frontend will be available at:

``` text
http://localhost:3000
```

### 4. Configure background processing

Start Redis and run the Celery worker using the worker application
configured by the project:

``` bash
celery -A app.workers.celery_app worker --loglevel=info
```

The exact Celery import path should match the implementation.

------------------------------------------------------------------------

## Environment Variables

Create a `.env` file in the appropriate application directory. Never
commit real credentials.

Example backend configuration:

``` env
APP_ENV=development
APP_SECRET_KEY=replace_with_a_secure_random_value

DATABASE_URL=postgresql://user:password@localhost:5432/fakt
REDIS_URL=redis://localhost:6379/0

SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_STORAGE_BUCKET=

LLM_PROVIDER=
LLM_API_KEY=
LLM_MODEL=

EMBEDDING_PROVIDER=
EMBEDDING_MODEL=

SEARCH_PROVIDER=
SEARCH_API_KEY=

MAX_UPLOAD_SIZE_MB=25
```

Example frontend configuration:

``` env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

Use server-side environment variables for privileged credentials. Never
expose a Supabase service-role key, LLM API key, search API key, or
application secret through a `NEXT_PUBLIC_` variable.

------------------------------------------------------------------------

## API Overview

The following endpoints describe the intended API design. They are not a
claim that every endpoint has already been implemented.

  --------------------------------------------------------------------------------------
  Method                  Endpoint                               Purpose
  ----------------------- -------------------------------------- -----------------------
  `POST`                  `/api/v1/investigations`               Submit content for
                                                                 investigation

  `GET`                   `/api/v1/investigations/{id}`          Retrieve investigation
                                                                 status and details

  `GET`                   `/api/v1/investigations/{id}/report`   Retrieve the generated
                                                                 report

  `GET`                   `/api/v1/investigations`               List the authenticated
                                                                 user's investigations

  `POST`                  `/api/v1/investigations/{id}/review`   Submit an authorised
                                                                 human review

  `GET`                   `/api/v1/analytics/overview`           Retrieve dashboard
                                                                 statistics

  `GET`                   `/api/v1/health`                       Check API health
  --------------------------------------------------------------------------------------

Long-running investigations should return a task or investigation ID
immediately. The frontend can then poll for status or use server-sent
events when that functionality is implemented.

------------------------------------------------------------------------

## Responsible AI, Safety, and Privacy

Electoral information is sensitive. FAKT is designed around the
following principles.

### Evidence before conclusions

Every assessment should be grounded in identifiable evidence. The system
should provide source links and relevant excerpts rather than relying on
unsupported model-generated statements.

### Uncertainty is acceptable

FAKT must be able to return an inconclusive result. It should never
invent evidence or force a verdict when reliable information is
unavailable.

### Nonpartisan operation

FAKT is intended to assess factual claims consistently, regardless of
the political party, candidate, or institution involved. It must not be
used for political persuasion, voter manipulation, or partisan
targeting.

### Human oversight

High-impact or uncertain investigations should be available for human
review. Automated findings must be clearly labelled as automated.

### Privacy and data protection

-   Collect only the information needed to perform an investigation.
-   Restrict access to private submissions and reports.
-   Avoid exposing personal information in public reports.
-   Apply file-type and file-size validation.
-   Scan and safely process uploaded files.
-   Define retention and deletion policies.
-   Protect API credentials and user sessions.

### Safe source retrieval

Public URLs and uploaded files are untrusted input. Retrieval and
processing services should defend against server-side request forgery
(SSRF), malicious files, unsafe redirects, oversized downloads, and
other common security risks. Only permitted public sources should be
accessed.

### No unsupported deepfake claims

Image and video forensic tools provide indicators, not certainty. FAKT
should not label media as AI-generated or manipulated based on a single
detector score.

------------------------------------------------------------------------

## Development Roadmap

The development plan prioritises a working end-to-end product before
adding more advanced capabilities.

### Phase 1 --- Core MVP

-   [ ] Project setup and application configuration.
-   [ ] User interface and authentication.
-   [ ] Text and URL submission.
-   [ ] Claim extraction.
-   [ ] Search and source retrieval.
-   [ ] Evidence comparison.
-   [ ] Evidence-linked investigation reports.
-   [ ] Investigation history.
-   [ ] Basic automated tests.

### Phase 2 --- Multimodal Investigation

-   [ ] Image upload and processing.
-   [ ] OCR and image metadata inspection.
-   [ ] Image similarity search.
-   [ ] Video upload and frame extraction.
-   [ ] Audio transcription.
-   [ ] Media investigation reports.

### Phase 3 --- Intelligence and Review

-   [ ] Source authority registry.
-   [ ] Improved evidence ranking.
-   [ ] Human review workflow.
-   [ ] Investigation analytics.
-   [ ] Public, privacy-safe intelligence explorer.
-   [ ] Performance, security, and reliability improvements.

### Phase 4 --- Deployment and Evaluation

-   [ ] Production deployment.
-   [ ] End-to-end testing.
-   [ ] Evaluation using labelled test cases.
-   [ ] False-positive and false-negative analysis.
-   [ ] Documentation and demonstration scenarios.

------------------------------------------------------------------------

## Contributing

Contributions, suggestions, bug reports, and feedback are welcome.

If you would like to contribute:

1.  Fork the repository.
2.  Create a feature branch.
3.  Make your changes.
4.  Add or update tests where appropriate.
5.  Submit a pull request with a clear explanation of the changes.

Please do not submit private information, real voters' personal data, or
unverified allegations about identifiable people as test data. Use
synthetic or appropriately authorised datasets.

------------------------------------------------------------------------

## Disclaimer

FAKT is an independent technology project developed for electoral
information investigation and civic integrity. It is not an official
product of INEC or any government institution.

FAKT does not determine election outcomes, certify election results, or
replace professional journalism, official announcements, or independent
human verification. Its reports are investigative aids based on the
sources and evidence available at the time of analysis.

**FAKT --- Investigate. Verify. Know the Facts.**
