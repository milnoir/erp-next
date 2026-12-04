#!/usr/bin/env python3
"""Validate repository skill packages without importing or executing their helpers."""

import argparse
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlparse

try:
    import yaml
except ImportError:
    sys.exit("Install validation dependencies: python -m pip install -r scripts/requirements-skills.txt")


class UniqueLoader(yaml.SafeLoader):
    """Reject duplicate mapping keys that otherwise silently replace metadata."""


def unique_mapping(loader, node, deep=False):
    result = {}
    for key_node, value_node in node.value:
        key = loader.construct_object(key_node, deep=deep)
        if key in result:
            raise ValueError(f"Duplicate YAML key: {key}")
        result[key] = loader.construct_object(value_node, deep=deep)
    return result


UniqueLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, unique_mapping)


def validate(root):
    root = root.resolve()
    skills_root = root / ".agents/skills"
    errors, names = [], set()
    if not skills_root.is_dir():
        return [f"No skills directory: {skills_root}"], 0
    folders = sorted(path for path in skills_root.iterdir() if path.is_dir())
    if not folders:
        return ["No project skills found"], 0
    for folder in folders:
        try:
            skill = folder / "SKILL.md"
            if not folder.resolve().is_relative_to(root):
                raise ValueError("Skill directory points outside the repository")
            content = skill.read_text(encoding="utf-8")
            match = re.match(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|$)", content, re.S)
            if not match:
                raise ValueError("Missing YAML frontmatter")
            meta = yaml.load(match.group(1), Loader=UniqueLoader)
            if not isinstance(meta, dict):
                raise ValueError("Frontmatter must be a mapping")
            name, description = meta.get("name"), meta.get("description")
            if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name) or len(name) > 64:
                raise ValueError("Name must use lowercase hyphenated words, at most 64 characters")
            if name in names:
                raise ValueError(f"Duplicate skill name: {name}")
            names.add(name)
            if name != folder.name:
                raise ValueError("Skill name must match its directory")
            if not isinstance(description, str) or not description.strip() or len(description) > 1024:
                raise ValueError("Description must be a nonempty string of at most 1024 characters")
            if not content[match.end():].strip():
                raise ValueError("Skill instructions are empty")
            for path in folder.rglob("*"):
                if path.is_symlink() and (not path.exists() or not path.resolve().is_relative_to(root)):
                    raise ValueError(f"Nonportable symlink: {path.relative_to(folder)}")
            for target in re.findall(r"\[[^\]]+\]\(([^)]+)\)", content[match.end():]):
                if urlparse(target).scheme or target.startswith("#"):
                    continue
                target = unquote(target.split("#")[0])
                resolved = (folder / target).resolve()
                if not resolved.is_relative_to(root) or not resolved.exists():
                    raise ValueError(f"Missing or external local reference: {target}")
            agent = folder / "agents/openai.yaml"
            if agent.exists():
                config = yaml.load(agent.read_text(encoding="utf-8"), Loader=UniqueLoader)
                if not isinstance(config, dict):
                    raise ValueError("Agent metadata must be a mapping")
                implicit = config.get("policy", {}).get("allow_implicit_invocation", True)
                if not isinstance(implicit, bool):
                    raise ValueError("allow_implicit_invocation must be a boolean")
                prompt = config.get("interface", {}).get("default_prompt")
                if prompt is not None and (not isinstance(prompt, str) or f"${name}" not in prompt):
                    raise ValueError("Default prompt must mention this skill by $name")
            check_claude_entry(root, folder, meta)
        except (OSError, UnicodeError, ValueError, TypeError, AttributeError, yaml.YAMLError) as exc:
            errors.append(f"{folder.name}: {exc}")
    claude_root = root / ".claude/skills"
    if claude_root.is_dir():
        for entry in sorted(path for path in claude_root.glob("{{PROJECT_SLUG}}-*") if path.is_dir()):
            if not (skills_root / entry.name).is_dir():
                errors.append(f"{entry.name}: Claude Code entry point has no canonical package in .agents/skills")
    return errors, len(folders)


def check_claude_entry(root, folder, meta):
    """Claude Code only discovers .claude/skills; each package needs a matching pointer there."""
    entry = root / ".claude/skills" / folder.name / "SKILL.md"
    if not entry.is_file():
        raise ValueError("Missing Claude Code entry point .claude/skills/<name>/SKILL.md")
    content = entry.read_text(encoding="utf-8")
    match = re.match(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|$)", content, re.S)
    entry_meta = yaml.load(match.group(1), Loader=UniqueLoader) if match else None
    if not isinstance(entry_meta, dict) or any(entry_meta.get(k) != meta.get(k) for k in ("name", "description")):
        raise ValueError("Claude Code entry point name/description must match the canonical skill")
    canonical = f"../../../.agents/skills/{folder.name}/SKILL.md"
    if f"]({canonical})" not in content[match.end():]:
        raise ValueError(f"Claude Code entry point must link to {canonical}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    errors, count = validate(args.root)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Validated {count} project skills.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
