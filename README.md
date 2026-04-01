# remake-code

Terminal-native assistant for coding, operations, and authorized security workflows.

<p align="center">
  <img src="assets/screenshot.png" alt="remake-code screenshot" width="900" />
</p>

## Overview

`remake-code` is a Bun-based terminal agent with a full-screen TUI, command palette, tool calling, MCP integration, and provider-flexible model routing.

This project is centered on:

- clean standalone branding
- OpenAI and Gemini support alongside Anthropic
- security-oriented workflows for authorized use
- local-first setup with persistent provider configuration

## Highlights

- Multi-provider inference: Anthropic, OpenAI, and Gemini
- Persistent provider setup with `/provider` and model discovery with `/models`
- Security workflow commands for recon, threat modeling, hardening, reporting, and security review
- Full command and tool surface remains available
- Built-in TUI, agents, MCP, bridge features, and terminal workflows

## Supported Providers

| Provider | Typical setup |
| --- | --- |
| Anthropic | `/provider setup anthropic <api-key>` |
| OpenAI | `/provider setup openai <api-key> gpt-5.2-codex` |
| Gemini | `/provider setup gemini <api-key> gemini-2.5-pro` |

You can also use environment variables if you prefer.

## Quick Start

### Requirements

- Bun `>= 1.3.11`
- macOS or Linux
- At least one provider credential

Install Bun if needed:

```bash
curl -fsSL https://bun.sh/install | bash
```

### Clone and build

```bash
git clone https://github.com/Aether-0/remake-code.git
cd remake-code
bun install
bun run build
./cli
```

### Full feature build

If you want the fully unlocked build that matches the bundled installer:

```bash
bun run build:dev:full
./cli-dev
```

### Local installer

From a checked-out copy of the repo:

```bash
./install.sh
```

The installer builds the full feature set and symlinks `remake-code` into `~/.local/bin`.

## First Run

Start the app:

```bash
remake-code
```

Then configure a provider inside the CLI:

```text
/provider
/provider setup openai <api-key> gpt-5.2-codex
/provider setup gemini <api-key> gemini-2.5-pro
/provider setup anthropic <api-key>
/models
```

Provider credentials are stored in `~/.claude/providers.env`, and the selected provider/model is persisted in user settings.

## Cyber Workflows

The regular coding and tooling workflow stays intact, and `remake-code` adds built-in security commands for authorized work:

```text
/cyber <goal>
/recon <scope>
/threat-model <system-or-feature>
/pentest-checklist <surface>
/security-review
/finding-report <validated-issue>
/harden <feature-or-service>
```

Use these for owned systems, sanctioned labs, and explicitly approved client environments. This project is intended for authorized security engineering and defensive work, not illegal or destructive use.

## Environment Variable Setup

If you prefer shell configuration instead of `/provider setup`, these paths work:

```bash
# Anthropic
export ANTHROPIC_API_KEY="sk-ant-..."

# OpenAI
export CLAUDE_CODE_USE_OPENAI=1
export OPENAI_API_KEY="sk-..."
export OPENAI_MODEL="gpt-5.2-codex"

# Gemini
export CLAUDE_CODE_USE_GEMINI=1
export GEMINI_API_KEY="..."
export GEMINI_MODEL="gemini-2.5-pro"
```

Common model defaults:

- OpenAI coding: `gpt-5.2-codex`
- OpenAI general: `gpt-5.2`
- Gemini stable: `gemini-2.5-pro`
- Gemini fast: `gemini-2.5-flash`

## Build Modes

| Command | Output | Notes |
| --- | --- | --- |
| `bun run build` | `./cli` | Standard build |
| `bun run build:dev` | `./cli-dev` | Dev-stamped build |
| `bun run build:dev:full` | `./cli-dev` | Full feature build |
| `bun run compile` | `./dist/cli` | Compiled alternative |

Feature examples:

```bash
bun run ./scripts/build.ts --feature=ULTRAPLAN --feature=ULTRATHINK
bun run ./scripts/build.ts --dev --feature=BRIDGE_MODE
```

## Project Layout

- `src/entrypoints/cli.tsx`: CLI entrypoint
- `src/screens/REPL.tsx`: main terminal UI
- `src/commands/`: slash commands and security workflows
- `src/services/api/`: provider adapters and request handling
- `src/components/LogoV2/`: startup banner and branding surfaces
- `src/utils/model/`: provider and model configuration

## Publishing Notes

This repo is cleaned for GitHub upload:

- the public README is repo-facing instead of internal migration notes
- the binary name is `remake-code`
- local `CLAUDE.md` guidance is gitignored
- the installer no longer hardcodes the old repository URL

For a remote GitHub installer after publishing, set `REMAKE_CODE_REPO` to your actual repository URL or update the default in `install.sh`.

## Notes

- Anthropic remains the default provider when no override is configured.
- OpenAI Codex models use the Responses API path.
- OpenAI non-Codex and Gemini use the OpenAI-compatible chat-completions path.
- Non-Anthropic providers currently use a compatibility path rather than Anthropic-style incremental streaming.

See [FEATURES.md](FEATURES.md) for the current feature-flag audit.
