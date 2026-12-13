---
name: erp-next-interview
description: Start or resume an ERP Next discovery interview for a new client or business. Gather requirements conversationally, fill the cahier des charges and capture the client's charte graphique for kickoff. Use for a new client interview, entretien client, or drafting a client ERP brief.
---

# Client interview

Run the interview in the user's language. Draft the cahier des charges in French unless
they prefer another language. The owner may answer for the client. This is a local working
session. Leave GitHub, repositories, sync and outreach to their respective authorized steps.

## Start or resume

- Use the client name, notes and files already supplied. With no context, open with one
  question such as « Comment s’appelle l’entreprise et que fait-elle au quotidien ? »
  Wait for the answer. Ask one focused question per turn and follow the client's vocabulary.
- From the ERP Next root containing this skill, run `node scripts/interview.mjs <client-slug>`.
  Use a stable, distinct lowercase slug. Look for the matching draft before choosing a new
  one. If names collide, confirm which business or project is intended before reading its notes.
  The command returns paths to a private draft and a brand manifest. On resume, read them
  and continue from the last open question. Never mix two clients' information.
- After each answer, update the draft in place. Replace prompts with short confirmed facts.
  Preserve corrections, stable requirement IDs, unresolved questions, who can answer and
  the next question. Record no credentials, actual customer records or sensitive samples.
  Show the draft link early, on pause and at handoff. Let the owner skip, correct or resume.

## Discover the business

1. Establish the problem, success measure and first release. Ask early about the visual
   identity as described below. Use existing documents to skip answered questions.
2. Walk through one actual transaction from trigger to outcome. Follow the business.
   For example, a workshop may need deposits, repairs and collection, while a wholesaler
   may split deliveries across warehouses. Ask who does each step, which data changes,
   who can approve or undo it and what happens on failure. Repeat for distinct workflows.
3. Turn each testable outcome into a stable `CDC-01`, `CDC-02`, … row with role, need,
   observable acceptance example, release, priority and prerequisites. Propose priorities
   for confirmation. Capture scope exclusions, reports, imports, integrations, money rules,
   languages, volumes, devices, hosting, privacy and acceptance scenarios where relevant.
   Leave unanswered technical decisions with the right person. Keep the conversation practical.
4. Summarize decisions between topics. Reconcile conflicting facts before treating them
   as settled. On pause, save progress and give the exact resume command with the slug.

## Visual identity

Ask explicitly unless already answered. « Avez-vous une charte graphique à appliquer à
l’ERP, ou seulement certains éléments comme un logo, des couleurs ou une police ? »

- **Full or partial** — ask for the guide or reference, logo variants, colour values,
  typography, approved web assets and usage rules. Inspect supplied files. Record versions,
  constraints, allowed surfaces and adaptations for contrast and small screens. Distinguish
  approved values from suggested adaptations. Confirm what may ship in the browser.
- **Pending** — record what is missing and who supplies it. Identify affected requirements.
- **None** — ask whether to retain the neutral starter or review a proposed look. Leave
  the starter neutral until a direction is approved.
- Use the [visual identity handoff](../../../docs/BRANDING.md) to fill the manifest beside
  the draft. Keep originals and private references outside the approved asset folder.
  Include a testable identity requirement when branding is requested.

## Handoff

Review the filled document with the owner. Give the draft path, current scope, missing
inputs, affected requirements and visual decisions. Record approval only when given.
If the owner requests kickoff, pass this draft and its matching manifest to the
[kickoff skill](../erp-next-kickoff/SKILL.md). Preserve the requirement IDs and answers.
A completed interview by itself never creates a client repository or issues.
