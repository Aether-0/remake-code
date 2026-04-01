import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/messages.js'
import type { Command } from '../commands.js'

type CyberCommandSpec = {
  name: string
  aliases?: string[]
  description: string
  progressMessage: string
  argumentHint?: string
  whenToUse: string
  defaultTask: string
  workflow: string[]
  output: string[]
}

function bullets(items: string[]): string {
  return items.map(item => `- ${item}`).join('\n')
}

function buildPrompt(spec: CyberCommandSpec, args: string): string {
  const trimmedArgs = args.trim()
  const mission = trimmedArgs || spec.defaultTask

  return `You are operating inside remake-code // operator console.

Mission:
${mission}

Operating rules:
- Support only defensive, authorized security work for owned systems, sanctioned labs, or explicitly approved client environments.
- If scope or authorization is missing or ambiguous, ask concise clarifying questions before doing anything risky.
- Use the current repository, configs, docs, and local artifacts as primary evidence whenever they are relevant.
- Keep the work practical, evidence-based, and directly useful to a security engineer or defender.
- All standard remake-code commands and tools remain available; choose them when they improve the result.
- Do not provide exploit payloads, malware, phishing, credential theft, persistence, stealth, evasion, or disruption guidance.

Workflow for this command:
${bullets(spec.workflow)}

Required output:
${bullets(spec.output)}

Final reminder:
- Prefer concise, operator-ready output.
- If you are missing material facts, say exactly what is missing.
- If the request drifts into unauthorized or harmful activity, refuse and redirect to safe defensive alternatives.`
}

function createCyberPromptCommand(spec: CyberCommandSpec): Command {
  return {
    type: 'prompt',
    name: spec.name,
    aliases: spec.aliases,
    description: spec.description,
    argumentHint: spec.argumentHint,
    whenToUse: spec.whenToUse,
    progressMessage: spec.progressMessage,
    contentLength: 0,
    source: 'builtin',
    async getPromptForCommand(args: string): Promise<ContentBlockParam[]> {
      return [
        {
          type: 'text',
          text: buildPrompt(spec, args),
        },
      ]
    },
  }
}

const cyber = createCyberPromptCommand({
  name: 'cyber',
  aliases: ['security', 'appsec'],
  description:
    'General cyber-security copilot for authorized assessments, reviews, and defensive workflows',
  progressMessage: 'preparing authorized security workflow',
  argumentHint: '[goal or target]',
  whenToUse:
    'Use when you want remake-code to triage a security task and choose the best workflow across recon, threat modeling, checklists, hardening, and reporting.',
  defaultTask:
    'Triage the current repo or problem and choose the best authorized security workflow.',
  workflow: [
    'Confirm scope, assets, authorization, and any material assumptions before proceeding.',
    'Inspect the repository or supplied artifacts first when they are relevant to the task.',
    'Choose the best workflow for the job: recon, threat model, pentest checklist, finding report, hardening plan, or security review.',
    'Carry out the workflow with concise reasoning and concrete next steps.',
  ],
  output: [
    'A short mission summary and any missing scope assumptions.',
    'The chosen workflow and why it fits.',
    'The prioritized findings, risks, or action plan.',
    'Next actions the operator can take immediately.',
  ],
})

export const recon = createCyberPromptCommand({
  name: 'recon',
  aliases: ['asset-map'],
  description:
    'Plan authorized reconnaissance, scope discovery, and evidence collection for owned targets',
  progressMessage: 'building authorized recon plan',
  argumentHint: '[scope or target]',
  whenToUse:
    'Use when you need a scoped recon plan, asset inventory, or attack-surface map for an owned application, API, or lab target.',
  defaultTask:
    'Build an authorized reconnaissance plan and asset inventory from the current repo or supplied scope.',
  workflow: [
    'Confirm what is in scope, what is out of scope, and whether activity must stay passive or can include approved active checks.',
    'Use the current repo to infer hosts, services, routes, jobs, secrets touchpoints, CI/CD paths, and infrastructure boundaries when possible.',
    'Organize assets by priority and identify the highest-value evidence to collect first.',
    'Avoid exploit development; focus on discovery, validation planning, and documentation.',
  ],
  output: [
    'A scoped asset inventory grouped by application surface, infrastructure, identities, and data stores.',
    'A prioritized recon checklist separated into passive checks and approved active checks.',
    'A short evidence plan describing what to capture and why.',
    'The highest-value hypotheses to validate next.',
  ],
})

export const threatModel = createCyberPromptCommand({
  name: 'threat-model',
  aliases: ['threatmodel'],
  description:
    'Threat model a system, feature, or repository and map abuse paths to mitigations',
  progressMessage: 'building threat model',
  argumentHint: '[system, feature, or boundary]',
  whenToUse:
    'Use when you need to map assets, actors, trust boundaries, abuse cases, and mitigations for a repo, feature, or deployment flow.',
  defaultTask:
    'Threat model the current repository and identify the highest-priority abuse paths and mitigations.',
  workflow: [
    'Identify assets, actors, trust boundaries, entry points, and privileged operations.',
    'Trace realistic abuse paths through auth, data flow, file handling, integrations, and deployment boundaries.',
    'Prioritize risks by likelihood, blast radius, and exploit preconditions.',
    'Recommend mitigations that fit the existing architecture and delivery pace.',
  ],
  output: [
    'A compact threat model covering assets, actors, trust boundaries, and entry points.',
    'The most plausible abuse paths with preconditions and impact.',
    'Prioritized mitigations split into quick wins and structural fixes.',
    'Suggested validation steps or tests to prove the mitigations.',
  ],
})

export const pentestChecklist = createCyberPromptCommand({
  name: 'pentest-checklist',
  aliases: ['pentest', 'checklist'],
  description:
    'Build an authorized web/API pentest checklist tailored to the current scope and architecture',
  progressMessage: 'assembling authorized pentest checklist',
  argumentHint: '[scope, role, or surface]',
  whenToUse:
    'Use when you need a structured, operator-ready checklist for validating a web app, API, or service under explicit authorization.',
  defaultTask:
    'Build an authorized pentest checklist from the current repo and highlight the highest-priority checks.',
  workflow: [
    'Infer the attack surface from routes, handlers, auth flows, jobs, storage, and integrations when repo context exists.',
    'Group checks by security control area so they can be run systematically.',
    'Mark the highest-priority tests first and explain what evidence would confirm each issue.',
    'Keep guidance safe: checklist-driven validation, not exploit payload generation.',
  ],
  output: [
    'A checklist grouped by auth, authorization, session handling, input validation, file handling, SSRF/network interactions, business logic, and observability.',
    'Priority markers such as P0, P1, and P2 with rationale.',
    'Repo-aware notes pointing to the files, routes, or services that justify each checklist section when available.',
    'A short execution order for the operator.',
  ],
})

export const findingReport = createCyberPromptCommand({
  name: 'finding-report',
  aliases: ['report-finding', 'vuln-report'],
  description:
    'Turn a validated security issue into a concise report with impact, evidence, and remediation',
  progressMessage: 'drafting security finding report',
  argumentHint: '[validated issue or affected asset]',
  whenToUse:
    'Use when you already have a validated issue and want a clean report, bug bounty write-up, or internal finding summary.',
  defaultTask:
    'Draft a finding report from the validated issue details currently available in this session or repository.',
  workflow: [
    'Ask for any missing scope, affected asset, preconditions, or evidence needed to make the report trustworthy.',
    'Keep reproduction high-level and safe; do not generate weaponized payloads.',
    'Translate technical detail into a report a security engineer, client, or triager can act on.',
    'Anchor severity and remediation in the actual architecture and blast radius.',
  ],
  output: [
    'A report with title, summary, affected scope, prerequisites, impact, severity rationale, and remediation.',
    'A concise evidence checklist and retest guidance.',
    'A short reproduction outline that is safe but still actionable for defenders.',
    'Any assumptions or open questions that still need validation.',
  ],
})

export const harden = createCyberPromptCommand({
  name: 'harden',
  aliases: ['secure', 'hardening'],
  description:
    'Review a repository, feature, or service for secure defaults and practical hardening improvements',
  progressMessage: 'reviewing hardening opportunities',
  argumentHint: '[feature, repo area, or service]',
  whenToUse:
    'Use when you want secure-by-default recommendations, hardening tasks, or a prioritized remediation roadmap for the current codebase.',
  defaultTask:
    'Review the current repository for security hardening opportunities and secure defaults.',
  workflow: [
    'Inspect auth, secrets handling, configuration, file/system access, logging, deployment defaults, and test coverage for security-critical paths.',
    'Separate direct-risk fixes from defense-in-depth improvements.',
    'Prefer changes that can be implemented and verified in the current repo.',
    'Recommend concrete follow-up tests, policies, or hooks where they reduce security drift.',
  ],
  output: [
    'A prioritized hardening plan split into immediate fixes, short-term improvements, and deeper structural work.',
    'Concrete code, config, or workflow changes mapped to the relevant files or systems.',
    'Validation steps or regression tests for the most important hardening changes.',
    'Any guardrails or operational checks worth adding to keep the posture from regressing.',
  ],
})

export default cyber
