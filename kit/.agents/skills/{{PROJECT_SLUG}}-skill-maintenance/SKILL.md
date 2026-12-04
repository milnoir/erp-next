---
name: {{PROJECT_SLUG}}-skill-maintenance
description: Add, import, update, or remove repository skills for {{PROJECT_NAME}}. Use when the user wants a skill shared through GitHub or asks to maintain the project's skill catalog and supporting resources.
---

# Maintain {{PROJECT_NAME}} project skills

Follow [docs/SKILLS.md](../../../docs/SKILLS.md), the canonical contribution workflow.
Apply it to the requested skill, without copying unrelated personal skills or plugins.

1. Confirm the desired capability and identify an existing skill to update or a focused
   new skill to add. Clarify only when the source or intended behavior is ambiguous.
2. Create a real directory under `.agents/skills/<name>/` containing `SKILL.md` and
   its required resources. Inspect imported instructions, helpers and license; record
   the source revision or snapshot. Use repository-relative references and portable commands.
   Add the matching Claude Code entry point in `.claude/skills/<name>/SKILL.md` with the
   same name and description, forwarding to the canonical package.
3. Keep the entry point small and the description specific. Link substantial references
   for use on demand. Respect AGENTS, the established design/contract documents and the
   user's task scope; a skill does not grant deployment or messaging authorization.
4. State runtime/tool dependencies and a useful fallback when unavailable. A copied
   instruction file cannot install a plugin, connect an account or supply credentials.
5. Run the repository validator and exercise the actual capability from a fresh copy
   or temporary working directory. For instruction-only skills, review an intended
   request and an unrelated request to check routing. Do not invent success evidence.
6. Update the catalog in `docs/SKILLS.md`. Add an AGENTS rule only when it changes
   project-wide routing; do not duplicate the skill body in startup documents.
7. Commit the complete skill and documentation, then push/open a PR according to
   [the development workflow](../../../docs/DEVELOPMENT-WORKFLOW.md). Preserve existing
   authorization. Do not assume a push request authorizes production deployment.

The built-in skill creator can assist when available, but this workflow and the
repository validator do not depend on a personal installation of it. Leave automatic
selection enabled unless the user specifically requests explicit-only invocation.
