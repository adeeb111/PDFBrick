import type { Doc, MindBot, Offer, Reply } from '../index.js';
import type { Models } from './models.js';
import { ASK_MODES, ActionExecutionController, DEFAULT_SETTINGS, IdleStudyController, MIND_TABS, PermissionDeniedError, RuntimePermissionGuard, executeAskMode, modeMeta, needsApproval, normalizeMode, normalizeTab, offersOf, readSettings, requestMicConsent, writeSettings, type ActionExecutionRecord, type ActionRunnerResult, type AskMode, type IdleStudyState, type MicStatus, type MindBotSettings, type MindBotTab, type RuntimePermission, type UiGuideStep } from './ui-model.js';
import { OfflineVoiceController, type OfflineSpeechRecognizer, type VoiceMediaStream, type VoiceSnapshot } from './voice.js';
export { ASK_MODES, ActionExecutionController, DEFAULT_SETTINGS, IdleStudyController, MIND_TABS, OfflineVoiceController, PermissionDeniedError, RuntimePermissionGuard, executeAskMode, modeMeta, needsApproval, normalizeMode, normalizeTab, offersOf, readSettings, requestMicConsent, writeSettings, type ActionExecutionRecord, type ActionRunnerResult, type AskMode, type IdleStudyState, type MicStatus, type MindBotSettings, type MindBotTab, type OfflineSpeechRecognizer, type RuntimePermission, type UiGuideStep, type VoiceMediaStream, type VoiceSnapshot, };
export interface MindBotUITurn {
    id: string;
    me: string;
    mode: AskMode;
    reply?: Reply;
    why: string[];
    ms: number;
    pipelineNote?: string;
    guideSteps?: UiGuideStep[];
    proposedOffers?: Offer[];
    allowExecution?: boolean;
}
export interface MindBotUIWords {
    empty?: string;
    subjects?: (subject: string) => boolean;
}
export interface MindBotUIOptions {
    target: HTMLElement;
    bot: MindBot | Promise<MindBot>;
    title?: string;
    subtitle?: string;
    docs?: (q: string) => Doc[] | Promise<Doc[]>;
    storageKey?: string;
    settingsKey?: string;
    priorityKey?: string;
    defaultTab?: MindBotTab;
    defaultMode?: AskMode;
    idleDelayMs?: number;
    autoStudyOnIdle?: boolean;
    words?: MindBotUIWords;
    injectStyles?: boolean;
    permissions?: RuntimePermissionGuard;
    hostCapabilities?: {
        externalAgents?: boolean;
        connectedChannels?: boolean;
        remoteCommands?: boolean;
    };
    /** Optional application-scoped UI guide locator for Chat. */
    locateGuide?: (query: string) => UiGuideStep[] | Promise<UiGuideStep[]>;
    /** Optional action proposer (e.g. AppDoorBridge.proposeForQuery) for Auto and Do. */
    proposeAction?: (query: string, reply: Reply) => Offer[] | Promise<Offer[]>;
    /** Do: what uses an app (mindbot/hands, an app's own tools); null when it has nothing for the message. */
    act?: (text: string) => Promise<Reply | null>;
    /** Connect: what asks the connected apps (mindbot/apps, MCP); null when none has it. */
    connect?: (text: string) => Promise<Reply | null>;
    /** The app answers with its own engine (one run in a worker, with the app's files): every mode asks through it, and
     *  `bot` serves Memory and Academy. Without it, `bot.respond`. */
    respond?: (text: string, o: {
        prev?: string;
        lastKind?: Reply['kind'];
        why: string[];
    }) => Promise<Reply>;
    /** Opens an answer's source in the app (a file at its page). Without it, sources are labels. */
    openSource?: (source: {
        path: string;
        name: string;
        where: string;
        page?: number;
        quote?: string;
    }) => void;
    /** The language models the person may choose from (mindbot/models); the list is first beside the message box. Offline until one is chosen. Without this there is no list. */
    models?: Models;
    /** Opens the app's own place to connect a model (its key is kept by the app, never here). */
    addModel?: () => void;
    /** Optional highlight callback when the user clicks a guide step. */
    onHighlightGuide?: (step: UiGuideStep) => void;
    /** Runs ONLY after explicit user approval (never auto-run). Supports AbortSignal cancellation and structured results. */
    onOffer?: (offer: Offer, turn: MindBotUITurn, ctx: {
        signal: AbortSignal;
    }) => Promise<ActionRunnerResult> | ActionRunnerResult;
    /** Runs ONLY after explicit user approval of a plan reply (never auto-run). */
    onApprovePlan?: (plan: Extract<Reply, {
        kind: 'plan';
    }>, turn: MindBotUITurn, ctx: {
        signal: AbortSignal;
    }) => Promise<ActionRunnerResult> | ActionRunnerResult;
    /** Optional custom microphone acquirer for OfflineVoiceController. */
    acquireMicrophone?: (signal: AbortSignal) => Promise<VoiceMediaStream | null>;
    /** Legacy boolean microphone permission hook (wraps into a stream for compatibility). */
    requestMicrophone?: () => Promise<boolean>;
    /** Pluggable offline speech recognizer (local Whisper/Vosk/WASM or browser SpeechRecognition). */
    speechRecognizer?: OfflineSpeechRecognizer;
    onVoiceStatus?: (status: MicStatus) => void;
    onVoiceStateChange?: (snapshot: VoiceSnapshot) => void;
    onModeChange?: (mode: AskMode) => void;
    onTabChange?: (tab: MindBotTab) => void;
    onSettingsChange?: (settings: MindBotSettings) => void;
    onPriorityChange?: (priorities: string[]) => void;
}
export interface MindBotUI {
    readonly root: HTMLElement;
    readonly permissions: RuntimePermissionGuard;
    readonly actions: ActionExecutionController;
    readonly voice: OfflineVoiceController;
    readonly idleStudy: IdleStudyController;
    tab(): MindBotTab;
    open(tab: MindBotTab, about?: string): void;
    mode(): AskMode;
    setMode(mode: AskMode): void;
    /** after a model was connected or removed: the list is drawn again */ drawModels(): void;
    settings(): MindBotSettings;
    setSetting<K extends keyof MindBotSettings>(key: K, value: MindBotSettings[K]): void;
    priorities(): string[];
    setPriorities(domains: string[]): void;
    turns(): readonly MindBotUITurn[];
    ask(text: string): Promise<MindBotUITurn>;
    note(me: string, text: string): void;
    text(): string;
    clear(): void;
    destroy(): void;
}
export declare const MINDBOT_UI_STYLES = "\n.mb-shell {\n  /* the same graphite family as the desktop app: quiet greys, one dark button, colour only in the face. An app sets any of these on its own element to fit its look */\n  --mb-bg: #f4f4f6; --mb-card: #fff; --mb-soft: #f1f2f4; --mb-line: #e5e6ea; --mb-ink: #17181b; --mb-text: #2a2c31; --mb-muted: #656973; --mb-accent: #1b1c1f; --mb-on-accent: #fff; --mb-focus: #2457c5; --mb-danger: #b4381d; --mb-ok: #177a4c;\n  font: 400 14.5px/1.5 \"Segoe UI Variable Text\", \"Segoe UI\", -apple-system, BlinkMacSystemFont, Roboto, system-ui, sans-serif;\n  color: var(--mb-text);\n  background: var(--mb-card);\n  border: 1px solid var(--mb-line);\n  border-radius: 16px;\n  display: flex;\n  flex-direction: column;\n  min-height: 540px;\n  overflow: hidden;\n}\n@media (prefers-color-scheme: dark) { .mb-shell:not([data-theme=\"light\"]) { --mb-bg: #161719; --mb-card: #1d1e22; --mb-soft: #2a2c31; --mb-line: #313338; --mb-ink: #f1f2f4; --mb-text: #dcdee2; --mb-muted: #9b9fa8; --mb-accent: #ecedef; --mb-on-accent: #1b1c1f; --mb-focus: #8fb0f7; --mb-danger: #ff8a6e; --mb-ok: #4cc38a; } }\n.mb-face { position: relative; flex: none; width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(circle at 34% 24%, #d6dbff 0, #a9b4ff 38%, #6a74e8 100%); }\n.mb-face i { position: absolute; top: 11px; width: 3.5px; height: 6.5px; border-radius: 2px; background: #1b1c1f; } .mb-face i:first-child { left: 9px; } .mb-face i:last-child { right: 9px; }\n.mb-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  padding: 14px 18px;\n  background: var(--mb-card);\n  border-bottom: 1px solid var(--mb-line);\n}\n.mb-title { flex: 1; min-width: 0; font-size: 15.5px; font-weight: 600; color: var(--mb-ink); letter-spacing: -0.01em; }\n.mb-sub { font-size: 12.5px; color: var(--mb-muted); white-space: nowrap; }\n.mb-tabs {\n  display: flex;\n  gap: 2px;\n  margin: 12px 18px 0;\n  padding: 3px;\n  border-radius: 10px;\n  background: var(--mb-soft);\n}\n.mb-tabs button {\n  flex: 1;\n  min-height: 32px;\n  padding: 4px 8px;\n  border: 0;\n  border-radius: 8px;\n  background: transparent;\n  color: var(--mb-muted);\n  font: inherit;\n  font-weight: 550;\n  cursor: pointer;\n  white-space: nowrap;\n}\n.mb-tabs button[aria-selected=\"true\"] {\n  color: var(--mb-ink);\n  background: var(--mb-card);\n  box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);\n  font-weight: 600;\n}\n.mb-tabs button:focus-visible,\n.mb-btn:focus-visible {\n  outline: 2px solid var(--mb-focus);\n  outline-offset: -2px;\n}\n.mb-pane { flex: 1; display: flex; flex-direction: column; min-height: 0; overflow-y: auto; padding: 16px 18px; gap: 14px; }\n.mb-pane[hidden] { display: none; }\n.mb-hint { margin: 0; font-size: 12.5px; color: var(--mb-muted); }\n.mb-thread { flex: 1; display: flex; flex-direction: column; gap: 10px; min-height: 180px; }\n.mb-empty { margin: auto; text-align: center; color: var(--mb-muted); font-size: 14px; max-width: 42ch; }\n.mb-msg { max-width: 84%; padding: 9px 15px; border-radius: 19px; white-space: pre-wrap; overflow-wrap: anywhere; }\n.mb-me { align-self: flex-end; background: var(--mb-soft); color: var(--mb-ink); }\n.mb-bot { align-self: flex-start; max-width: 100%; padding: 3px 0; border-radius: 6px; }\n.mb-note { margin-top: 6px; font-size: 12px; color: var(--mb-muted); }\n.mb-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }\n.mb-cites { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }\nbutton.mb-cite { font: inherit; font-size: 12px; border: 0; cursor: pointer; }\n.mb-cite { font-size: 12px; padding: 2px 8px; border-radius: 6px; background: var(--mb-soft); color: var(--mb-muted); }\n.mb-guide { margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: var(--mb-bg); border: 1px solid var(--mb-line); display: flex; flex-direction: column; gap: 6px; }\n.mb-guide-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; }\n.mb-approve {\n  margin-top: 10px;\n  padding: 10px 12px;\n  border: 1px solid var(--mb-line);\n  border-radius: 10px;\n  background: var(--mb-bg);\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n.mb-approve-head { font-size: 13px; font-weight: 600; color: var(--mb-ink); }\n.mb-approve-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }\n.mb-outcome { font-size: 12.5px; color: var(--mb-muted); font-variant-numeric: tabular-nums; }\n.mb-outcome.ok { color: var(--mb-ok); }\n.mb-outcome.err { color: var(--mb-danger); }\n.mb-btn {\n  min-height: 36px;\n  padding: 6px 12px;\n  border-radius: 9px;\n  border: 1px solid var(--mb-line);\n  background: var(--mb-card);\n  color: var(--mb-ink);\n  font: inherit;\n  font-size: 13px;\n  font-weight: 500;\n  cursor: pointer;\n  white-space: nowrap;\n  transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1);\n}\n.mb-btn:active:not(:disabled) { transform: scale(0.97); }\n@media (prefers-reduced-motion: reduce) { .mb-btn:active:not(:disabled) { transform: none; } }\n.mb-btn-primary { background: var(--mb-accent); border-color: var(--mb-accent); color: var(--mb-on-accent); }\n.mb-btn-danger { color: var(--mb-danger); }\n.mb-btn:disabled { opacity: 0.5; cursor: default; }\n.mb-form {\n  display: flex;\n  align-items: flex-end;\n  gap: 8px;\n  padding: 8px 8px 8px 16px;\n  border: 1px solid color-mix(in srgb, var(--mb-muted) 34%, var(--mb-line));\n  border-radius: 22px;\n  background: var(--mb-card);\n}\n.mb-form textarea {\n  flex: 1;\n  min-height: 24px;\n  max-height: 120px;\n  border: 0;\n  background: transparent;\n  color: var(--mb-ink);\n  font: inherit;\n  resize: none;\n  outline: none;\n}\n.mb-form .mb-btn { border-radius: 17px; }\n.mb-form textarea { align-self: center; }\n.mb-voice-bar { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--mb-muted); }\n.mb-voice-bar[hidden] { display: none; }\n.mb-card { padding: 16px 18px; border: 1px solid var(--mb-line); border-radius: 14px; background: var(--mb-card); }\n.mb-card h3 { margin: 0 0 8px; font-size: 15px; color: var(--mb-ink); display: flex; align-items: center; justify-content: space-between; gap: 8px; }\n.mb-setting { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-top: 1px solid var(--mb-line); cursor: pointer; }\n.mb-setting:first-of-type { border-top: 0; }\n.mb-setting input { width: 18px; height: 18px; accent-color: var(--mb-accent); flex: none; }\n.mb-setting small { display: block; color: var(--mb-muted); font-size: 12.5px; }\n";
export declare function mountMindBotUI(options: MindBotUIOptions): MindBotUI;
